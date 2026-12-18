// The Worker's own check of Access's signed assertion: contract/api.md section 2, and docs/design.md section 2.4.
//
// RFC 2119 keywords; the capitals are load-bearing.
//
// Every path that is not a full pass MUST end in { ok: false }: a missing or malformed setting, header, key set or
// claim, a key that cannot be fetched, and anything thrown. `why` is for tests and logs only; the Worker answers every
// failure with the same 401, and writes `why` to its log. So `why` MUST NOT hold the token, a key or a claim's value:
// it is a fixed sentence, and an error is named by its code or its name, never by its message. The signature is
// verified by jose, never by code of this part.

import { compactVerify, createLocalJWKSet, errors } from "jose";
import { isRecord } from "../../shared/json.ts";
import type { AccessCheck, AccessResult, AccessSettings, KeyFetch } from "./api.ts";

/** The header Access adds to every request it lets through. Headers match names in any case. */
export const ASSERTION_HEADER = "Cf-Access-Jwt-Assertion";

/** RS256 and nothing else: `none`, the HMAC ones and every other algorithm are refused. */
const ALGORITHMS = ["RS256"];

/** One label of a host name: lowercase letters, digits and inner hyphens, 1 to 63 characters. */
const LABEL = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/u;

/** An Access application's AUD tag: 64 lowercase hexadecimal digits. */
const AUD_TAG = /^[0-9a-f]{64}$/u;

/** The claims that name a caller, in the order they are read: a login's email, a service token's name, the subject. */
const CALLER_CLAIMS = ["email", "common_name", "sub"] as const;

/**
 * A bare lowercase host name, with no scheme, port, path or final dot (contract/api.md section 2). An address of
 * digits alone, such as 127.0.0.1, is not a host name.
 */
export function isTeamDomain(value: unknown): value is string {
  if (typeof value !== "string" || value.length === 0 || value.length > 253) {
    return false;
  }
  const labels = value.split(".");
  if (!labels.every((label) => LABEL.test(label))) {
    return false;
  }
  return !/^[0-9]+$/u.test(labels[labels.length - 1] ?? "");
}

/** 64 lowercase hexadecimal digits, as the Zero Trust dashboard shows an application's AUD tag. */
export function isAudTag(value: unknown): value is string {
  return typeof value === "string" && AUD_TAG.test(value);
}

type KeySet = ReturnType<typeof createLocalJWKSet>;

/** A reason the check refuses, or undefined when the rule holds. */
type Problem = string | undefined;

/** A claim of the verified assertion by name: its own value, or undefined when the claims do not hold it. */
type Claim = (name: string) => unknown;

/** The team the Worker answers for, from settings that are well formed. */
interface Team {
  readonly issuer: string;
  readonly aud: string;
}

/** The team's keys, and the one thing done with them. */
interface KeyRing {
  /** The verified payload, or why it is not. */
  verified(token: string): Promise<Uint8Array | string>;
}

function fail(why: string): AccessResult {
  return { ok: false, why };
}

/**
 * An error's code or name, never its message: jose's messages and a parser's MAY quote the token, a key or the body
 * that was fetched.
 */
function describe(error: unknown): string {
  if (error instanceof errors.JOSEError) {
    return error.code;
  }
  return error instanceof Error ? error.name : "a value that is not an Error";
}

/**
 * Why the keys' address could not be reached: the network's own words, which hold no token, key or claim. They MAY
 * name the keys' address, which holds the team domain: a setting, not a secret.
 */
function unreached(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/** The team the settings name, or why they cannot be used. A problem with them fails every check, fetching nothing. */
function teamOf(settings: AccessSettings): Team | string {
  const teamDomain: unknown = settings?.teamDomain;
  const aud: unknown = settings?.aud;
  if (!isTeamDomain(teamDomain)) {
    return "The team domain is missing or malformed.";
  }
  if (!isAudTag(aud)) {
    return "The AUD tag is missing or malformed.";
  }
  return { issuer: `https://${teamDomain}`, aud };
}

/** The real clock MUST be a finite number of seconds. */
function timeRule(nowSeconds: number): Problem {
  if (typeof nowSeconds !== "number" || !Number.isFinite(nowSeconds)) {
    return "The time is not a finite number.";
  }
  return undefined;
}

/** The assertion's claims: a JSON object in UTF-8, read by name. */
function claimsOf(payload: Uint8Array): Claim | string {
  let claims: unknown;
  try {
    claims = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(payload));
  } catch {
    return "The claims are not UTF-8 JSON.";
  }
  if (!isRecord(claims)) {
    return "The claims are not a JSON object.";
  }
  return (name: string): unknown => (Object.hasOwn(claims, name) ? Reflect.get(claims, name) : undefined);
}

/** iss MUST be the team's own address. */
function issuerRule(claim: Claim, issuer: string): Problem {
  if (claim("iss") !== issuer) {
    return "iss is not the team's own address.";
  }
  return undefined;
}

/** aud MUST be the AUD tag, or an array that holds it. */
function audienceRule(claim: Claim, aud: string): Problem {
  const audience = claim("aud");
  if (!(audience === aud || (Array.isArray(audience) && audience.includes(aud)))) {
    return "aud does not contain the AUD tag.";
  }
  return undefined;
}

/** exp MUST be a finite number, after now. */
function expiryRule(claim: Claim, nowSeconds: number): Problem {
  const exp = claim("exp");
  if (typeof exp !== "number" || !Number.isFinite(exp)) {
    return "exp is missing or not a number.";
  }
  if (!(exp > nowSeconds)) {
    return "exp is not in the future.";
  }
  return undefined;
}

/** nbf MAY be missing; when present it MUST be a finite number, not after now. */
function notBeforeRule(claim: Claim, nowSeconds: number): Problem {
  const nbf = claim("nbf");
  if (nbf === undefined) {
    return undefined;
  }
  if (typeof nbf !== "number" || !Number.isFinite(nbf)) {
    return "nbf is present and not a number.";
  }
  if (nbf > nowSeconds) {
    return "nbf is in the future.";
  }
  return undefined;
}

/** The caller is the first of CALLER_CLAIMS that is a string other than empty, and there MUST be one. */
function callerRule(claim: Claim): AccessResult {
  for (const name of CALLER_CLAIMS) {
    const value = claim(name);
    if (typeof value === "string" && value !== "") {
      return { ok: true, caller: value };
    }
  }
  return fail("The assertion names no caller.");
}

/** Verifies with jose, RS256 alone, and refuses a payload that is not encoded. Throws what jose throws. */
async function verify(token: string, keys: KeySet): Promise<Uint8Array | string> {
  const { payload, protectedHeader } = await compactVerify(token, keys, { algorithms: ALGORITHMS });
  if (protectedHeader.b64 === false) {
    return "The signature does not verify: the assertion's payload is not encoded.";
  }
  return payload;
}

/**
 * The team's published keys, kept between requests: fetched at the first check, and again for a key the held set
 * lacks. A failed fetch keeps the keys held before.
 */
function keyRing(certsUrl: string, fetchKeys: KeyFetch): KeyRing {
  let held: KeySet | undefined;
  let pending: Promise<KeySet | string> | undefined;

  /** Fetches the published keys. Never throws: a failure is its reason, and the keys held before are kept. */
  async function fetchSet(): Promise<KeySet | string> {
    let response: Response;
    try {
      response = await fetchKeys(certsUrl);
    } catch (error) {
      return `The keys could not be fetched: ${unreached(error)}`;
    }
    try {
      if (response.status !== 200) {
        return `The keys could not be fetched: status ${response.status}.`;
      }
      const keys = createLocalJWKSet(await response.json());
      held = keys;
      return keys;
    } catch (error) {
      return `The keys could not be fetched: ${describe(error)}`;
    }
  }

  /** One fetch at a time: checks that need the keys together share it. */
  function load(): Promise<KeySet | string> {
    pending ??= fetchSet().finally(() => {
      pending = undefined;
    });
    return pending;
  }

  /** A key the held set lacks: the team MAY have published a new one since, so fetch again, once. */
  async function verifiedAgain(token: string): Promise<Uint8Array | string> {
    const loaded = await load();
    if (typeof loaded === "string") {
      return loaded;
    }
    try {
      return await verify(token, loaded);
    } catch (again) {
      return `The signature does not verify: ${describe(again)}`;
    }
  }

  async function verified(token: string): Promise<Uint8Array | string> {
    let keys = held;
    let fetched = false;
    if (keys === undefined) {
      const loaded = await load();
      if (typeof loaded === "string") {
        return loaded;
      }
      keys = loaded;
      fetched = true;
    }
    try {
      return await verify(token, keys);
    } catch (error) {
      if (!(error instanceof errors.JWKSNoMatchingKey) || fetched) {
        return `The signature does not verify: ${describe(error)}`;
      }
      return verifiedAgain(token);
    }
  }

  return { verified };
}

/** The body behind createAccessCheck in the face. */
export function createCheck(settings: AccessSettings, fetchKeys: KeyFetch): AccessCheck {
  // Read once: the settings are fixed for the isolate's life.
  const team = teamOf(settings);
  const ready =
    typeof team === "string" ? team : { ...team, keys: keyRing(`${team.issuer}/cdn-cgi/access/certs`, fetchKeys) };

  /** The checks in their order: the settings, the time, the header, the signature, the claims, then the caller. */
  async function run(headers: Headers, nowSeconds: number): Promise<AccessResult> {
    if (typeof ready === "string") {
      return fail(ready);
    }
    const time = timeRule(nowSeconds);
    if (time !== undefined) {
      return fail(time);
    }
    const token = headers.get(ASSERTION_HEADER);
    if (token === null || token === "") {
      return fail(`No ${ASSERTION_HEADER} header.`);
    }
    const payload = await ready.keys.verified(token);
    if (typeof payload === "string") {
      return fail(payload);
    }
    const claim = claimsOf(payload);
    if (typeof claim === "string") {
      return fail(claim);
    }
    const problem =
      issuerRule(claim, ready.issuer) ??
      audienceRule(claim, ready.aud) ??
      expiryRule(claim, nowSeconds) ??
      notBeforeRule(claim, nowSeconds);
    return problem === undefined ? callerRule(claim) : fail(problem);
  }

  return {
    async check(headers: Headers, nowSeconds: number): Promise<AccessResult> {
      try {
        return await run(headers, nowSeconds);
      } catch (error) {
        return fail(`The check could not be made: ${describe(error)}`);
      }
    },
  };
}
