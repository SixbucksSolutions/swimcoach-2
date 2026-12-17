// The Worker's own check of Access's signed assertion: contract/api.md section 2, and docs/design.md section 2.4.
//
// RFC 2119 keywords; the capitals are load-bearing.
//
// Every path that is not a full pass MUST end in { ok: false }: a missing or malformed setting, header, key set or
// claim, a key that cannot be fetched, and anything thrown. `why` is for tests and logs only; the Worker answers every
// failure with the same 401. The signature is verified by jose, never by code of this part.

import { compactVerify, createLocalJWKSet, errors } from "jose";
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

function fail(why: string): AccessResult {
  return { ok: false, why };
}

function describe(error: unknown): string {
  if (error instanceof errors.JOSEError) {
    return `${error.code}: ${error.message}`;
  }
  return error instanceof Error ? error.message : String(error);
}

/** The body behind createAccessCheck in the face. */
export function createCheck(settings: AccessSettings, fetchKeys: KeyFetch): AccessCheck {
  // Read once: the settings are fixed for the isolate's life. A problem with them fails every check, fetching nothing.
  const teamDomain: unknown = settings?.teamDomain;
  const aud: unknown = settings?.aud;
  const settingsProblem = !isTeamDomain(teamDomain)
    ? "The team domain is missing or malformed."
    : !isAudTag(aud)
      ? "The AUD tag is missing or malformed."
      : undefined;
  const issuer = `https://${String(teamDomain)}`;
  const certsUrl = `${issuer}/cdn-cgi/access/certs`;

  let held: KeySet | undefined;
  let pending: Promise<KeySet | string> | undefined;

  /** Fetches the published keys. Never throws: a failure is its reason, and the keys held before are kept. */
  async function fetchSet(): Promise<KeySet | string> {
    try {
      const response = await fetchKeys(certsUrl);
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

  async function verify(token: string, keys: KeySet): Promise<Uint8Array> {
    const { payload, protectedHeader } = await compactVerify(token, keys, { algorithms: ALGORITHMS });
    if (protectedHeader.b64 === false) {
      throw new Error("The assertion's payload is not encoded.");
    }
    return payload;
  }

  async function run(headers: Headers, nowSeconds: number): Promise<AccessResult> {
    if (settingsProblem !== undefined) {
      return fail(settingsProblem);
    }
    if (typeof nowSeconds !== "number" || !Number.isFinite(nowSeconds)) {
      return fail("The time is not a finite number.");
    }
    const token = headers.get(ASSERTION_HEADER);
    if (token === null || token === "") {
      return fail(`No ${ASSERTION_HEADER} header.`);
    }

    let keys = held;
    let fetched = false;
    if (keys === undefined) {
      const loaded = await load();
      if (typeof loaded === "string") {
        return fail(loaded);
      }
      keys = loaded;
      fetched = true;
    }

    let payload: Uint8Array;
    try {
      payload = await verify(token, keys);
    } catch (error) {
      if (!(error instanceof errors.JWKSNoMatchingKey) || fetched) {
        return fail(`The signature does not verify: ${describe(error)}`);
      }
      // A key the held set lacks: the team MAY have published a new one since, so fetch again, once.
      const loaded = await load();
      if (typeof loaded === "string") {
        return fail(loaded);
      }
      try {
        payload = await verify(token, loaded);
      } catch (again) {
        return fail(`The signature does not verify: ${describe(again)}`);
      }
    }

    let claims: unknown;
    try {
      claims = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(payload));
    } catch {
      return fail("The claims are not UTF-8 JSON.");
    }
    if (typeof claims !== "object" || claims === null || Array.isArray(claims)) {
      return fail("The claims are not a JSON object.");
    }
    const claim = (name: string): unknown => (Object.hasOwn(claims, name) ? Reflect.get(claims, name) : undefined);

    if (claim("iss") !== issuer) {
      return fail("iss is not the team's own address.");
    }
    const audience = claim("aud");
    if (!(audience === aud || (Array.isArray(audience) && audience.includes(aud)))) {
      return fail("aud does not contain the AUD tag.");
    }
    const exp = claim("exp");
    if (typeof exp !== "number" || !Number.isFinite(exp)) {
      return fail("exp is missing or not a number.");
    }
    if (!(exp > nowSeconds)) {
      return fail("exp is not in the future.");
    }
    if (Object.hasOwn(claims, "nbf")) {
      const nbf = claim("nbf");
      if (typeof nbf !== "number" || !Number.isFinite(nbf)) {
        return fail("nbf is present and not a number.");
      }
      if (nbf > nowSeconds) {
        return fail("nbf is in the future.");
      }
    }
    for (const name of CALLER_CLAIMS) {
      const value = claim(name);
      if (typeof value === "string" && value !== "") {
        return { ok: true, caller: value };
      }
    }
    return fail("The assertion names no caller.");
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
