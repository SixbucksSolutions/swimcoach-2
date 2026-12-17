// The sign-in check's own tests: each rule of contract/api.md section 2 shown to pass, and to fail when only that rule
// is broken (docs/design.md section 4.4). No suite can reach these checks, because Access answers a bad credential
// before the Worker sees it.
//
// Every refusal is matched to its reason, so that a test passes only when the rule it names is the one that refused.

import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { CompactSign, FlattenedSign, exportJWK, exportSPKI, generateKeyPair, type JWK } from "jose";
import { type AccessResult, type AccessSettings, createAccessCheck, type KeyFetch } from "./api.ts";

const TEAM = "snowy-team-1a2b.cloudflareaccess.com";
const ISS = `https://${TEAM}`;
const CERTS = `${ISS}/cdn-cgi/access/certs`;
const AUD = "8f0d96b4746b0fe9fbadf29dd437d8d14b2a0d4b0ffa760be8afe5b8c44d3b9c";
const OTHER_AUD = "091025920b1bd2727c95710a76add7858cc6788e6c3afc088ed4c0085b5e0e6d";
const NOW = 1_800_000_000;
const SETTINGS: AccessSettings = { teamDomain: TEAM, aud: AUD };

type Claims = Record<string, unknown>;

/** A login's claims, good at NOW. */
function login(changes: Claims = {}): Claims {
  return {
    aud: [AUD],
    email: "terry@example.com",
    exp: NOW + 600,
    iat: NOW - 60,
    nbf: NOW - 60,
    iss: ISS,
    sub: "7335d417-61da-459d-899c-0a01c76a2f94",
    type: "app",
    ...changes,
  };
}

/** A service token's claims, good at NOW: Access names it in common_name, and its sub is empty. */
function serviceToken(changes: Claims = {}): Claims {
  return {
    aud: [AUD],
    common_name: "a5fb2cbd30fa9bd1b4b7a2f1ef2a6e0b.access",
    exp: NOW + 600,
    iat: NOW - 60,
    iss: ISS,
    sub: "",
    type: "app",
    ...changes,
  };
}

const enc = new TextEncoder();
const b64url = (text: string): string => Buffer.from(text).toString("base64url");

const team = await generateKeyPair("RS256", { extractable: true });
const teamJwk: JWK = { ...(await exportJWK(team.publicKey)), kid: "team-1", alg: "RS256", use: "sig" };
const rotated = await generateKeyPair("RS256", { extractable: true });
const rotatedJwk: JWK = { ...(await exportJWK(rotated.publicKey)), kid: "team-2", alg: "RS256", use: "sig" };
const stranger = await generateKeyPair("RS256", { extractable: true });

/** Signs `claims` (an object, or JSON text as it is) as a compact JWS. */
async function sign(
  claims: Claims | string,
  options: { key?: CryptoKey | Uint8Array; header?: Record<string, unknown> } = {},
): Promise<string> {
  const text = typeof claims === "string" ? claims : JSON.stringify(claims);
  return new CompactSign(enc.encode(text))
    .setProtectedHeader({ alg: "RS256", kid: "team-1", ...options.header } as { alg: string })
    .sign(options.key ?? team.privateKey);
}

/** A fake of the global fetch that answers the team's keys and records every URL asked for. */
function keyServer(keys: unknown = { keys: [teamJwk] }) {
  const calls: string[] = [];
  let answer: () => Promise<Response> = async () => Response.json(keys);
  const fetchKeys: KeyFetch = (url) => {
    calls.push(url);
    return answer();
  };
  return {
    calls,
    fetchKeys,
    answerWith(next: () => Promise<Response>) {
      answer = next;
    },
  };
}

function headersWith(token: string): Headers {
  return new Headers({ "Cf-Access-Jwt-Assertion": token });
}

async function checkToken(token: string, now = NOW, settings = SETTINGS): Promise<AccessResult> {
  return createAccessCheck(settings, keyServer().fetchKeys).check(headersWith(token), now);
}

function passes(result: AccessResult, caller: string): void {
  assert.deepEqual(result, { ok: true, caller });
}

function refused(result: AccessResult, why: RegExp): void {
  assert.equal(result.ok, false, `Expected a refusal, got ${JSON.stringify(result)}`);
  if (!result.ok) {
    assert.match(result.why, why);
  }
}

describe("A good assertion passes", () => {
  test("A login, named by its email", async () => {
    passes(await checkToken(await sign(login())), "terry@example.com");
  });

  test("A service token, named by its common_name, with an empty sub", async () => {
    passes(await checkToken(await sign(serviceToken())), "a5fb2cbd30fa9bd1b4b7a2f1ef2a6e0b.access");
  });

  test("The header's name is matched in any case", async () => {
    const check = createAccessCheck(SETTINGS, keyServer().fetchKeys);
    const headers = new Headers({ "cf-access-jwt-assertion": await sign(login()) });
    passes(await check.check(headers, NOW), "terry@example.com");
  });

  test("The production settings' shapes are well formed", async () => {
    const settings = { teamDomain: "snowy-queen-54cf.cloudflareaccess.com", aud: OTHER_AUD };
    const token = await sign(login({ iss: "https://snowy-queen-54cf.cloudflareaccess.com", aud: OTHER_AUD }));
    passes(await checkToken(token, NOW, settings), "terry@example.com");
  });
});

describe("The header MUST be present", () => {
  test("No header is refused", async () => {
    const check = createAccessCheck(SETTINGS, keyServer().fetchKeys);
    refused(await check.check(new Headers(), NOW), /No Cf-Access-Jwt-Assertion header/u);
  });

  test("An empty header is refused", async () => {
    refused(await checkToken(""), /No Cf-Access-Jwt-Assertion header/u);
  });

  test("The CF_Authorization cookie alone is refused: only the header is read", async () => {
    const check = createAccessCheck(SETTINGS, keyServer().fetchKeys);
    const headers = new Headers({ Cookie: `CF_Authorization=${await sign(login())}` });
    refused(await check.check(headers, NOW), /No Cf-Access-Jwt-Assertion header/u);
  });

  test("Two headers are refused", async () => {
    const check = createAccessCheck(SETTINGS, keyServer().fetchKeys);
    const headers = new Headers();
    headers.append("Cf-Access-Jwt-Assertion", await sign(login()));
    headers.append("Cf-Access-Jwt-Assertion", await sign(login()));
    refused(await check.check(headers, NOW), /signature does not verify/u);
  });

  for (const token of ["not-a-token", "a.b", "a.b.c.d", "..", "eyJhbGciOiJSUzI1NiJ9..sig"]) {
    test(`A malformed assertion, ${JSON.stringify(token)}, is refused`, async () => {
      refused(await checkToken(token), /signature does not verify/u);
    });
  }
});

describe("The signature MUST verify against the team's published keys", () => {
  test("A key the team did not publish, under the team key's kid, is refused", async () => {
    refused(
      await checkToken(await sign(login(), { key: stranger.privateKey })),
      /ERR_JWS_SIGNATURE_VERIFICATION_FAILED/u,
    );
  });

  test("Changed claims under the team's signature are refused", async () => {
    const [header, , signature] = (await sign(login())).split(".");
    const forged = `${header}.${b64url(JSON.stringify(login({ email: "mallory@example.com" })))}.${signature}`;
    refused(await checkToken(forged), /ERR_JWS_SIGNATURE_VERIFICATION_FAILED/u);
  });

  test("A changed signature is refused", async () => {
    const [header, payload, signature = ""] = (await sign(login())).split(".");
    const flipped = `${signature.startsWith("A") ? "B" : "A"}${signature.slice(1)}`;
    refused(await checkToken(`${header}.${payload}.${flipped}`), /ERR_JWS_SIGNATURE_VERIFICATION_FAILED/u);
  });

  test("An empty signature is refused", async () => {
    const [header, payload] = (await sign(login())).split(".");
    refused(await checkToken(`${header}.${payload}.`), /signature does not verify/u);
  });

  test("A kid the team never published is refused, after fetching the keys again", async () => {
    const server = keyServer();
    const check = createAccessCheck(SETTINGS, server.fetchKeys);
    passes(await check.check(headersWith(await sign(login())), NOW), "terry@example.com");
    const unknown = await sign(login(), { key: stranger.privateKey, header: { kid: "stranger" } });
    refused(await check.check(headersWith(unknown), NOW), /ERR_JWKS_NO_MATCHING_KEY/u);
    assert.deepEqual(server.calls, [CERTS, CERTS]);
  });

  test("A token with no kid is refused when the team publishes two keys", async () => {
    const check = createAccessCheck(SETTINGS, keyServer({ keys: [teamJwk, rotatedJwk] }).fetchKeys);
    const token = await sign(login(), { header: { kid: undefined } });
    refused(await check.check(headersWith(token), NOW), /ERR_JWKS_MULTIPLE_MATCHING_KEYS/u);
  });

  test("A published set that holds a private key is refused", async () => {
    const privateJwk = { ...(await exportJWK(team.privateKey)), kid: "team-1", alg: "RS256" };
    const check = createAccessCheck(SETTINGS, keyServer({ keys: [privateJwk] }).fetchKeys);
    refused(await check.check(headersWith(await sign(login())), NOW), /ERR_JWKS_INVALID/u);
  });

  test("An unencoded payload is refused", async () => {
    // A compact JWS with b64 false carries its payload raw, so its claims MUST hold no dot: a one-label team domain.
    const settings = { teamDomain: "standin", aud: AUD };
    const claims = JSON.stringify({ aud: AUD, email: "terry@example", exp: NOW + 600, iss: "https://standin" });
    const jws = await new FlattenedSign(enc.encode(claims))
      .setProtectedHeader({ alg: "RS256", kid: "team-1", b64: false, crit: ["b64"] })
      .sign(team.privateKey);
    const token = `${jws.protected}.${claims}.${jws.signature}`;
    refused(await checkToken(token, NOW, settings), /payload is not encoded/u);
  });
});

describe("The algorithm MUST be RS256, and any other is refused", () => {
  // The published key carries no alg here, so that nothing but the rule refuses the others.
  const bareJwk: JWK = { ...teamJwk };
  delete bareJwk.alg;

  test("RS256 passes against a key that names no alg", async () => {
    const check = createAccessCheck(SETTINGS, keyServer({ keys: [bareJwk] }).fetchKeys);
    passes(await check.check(headersWith(await sign(login())), NOW), "terry@example.com");
  });

  for (const alg of ["RS384", "RS512", "PS256"]) {
    test(`${alg} with a published RSA key is refused`, async () => {
      // WebCrypto binds a key to one hash, so each alg gets an RSA key of its own, published with no alg.
      const pair = await generateKeyPair(alg, { extractable: true });
      const jwk: JWK = { ...(await exportJWK(pair.publicKey)), kid: "team-1", use: "sig" };
      const check = createAccessCheck(SETTINGS, keyServer({ keys: [jwk] }).fetchKeys);
      const token = await sign(login(), { key: pair.privateKey, header: { alg } });
      refused(await check.check(headersWith(token), NOW), /ERR_JOSE_ALG_NOT_ALLOWED/u);
    });
  }

  test("None is refused", async () => {
    const header = b64url(JSON.stringify({ alg: "none", kid: "team-1" }));
    const token = `${header}.${b64url(JSON.stringify(login()))}.`;
    refused(await checkToken(token), /ERR_JOSE_ALG_NOT_ALLOWED/u);
  });

  test("HS256 with a secret the team publishes is refused", async () => {
    const secret = enc.encode("a shared secret of thirty-two by");
    const octJwk: JWK = { kty: "oct", k: Buffer.from(secret).toString("base64url"), kid: "shared" };
    const check = createAccessCheck(SETTINGS, keyServer({ keys: [teamJwk, octJwk] }).fetchKeys);
    const token = await sign(login(), { key: secret, header: { alg: "HS256", kid: "shared" } });
    refused(await check.check(headersWith(token), NOW), /ERR_JOSE_ALG_NOT_ALLOWED/u);
  });

  test("HS256 keyed with the team's public key is refused", async () => {
    const pem = enc.encode(await exportSPKI(team.publicKey));
    const token = await sign(login(), { key: pem, header: { alg: "HS256" } });
    refused(await checkToken(token), /ERR_JOSE_ALG_NOT_ALLOWED/u);
  });

  test("ES256 with a key the team publishes is refused", async () => {
    const ec = await generateKeyPair("ES256", { extractable: true });
    const ecJwk: JWK = { ...(await exportJWK(ec.publicKey)), kid: "ec" };
    const check = createAccessCheck(SETTINGS, keyServer({ keys: [teamJwk, ecJwk] }).fetchKeys);
    const token = await sign(login(), { key: ec.privateKey, header: { alg: "ES256", kid: "ec" } });
    refused(await check.check(headersWith(token), NOW), /ERR_JOSE_ALG_NOT_ALLOWED/u);
  });
});

describe("iss MUST be https://<team domain>", () => {
  const cases: [string, unknown][] = [
    ["missing", undefined],
    ["another team's address", "https://other-team.cloudflareaccess.com"],
    ["http, not https", `http://${TEAM}`],
    ["with a final slash", `${ISS}/`],
    ["in capitals", ISS.toUpperCase()],
    ["with a port", `${ISS}:443`],
    ["the bare domain", TEAM],
    ["in an array", [ISS]],
    ["empty", ""],
  ];
  for (const [name, iss] of cases) {
    test(`iss ${name} is refused`, async () => {
      refused(await checkToken(await sign(login({ iss }))), /^iss is not the team's own address/u);
    });
  }
});

describe("aud MUST contain the AUD tag", () => {
  test("Aud as the tag itself passes", async () => {
    passes(await checkToken(await sign(login({ aud: AUD }))), "terry@example.com");
  });

  test("Aud as an array that holds the tag among others passes", async () => {
    passes(await checkToken(await sign(login({ aud: [OTHER_AUD, AUD] }))), "terry@example.com");
  });

  const cases: [string, unknown][] = [
    ["missing", undefined],
    ["another application's tag", OTHER_AUD],
    ["an array without the tag", [OTHER_AUD]],
    ["an empty array", []],
    ["the tag in capitals", AUD.toUpperCase()],
    ["the tag inside a longer string", `${AUD} ${OTHER_AUD}`],
    ["an array holding the tag with a digit added", [`${AUD}0`]],
    ["an array holding the tag after a space", [` ${AUD}`]],
    ["an object", { aud: AUD }],
    ["null", null],
  ];
  for (const [name, aud] of cases) {
    test(`aud ${name} is refused`, async () => {
      refused(await checkToken(await sign(login({ aud }))), /^aud does not contain the AUD tag/u);
    });
  }
});

describe("exp MUST be present and in the future", () => {
  test("Exp one second ahead passes", async () => {
    passes(await checkToken(await sign(login({ exp: NOW + 1 }))), "terry@example.com");
  });

  test("Exp a fraction of a second ahead passes", async () => {
    passes(await checkToken(await sign(login({ exp: NOW + 0.6 })), NOW + 0.5), "terry@example.com");
  });

  for (const [name, exp] of [
    ["missing", undefined],
    ["null", null],
    ["a string", String(NOW + 600)],
    ["true", true],
  ] as [string, unknown][]) {
    test(`exp ${name} is refused`, async () => {
      refused(await checkToken(await sign(login({ exp }))), /^exp is missing or not a number/u);
    });
  }

  test("Exp too large to be finite is refused", async () => {
    const text = JSON.stringify(login({ exp: 0 })).replace('"exp":0', '"exp":1e400');
    refused(await checkToken(await sign(text)), /^exp is missing or not a number/u);
  });

  test("Exp equal to now is refused", async () => {
    refused(await checkToken(await sign(login({ exp: NOW }))), /^exp is not in the future/u);
  });

  test("Exp in the past is refused", async () => {
    refused(await checkToken(await sign(login({ exp: NOW - 1 }))), /^exp is not in the future/u);
  });

  test("Exp a fraction of a second past is refused", async () => {
    refused(await checkToken(await sign(login({ exp: NOW + 0.4 })), NOW + 0.5), /^exp is not in the future/u);
  });
});

describe("nbf, when present, MUST NOT be in the future", () => {
  test("No nbf passes", async () => {
    passes(await checkToken(await sign(login({ nbf: undefined }))), "terry@example.com");
  });

  test("Nbf equal to now passes", async () => {
    passes(await checkToken(await sign(login({ nbf: NOW }))), "terry@example.com");
  });

  test("Nbf a fraction of a second past passes", async () => {
    passes(await checkToken(await sign(login({ nbf: NOW + 0.4 })), NOW + 0.5), "terry@example.com");
  });

  test("Nbf one second ahead is refused", async () => {
    refused(await checkToken(await sign(login({ nbf: NOW + 1 }))), /^nbf is in the future/u);
  });

  test("Nbf a fraction of a second ahead is refused", async () => {
    refused(await checkToken(await sign(login({ nbf: NOW + 0.6 })), NOW + 0.5), /^nbf is in the future/u);
  });

  for (const [name, nbf] of [
    ["null", null],
    ["a string", String(NOW - 60)],
  ] as [string, unknown][]) {
    test(`nbf ${name} is refused`, async () => {
      refused(await checkToken(await sign(login({ nbf }))), /^nbf is present and not a number/u);
    });
  }
});

describe("The token MUST name its caller: email, common_name or sub", () => {
  test("A login's email is the caller, before its sub", async () => {
    passes(await checkToken(await sign(login())), "terry@example.com");
  });

  test("Email comes before common_name", async () => {
    passes(await checkToken(await sign(serviceToken({ email: "terry@example.com" }))), "terry@example.com");
  });

  test("Sub alone names the caller", async () => {
    passes(await checkToken(await sign(login({ email: undefined, sub: "only-sub" }))), "only-sub");
  });

  test("An empty email falls through to sub", async () => {
    passes(await checkToken(await sign(login({ email: "", sub: "only-sub" }))), "only-sub");
  });

  const cases: [string, Claims][] = [
    ["no email, common_name or sub", { email: undefined, sub: undefined }],
    ["all three empty", { email: "", common_name: "", sub: "" }],
    ["a service token whose common_name is empty", { email: undefined, common_name: "", sub: "" }],
    ["names that are not strings", { email: 7, common_name: true, sub: ["terry"] }],
  ];
  for (const [name, changes] of cases) {
    test(`Refused: ${name}`, async () => {
      refused(await checkToken(await sign(login(changes))), /^The assertion names no caller/u);
    });
  }

  test("Claims that are not a JSON object are refused", async () => {
    refused(await checkToken(await sign("[1,2,3]")), /^The claims are not a JSON object/u);
    refused(await checkToken(await sign("null")), /^The claims are not a JSON object/u);
  });

  test("Claims that are not JSON are refused", async () => {
    refused(await checkToken(await sign("{not json")), /^The claims are not UTF-8 JSON/u);
  });
});

describe("A check that cannot be made fails: the settings", () => {
  async function refusedWithout(settings: AccessSettings, why: RegExp): Promise<void> {
    const server = keyServer();
    const check = createAccessCheck(settings, server.fetchKeys);
    refused(await check.check(headersWith(await sign(login())), NOW), why);
    assert.deepEqual(server.calls, [], "A malformed setting MUST fail before any key is fetched");
  }

  const domains: [string, unknown][] = [
    ["missing", undefined],
    ["empty", ""],
    ["with a scheme", `https://${TEAM}`],
    ["with a port", `${TEAM}:443`],
    ["with a path", `${TEAM}/cdn-cgi`],
    ["with a final slash", `${TEAM}/`],
    ["with a final dot", `${TEAM}.`],
    ["in capitals", TEAM.toUpperCase()],
    ["with a capital", `S${TEAM.slice(1)}`],
    ["with a space", ` ${TEAM}`],
    ["with an underscore", `snowy_team.cloudflareaccess.com`],
    ["with a label that starts with a hyphen", `-snowy.cloudflareaccess.com`],
    ["with an empty label", `snowy..cloudflareaccess.com`],
    ["with a label over 63 characters", `${"a".repeat(64)}.cloudflareaccess.com`],
    ["over 253 characters", `${"a".repeat(60)}.`.repeat(5).concat("com")],
    ["an address of digits", "127.0.0.1"],
    ["a number", 42],
    ["an object", { host: TEAM }],
  ];
  for (const [name, teamDomain] of domains) {
    test(`A team domain ${name} fails every check`, async () => {
      await refusedWithout({ teamDomain, aud: AUD } as AccessSettings, /^The team domain is missing or malformed/u);
    });
  }

  const tags: [string, unknown][] = [
    ["missing", undefined],
    ["empty", ""],
    ["one digit short", AUD.slice(1)],
    ["one digit long", `${AUD}0`],
    ["in capitals", AUD.toUpperCase()],
    ["with a letter that is not hexadecimal", `g${AUD.slice(1)}`],
    ["with a space at its end", `${AUD} `],
    ["a number", 42],
    ["an array", [AUD]],
  ];
  for (const [name, aud] of tags) {
    test(`An AUD tag ${name} fails every check`, async () => {
      await refusedWithout({ teamDomain: TEAM, aud } as AccessSettings, /^The AUD tag is missing or malformed/u);
    });
  }

  test("No settings at all fail every check", async () => {
    await refusedWithout(null as unknown as AccessSettings, /^The team domain is missing or malformed/u);
  });
});

describe("A check that cannot be made fails: the keys", () => {
  test("The keys are fetched from https://<team domain>/cdn-cgi/access/certs", async () => {
    const server = keyServer();
    const check = createAccessCheck(SETTINGS, server.fetchKeys);
    passes(await check.check(headersWith(await sign(login())), NOW), "terry@example.com");
    assert.deepEqual(server.calls, [CERTS]);
  });

  const answers: [string, () => Promise<Response>, RegExp][] = [
    [
      "a fetch that rejects",
      () => Promise.reject(new TypeError("network down")),
      /keys could not be fetched: network down/u,
    ],
    [
      "a fetch that throws at once",
      () => {
        throw new Error("thrown");
      },
      /keys could not be fetched: thrown/u,
    ],
    ["status 500", async () => Response.json({ keys: [teamJwk] }, { status: 500 }), /status 500/u],
    ["status 404", async () => new Response("not found", { status: 404 }), /status 404/u],
    ["a redirect", async () => new Response(null, { status: 302, headers: { Location: "/" } }), /status 302/u],
    ["a body that is not JSON", async () => new Response("<html>"), /keys could not be fetched/u],
    ["JSON that is not a key set", async () => Response.json({}), /ERR_JWKS_INVALID/u],
    ["keys that are not an array", async () => Response.json({ keys: "team-1" }), /ERR_JWKS_INVALID/u],
  ];
  for (const [name, answer, why] of answers) {
    test(`Fails the check: ${name}`, async () => {
      const server = keyServer();
      server.answerWith(answer);
      const check = createAccessCheck(SETTINGS, server.fetchKeys);
      refused(await check.check(headersWith(await sign(login())), NOW), why);
    });
  }

  test("An empty key set fails the check", async () => {
    const server = keyServer({ keys: [] });
    const check = createAccessCheck(SETTINGS, server.fetchKeys);
    refused(await check.check(headersWith(await sign(login())), NOW), /ERR_JWKS_NO_MATCHING_KEY/u);
    assert.deepEqual(server.calls, [CERTS], "The keys just fetched MUST NOT be fetched again in the same check");
  });

  test("A failed fetch is tried again on the next request", async () => {
    const server = keyServer();
    server.answerWith(() => Promise.reject(new TypeError("network down")));
    const check = createAccessCheck(SETTINGS, server.fetchKeys);
    const token = await sign(login());
    refused(await check.check(headersWith(token), NOW), /keys could not be fetched/u);
    server.answerWith(async () => Response.json({ keys: [teamJwk] }));
    passes(await check.check(headersWith(token), NOW), "terry@example.com");
    assert.deepEqual(server.calls, [CERTS, CERTS]);
  });
});

describe("The keys are kept between requests", () => {
  test("Two requests fetch the keys once", async () => {
    const server = keyServer();
    const check = createAccessCheck(SETTINGS, server.fetchKeys);
    passes(await check.check(headersWith(await sign(login())), NOW), "terry@example.com");
    passes(await check.check(headersWith(await sign(serviceToken())), NOW), "a5fb2cbd30fa9bd1b4b7a2f1ef2a6e0b.access");
    assert.deepEqual(server.calls, [CERTS]);
  });

  test("Requests at the same moment share one fetch", async () => {
    const server = keyServer();
    const check = createAccessCheck(SETTINGS, server.fetchKeys);
    const token = await sign(login());
    const results = await Promise.all([1, 2, 3].map(() => check.check(headersWith(token), NOW)));
    for (const result of results) {
      passes(result, "terry@example.com");
    }
    assert.deepEqual(server.calls, [CERTS]);
  });

  test("A new key the team published since is fetched, once", async () => {
    const server = keyServer({ keys: [teamJwk] });
    const check = createAccessCheck(SETTINGS, server.fetchKeys);
    passes(await check.check(headersWith(await sign(login())), NOW), "terry@example.com");
    server.answerWith(async () => Response.json({ keys: [rotatedJwk, teamJwk] }));
    const next = await sign(login(), { key: rotated.privateKey, header: { kid: "team-2" } });
    passes(await check.check(headersWith(next), NOW), "terry@example.com");
    passes(await check.check(headersWith(next), NOW), "terry@example.com");
    passes(await check.check(headersWith(await sign(login())), NOW), "terry@example.com");
    assert.deepEqual(server.calls, [CERTS, CERTS]);
  });

  test("A signature that fails under a key held does not fetch the keys again", async () => {
    const server = keyServer();
    const check = createAccessCheck(SETTINGS, server.fetchKeys);
    passes(await check.check(headersWith(await sign(login())), NOW), "terry@example.com");
    const forged = await sign(login(), { key: stranger.privateKey });
    refused(await check.check(headersWith(forged), NOW), /ERR_JWS_SIGNATURE_VERIFICATION_FAILED/u);
    assert.deepEqual(server.calls, [CERTS]);
  });

  const failures: [string, () => Promise<Response>, RegExp][] = [
    ["a fetch that rejects", () => Promise.reject(new TypeError("network down")), /keys could not be fetched/u],
    ["status 500", async () => Response.json({ keys: [rotatedJwk] }, { status: 500 }), /status 500/u],
  ];
  for (const [name, answer, why] of failures) {
    test(`A failed fetch for a new key keeps the keys already held: ${name}`, async () => {
      const server = keyServer();
      const check = createAccessCheck(SETTINGS, server.fetchKeys);
      passes(await check.check(headersWith(await sign(login())), NOW), "terry@example.com");
      server.answerWith(answer);
      const next = await sign(login(), { key: rotated.privateKey, header: { kid: "team-2" } });
      refused(await check.check(headersWith(next), NOW), why);
      passes(await check.check(headersWith(await sign(login())), NOW), "terry@example.com");
      assert.deepEqual(server.calls, [CERTS, CERTS]);
    });
  }
});

describe("The check never throws", () => {
  test("A time that is not a finite number fails", async () => {
    const token = await sign(login());
    refused(await checkToken(token, Number.NaN), /^The time is not a finite number/u);
    refused(await checkToken(token, Number.POSITIVE_INFINITY), /^The time is not a finite number/u);
  });

  test("Headers that are not Headers fail", async () => {
    const check = createAccessCheck(SETTINGS, keyServer().fetchKeys);
    refused(await check.check({} as Headers, NOW), /^The check could not be made/u);
  });
});
