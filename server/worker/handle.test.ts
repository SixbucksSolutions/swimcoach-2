// The api part's own tests (docs/design.md section 4.4): handle with a fake board, access check and assets. The order
// of checks, every error and its words, Allow, Cache-Control, the page's files and the test clock switch.
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { Report, StateBody, StopRequest } from "../../shared/contract.ts";
import { REPORT_PATH, STATE_PATH, STOP_PATH } from "../../shared/contract.ts";
import { FONT_PATH, isPageFile } from "../../shared/page-files.ts";
import { CompactSign, exportJWK, generateKeyPair, type JWK } from "jose";
import type { AccessCheck, AccessSettings, KeyFetch } from "../access/api.ts";
import { createAccessCheck } from "../access/api.ts";
import type { ReportOutcome, StopOutcome } from "../store/api.ts";
import type { BoardPort, Deps } from "./api.ts";
import { handle } from "./api.ts";
import { BODY_LIMIT, CLOCK_HEADER, REFUSED_LOG, routeOf, testClockOn } from "./handle.ts";

const ORIGIN = "https://swimcoach.test";
const NOW = 1_794_573_043.125;

const REPORT: Report = {
  agent: "claude",
  project: "FGA",
  milestone: "M12",
  active_hours: 1,
  cap_hours: 4,
  lanes: { ready_for_work: 1, in_progress: 1, needs_terry: 0, ready_for_review: 1, completed: 0 },
};

const EMPTY_STATE: StateBody = {
  now: NOW,
  last_report_at: null,
  feed: "no_data",
  thresholds: {
    stale_minutes: 25,
    stall_minutes: 45,
    trend_minutes: 60,
    min_history_minutes: 45,
    min_block_used: 0.15,
    min_stories_for_rtr: 3,
  },
  milestones: [],
};

type Call =
  | { readonly method: "report"; readonly report: Report; readonly at: number }
  | { readonly method: "stop"; readonly request: StopRequest }
  | { readonly method: "state"; readonly now: number }
  | { readonly method: "assets"; readonly path: string };

interface Fakes {
  readonly calls: Call[];
  /** The time each access check was given. */
  readonly accessTimes: number[];
  readonly deps: Deps;
}

interface Options {
  readonly authenticated?: boolean;
  readonly testClock?: boolean;
  readonly reportOutcome?: ReportOutcome;
  readonly stopOutcome?: StopOutcome;
  readonly boardThrows?: boolean;
  readonly assets?: (request: Request) => Promise<Response>;
}

function fakes(options: Options = {}): Fakes {
  const calls: Call[] = [];
  const accessTimes: number[] = [];
  const access: AccessCheck = {
    check: async (_headers, nowSeconds) => {
      accessTimes.push(nowSeconds);
      return options.authenticated === false ? { ok: false, why: "No assertion." } : { ok: true, caller: "terry" };
    },
  };
  const fail = (): never => {
    throw new Error("The board failed.");
  };
  const board: BoardPort = {
    async report(report, at) {
      calls.push({ method: "report", report, at });
      if (options.boardThrows === true) {
        fail();
      }
      return (
        options.reportOutcome ?? {
          kind: "stored",
          project: report.project,
          milestone: report.milestone,
          received_at: at,
          added: true,
          sample: "stored",
        }
      );
    },
    async stop(request) {
      calls.push({ method: "stop", request });
      if (options.boardThrows === true) {
        fail();
      }
      return options.stopOutcome ?? { kind: "stopped", project: request.project, milestone: request.milestone };
    },
    async state(now) {
      calls.push({ method: "state", now });
      if (options.boardThrows === true) {
        fail();
      }
      return { ...EMPTY_STATE, now };
    },
  };
  const assets =
    options.assets ??
    (async (request: Request): Promise<Response> => {
      const path = new URL(request.url).pathname;
      calls.push({ method: "assets", path });
      if (path === "/" || path === "/css/frame.css") {
        return new Response("file", {
          status: 200,
          headers: { "Content-Type": "text/css", ETag: '"abc"', "Cache-Control": "public, max-age=3600" },
        });
      }
      return new Response("Not Found", { status: 404 });
    });
  return { calls, accessTimes, deps: { access, board, assets, testClock: options.testClock ?? false, now: () => NOW } };
}

interface Send {
  readonly headers?: Readonly<Record<string, string>>;
  readonly body?: unknown;
  readonly raw?: string | Uint8Array | undefined;
}

function request(method: string, path: string, send: Send = {}): Request {
  const headers = new Headers(send.headers);
  let body: string | Uint8Array | undefined = send.raw;
  if (send.body !== undefined) {
    body = JSON.stringify(send.body);
  }
  if (body !== undefined && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }
  return new Request(`${ORIGIN}${path}`, body === undefined ? { method, headers } : { method, headers, body });
}

interface Answer {
  readonly status: number;
  readonly headers: Headers;
  readonly body: unknown;
}

async function answer(response: Response): Promise<Answer> {
  const text = await response.text();
  const body = text === "" ? null : (JSON.parse(text) as unknown);
  return { status: response.status, headers: response.headers, body };
}

async function send(deps: Deps, method: string, path: string, options: Send = {}): Promise<Answer> {
  return answer(await handle(request(method, path, options), deps));
}

function errorOf(found: Answer): string {
  return (found.body as { error: string }).error;
}

function expectError(found: Answer, status: number, error: string, message: string): void {
  assert.equal(found.status, status);
  assert.equal(found.headers.get("Content-Type"), "application/json");
  assert.equal(found.headers.get("Cache-Control"), "no-store");
  const body = found.body as Record<string, unknown>;
  assert.equal(body.ok, false);
  assert.equal(body.error, error);
  assert.equal(body.message, message);
}

/** Runs `body` with console.warn caught, and gives back every line it wrote. */
async function warnings(body: () => Promise<void>): Promise<string[]> {
  const lines: string[] = [];
  const originalWarn = console.warn;
  console.warn = (...parts: unknown[]) => {
    lines.push(parts.map(String).join(" "));
  };
  try {
    await body();
  } finally {
    console.warn = originalWarn;
  }
  return lines;
}

describe("Authentication comes first (api.md 2, 4.2)", () => {
  it("Answers 401 unauthenticated on every path and method, and reaches nothing", async () => {
    const { calls, deps } = fakes({ authenticated: false });
    const lines = await warnings(async () => {
      for (const [method, path] of [
        ["GET", "/healthz"],
        ["GET", "/"],
        ["GET", "/nope"],
        ["GET", REPORT_PATH],
        ["POST", REPORT_PATH],
        ["POST", STOP_PATH],
        ["GET", STATE_PATH],
        ["GET", "/css/frame.css"],
      ] as const) {
        const found = await send(deps, method, path, {
          headers: { [CLOCK_HEADER]: "abc", "Content-Type": "text/plain" },
          raw: method === "POST" ? "{" : undefined,
        });
        expectError(found, 401, "unauthenticated", "A valid Cloudflare Access token is required.");
      }
    });
    assert.deepEqual(calls, []);
    assert.deepEqual(lines, Array(8).fill(`${REFUSED_LOG} No assertion.`), "One line a refused request");
  });
});

/** The team's keys for the sign-in tests below, and a stranger's. */
const keys = await generateKeyPair("RS256", { extractable: true });
const jwk: JWK = { ...(await exportJWK(keys.publicKey)), kid: "team-1", alg: "RS256", use: "sig" };
const stranger = await generateKeyPair("RS256", { extractable: true });

describe("A refused sign-in's reason goes to the log, never the body (api.md 2, design 2.4)", () => {
  const team = "snowy-team-1a2b.cloudflareaccess.com";
  const iss = `https://${team}`;
  const aud = "8f0d96b4746b0fe9fbadf29dd437d8d14b2a0d4b0ffa760be8afe5b8c44d3b9c";
  const settings: AccessSettings = { teamDomain: team, aud };
  const now = 1_800_000_000;
  /** A value put in a claim or a header of the token, to show that none of the token's values reaches the log. */
  const secret = "SECRET-claim-value-7f3a";

  function claims(changes: Record<string, unknown> = {}): Record<string, unknown> {
    return { aud: [aud], email: secret, exp: now + 600, nbf: now - 60, iss, sub: secret, ...changes };
  }

  async function sign(
    payload: Record<string, unknown> | string,
    options: { key?: CryptoKey; header?: Record<string, unknown> } = {},
  ): Promise<string> {
    const text = typeof payload === "string" ? payload : JSON.stringify(payload);
    return new CompactSign(new TextEncoder().encode(text))
      .setProtectedHeader({ alg: "RS256", kid: "team-1", ...options.header } as { alg: string })
      .sign(options.key ?? keys.privateKey);
  }

  /** A token with `header` and good claims, whose signature is junk: jose refuses the header before it looks. */
  function forged(header: Record<string, unknown>): Promise<string> {
    const part = (value: unknown): string => Buffer.from(JSON.stringify(value)).toString("base64url");
    return Promise.resolve(`${part(header)}.${part(claims())}.c2lnbmF0dXJl`);
  }

  const goodKeys: KeyFetch = async () => Response.json({ keys: [jwk] });

  interface Refusal {
    readonly name: string;
    readonly why: string;
    /** The assertion sent: a good one when this is missing, and none when it is null. */
    readonly token?: (() => Promise<string>) | null;
    readonly settings?: AccessSettings;
    readonly fetchKeys?: KeyFetch;
    readonly now?: number;
  }

  const refusals: readonly Refusal[] = [
    {
      name: "a team domain that is malformed",
      why: "The team domain is missing or malformed.",
      settings: { teamDomain: `https://${team}`, aud },
    },
    {
      name: "an AUD tag that is missing",
      why: "The AUD tag is missing or malformed.",
      settings: { teamDomain: team, aud: undefined },
    },
    { name: "a time that is not a number", why: "The time is not a finite number.", now: Number.NaN },
    { name: "no assertion", why: "No Cf-Access-Jwt-Assertion header.", token: null },
    {
      name: "keys answered with a status that is not 200",
      why: "The keys could not be fetched: status 500.",
      fetchKeys: async () => Response.json({ keys: [jwk] }, { status: 500 }),
    },
    {
      name: "keys that cannot be reached",
      why: "The keys could not be fetched: network down",
      fetchKeys: () => Promise.reject(new TypeError("network down")),
    },
    {
      name: "keys whose body is not JSON, and is not quoted",
      why: "The keys could not be fetched: SyntaxError",
      fetchKeys: async () => new Response(`<html>${secret}</html>`),
    },
    {
      name: "a key set that is malformed",
      why: "The keys could not be fetched: ERR_JWKS_INVALID",
      fetchKeys: async () => Response.json({ keys: secret }),
    },
    {
      name: "a signature by another key",
      why: "The signature does not verify: ERR_JWS_SIGNATURE_VERIFICATION_FAILED",
      token: () => sign(claims(), { key: stranger.privateKey }),
    },
    {
      name: "a key the team never published",
      why: "The signature does not verify: ERR_JWKS_NO_MATCHING_KEY",
      token: () => sign(claims(), { header: { kid: secret } }),
    },
    {
      name: "an algorithm other than RS256",
      why: "The signature does not verify: ERR_JOSE_ALG_NOT_ALLOWED",
      token: () => forged({ alg: "HS256", kid: "team-1" }),
    },
    {
      name: "a header parameter jose does not know, whose name is not quoted",
      why: "The signature does not verify: ERR_JOSE_NOT_SUPPORTED",
      token: () => forged({ alg: "RS256", kid: "team-1", crit: [secret], [secret]: true }),
    },
    { name: "claims that are not JSON", why: "The claims are not UTF-8 JSON.", token: () => sign(`{${secret}`) },
    {
      name: "claims that are not an object",
      why: "The claims are not a JSON object.",
      token: () => sign(`["${secret}"]`),
    },
    { name: "another issuer", why: "iss is not the team's own address.", token: () => sign(claims({ iss: secret })) },
    {
      name: "another audience",
      why: "aud does not contain the AUD tag.",
      token: () => sign(claims({ aud: [secret] })),
    },
    { name: "no exp", why: "exp is missing or not a number.", token: () => sign(claims({ exp: secret })) },
    { name: "an exp that is past", why: "exp is not in the future.", token: () => sign(claims({ exp: now - 1 })) },
    {
      name: "an nbf that is not a number",
      why: "nbf is present and not a number.",
      token: () => sign(claims({ nbf: secret })),
    },
    { name: "an nbf in the future", why: "nbf is in the future.", token: () => sign(claims({ nbf: now + 1 })) },
    {
      name: "no caller",
      why: "The assertion names no caller.",
      token: () => sign(claims({ email: undefined, sub: "", common_name: 7 })),
    },
  ];

  for (const refusal of refusals) {
    it(`Logs one line for ${refusal.name}, and answers 1.0's 401`, async () => {
      const token = refusal.token === null ? undefined : await (refusal.token ?? (() => sign(claims())))();
      const access = createAccessCheck(refusal.settings ?? settings, refusal.fetchKeys ?? goodKeys);
      const { calls, deps } = fakes();
      const at = refusal.now ?? now;
      const found: Answer[] = [];
      const lines = await warnings(async () => {
        const headers = token === undefined ? {} : { "Cf-Access-Jwt-Assertion": token };
        found.push(await send({ ...deps, access, now: () => at }, "GET", STATE_PATH, { headers }));
      });
      assert.deepEqual(lines, [`${REFUSED_LOG} ${refusal.why}`]);
      assert.equal(found.length, 1);
      const [answered] = found as [Answer];
      expectError(answered, 401, "unauthenticated", "A valid Cloudflare Access token is required.");
      assert.deepEqual(answered.body, {
        ok: false,
        error: "unauthenticated",
        message: "A valid Cloudflare Access token is required.",
      });
      assert.ok(!JSON.stringify(answered.body).includes(refusal.why), "The reason MUST NOT be in the body");
      assert.deepEqual(calls, []);
      const line = lines[0] ?? "";
      assert.ok(!line.includes(secret), "No value of the token, the keys or the claims is logged");
      assert.ok(!line.includes(jwk.n ?? "-"), "No key is logged");
      for (const part of token?.split(".") ?? []) {
        assert.ok(part === "" || !line.includes(part), "No part of the token is logged");
      }
    });
  }

  /** Sends a good signature over `changes` with the real check, and gives back the log's lines. */
  async function logOf(changes: Record<string, unknown>): Promise<string[]> {
    const access = createAccessCheck(settings, goodKeys);
    const { deps } = fakes();
    const token = await sign(claims(changes));
    return warnings(async () => {
      const found = await send({ ...deps, access, now: () => now }, "GET", STATE_PATH, {
        headers: { "Cf-Access-Jwt-Assertion": token },
      });
      expectError(found, 401, "unauthenticated", "A valid Cloudflare Access token is required.");
    });
  }

  it("Checks iss before aud: with both wrong, the line names iss", async () => {
    const lines = await logOf({ iss: secret, aud: [secret] });
    assert.deepEqual(lines, [`${REFUSED_LOG} iss is not the team's own address.`]);
  });

  it("Checks exp before nbf: with both wrong, the line names exp", async () => {
    assert.deepEqual(await logOf({ exp: now - 1, nbf: now + 1 }), [`${REFUSED_LOG} exp is not in the future.`]);
  });

  it("Writes a reason's line breaks as spaces, so a refusal is always one line", async () => {
    const access: AccessCheck = { check: async () => ({ ok: false, why: "Two\nlines,\r\n  and\u2028more." }) };
    const { deps } = fakes();
    const lines = await warnings(async () => {
      await send({ ...deps, access }, "GET", STATE_PATH);
    });
    assert.deepEqual(lines, [`${REFUSED_LOG} Two lines, and more.`]);
  });

  it("Logs nothing for a sign-in that passes", async () => {
    const access = createAccessCheck(settings, goodKeys);
    const { deps } = fakes();
    const token = await sign(claims());
    const found: Answer[] = [];
    const lines = await warnings(async () => {
      const headers = { "Cf-Access-Jwt-Assertion": token };
      found.push(await send({ ...deps, access, now: () => now }, "GET", "/healthz", { headers }));
    });
    assert.equal(found[0]?.status, 200);
    assert.deepEqual(lines, []);
  });
});

/**
 * The forms of a page file's path at d335e32, the last commit before shared/page-files.ts held them, copied word for
 * word from that commit's server/worker/handle.ts. The list MUST take exactly the paths these took, so that every path
 * the Worker answered then answers the same, and every other path is the same 404 (api.md 3).
 */
const FORMS_AT_D335E32: readonly RegExp[] = [
  /^\/manifest\.webmanifest$/u,
  /^\/css\/[a-z]+\.css$/u,
  /^\/js\/[a-z]+\.js$/u,
  /^\/js\/(?:[a-z0-9-]+\/)+[a-z0-9-]+\.js$/u,
  /^\/fonts\/InterVariable-latin\.woff2$/u,
  /^\/icons\/[a-z0-9-]+\.png$/u,
];

/** Every folder, name and ending below, joined: the page's own paths, near misses of each form, and the routes. */
const PATHS_TO_TRY: readonly string[] = (() => {
  const folders = ["/", "//", "/css/", "/CSS/", "/js/", "/js//", "/js/page/", "/js/shared/", "/js/vendor/",
    "/js/page/overview/", "/js/a-1/b-2/", "/js/Page/", "/js/./", "/fonts/", "/fonts/a/", "/icons/", "/api/",
    "/api/2026-12-15/", "/healthz/"];
  const names = ["", "a", "frame", "awake", "motion", "main", "contract", "config", "page-files", "report-rules",
    "preact", "preact-hooks", "a-b", "a_b", "a0", "0", "0-x", "A", "Main", "slotMath", "kit2", "a.b", "%61", ".",
    "InterVariable-latin", "intervariable-latin", "swimcoach-192", "swimcoach-512", "manifest", "index", "healthz",
    "state", "nope"];
  const endings = ["", "/", ".css", ".CSS", ".js", ".JS", ".mjs", ".js/", ".woff2", ".woff", ".png", ".PNG",
    ".webmanifest", ".json", ".html"];
  return folders.flatMap((folder) => names.flatMap((name) => endings.map((ending) => `${folder}${name}${ending}`)));
})();

describe("Paths and methods (api.md 1, 3, 7)", () => {
  it("Answers the routes and the page files' forms, and nothing else", () => {
    assert.equal(routeOf(REPORT_PATH), "report");
    assert.equal(routeOf(STOP_PATH), "stop");
    assert.equal(routeOf(STATE_PATH), "state");
    assert.equal(routeOf("/healthz"), "healthz");
    assert.equal(routeOf("/"), "page");
    for (const path of [
      "/manifest.webmanifest",
      "/css/frame.css",
      "/css/a.css",
      "/js/app.js",
      "/js/page/main.js",
      "/js/page/overview/slot-geometry.js",
      "/js/shared/report-rules.js",
      "/js/vendor/preact-jsx-runtime.js",
      "/js/a-1/b-2/c3.js",
      "/fonts/InterVariable-latin.woff2",
      "/icons/swimcoach-192.png",
      "/icons/a.png",
      "/icons/0-x.png",
    ]) {
      assert.equal(routeOf(path), "page_file", path);
    }
    for (const path of [
      "/index.html",
      "/api/report",
      "/api/2026-11-14/state",
      "/api/2026-12-15/state/",
      "/api/2026-12-15/st%61te",
      "/healthz/",
      "/Healthz",
      "//healthz",
      "/nope",
      "/manifest.webmanifest/",
      "/Manifest.webmanifest",
      "/manifest.json",
      // css: 1.0's names, [a-z]+.
      "/css/.css",
      "/css/A.css",
      "/css/a-b.css",
      "/css/a_b.css",
      "/css/a0.css",
      "/css/a.b.css",
      "/css/a/b.css",
      "/css/a.CSS",
      "/css/%61.css",
      "/CSS/a.css",
      // js at the top level: 1.0's names, [a-z]+.
      "/js/.js",
      "/js/0.js",
      "/js/a_b.js",
      "/js/a-b.js",
      "/js/A.js",
      "/js/a.b.js",
      "/js/%2e.js",
      "/js/x.JS",
      "/js/x.js/",
      // js in folders: 2.0's own names, [a-z0-9-]+ in each segment.
      "/js//x.js",
      "/js/page//x.js",
      "/js/page/.js",
      "/js/Page/main.js",
      "/js/page/Main.js",
      "/js/page/main_x.js",
      "/js/page/main.x.js",
      "/js/page/%6Dain.js",
      "/js/./main.js",
      "/js/page/main.mjs",
      // fonts: the one name the build writes.
      "/fonts/.woff2",
      "/fonts/nope.woff2",
      "/fonts/intervariable-latin.woff2",
      "/fonts/InterVariable-latin.woff",
      "/fonts/a/InterVariable-latin.woff2",
      "/fonts/InterVariable-latin.woff2/",
      // icons: 1.0's names, [a-z0-9-]+.
      "/icons/.png",
      "/icons/A.png",
      "/icons/a.b.png",
      "/icons/a_b.png",
      "/icons/a/b.png",
      "/icons/a.PNG",
      "/icons/%61.png",
    ]) {
      assert.equal(routeOf(path), undefined, path);
    }
  });

  it("Answers every path as at d335e32: the same route, and every other path the same 404", async () => {
    const { deps } = fakes();
    const named = new Set(["/", "/healthz", REPORT_PATH, STOP_PATH, STATE_PATH]);
    let pageFiles = 0;
    for (const path of PATHS_TO_TRY) {
      const pathname = new URL(`${ORIGIN}${path}`).pathname;
      const wasPageFile = FORMS_AT_D335E32.some((form) => form.test(pathname));
      assert.equal(isPageFile(pathname), wasPageFile, pathname);
      if (named.has(pathname)) {
        continue;
      }
      assert.equal(routeOf(pathname), wasPageFile ? "page_file" : undefined, pathname);
      if (!wasPageFile) {
        for (const method of ["GET", "POST", "PUT"]) {
          // biome-ignore lint/performance/noAwaitInLoops: one request at a time, each checked on its own
          expectError(await send(deps, method, path), 404, "not_found", "There is no such path.");
        }
        continue;
      }
      pageFiles += 1;
      const post = await send(deps, "POST", path);
      expectError(post, 405, "method_not_allowed", "This path accepts only GET.");
      assert.equal(post.headers.get("Allow"), "GET");
      if (pathname !== "/css/frame.css") {
        expectError(await send(deps, "GET", path), 404, "not_found", "There is no such path.");
      }
    }
    assert.ok(pageFiles > 100 && PATHS_TO_TRY.length > 2000, `${pageFiles} of ${PATHS_TO_TRY.length}`);
  });

  it("Routes a page file by shared/page-files.ts, the list the build writes from", () => {
    assert.equal(routeOf(FONT_PATH), "page_file");
    for (const path of ["/css/frame.css", "/js/page/main.js", "/css/kit2.css", "/js/page/slotMath.js", "/index.html"]) {
      assert.equal(routeOf(path) === "page_file", isPageFile(path), path);
    }
  });

  it("Answers an unknown path 404 not_found, whatever the method", async () => {
    const { deps } = fakes();
    for (const method of ["GET", "POST", "PUT"]) {
      expectError(await send(deps, method, "/index.html"), 404, "not_found", "There is no such path.");
    }
  });

  it("Answers a known path's wrong method 405 with Allow, HEAD included", async () => {
    const { calls, deps } = fakes();
    const cases = [
      [REPORT_PATH, "POST", ["GET", "HEAD", "PUT", "DELETE", "PATCH", "OPTIONS"]],
      [STOP_PATH, "POST", ["GET", "PUT"]],
      [STATE_PATH, "GET", ["POST", "HEAD", "PUT"]],
      ["/healthz", "GET", ["POST", "HEAD", "OPTIONS"]],
      ["/", "GET", ["POST", "HEAD"]],
      ["/css/nope.css", "GET", ["POST", "PUT"]],
      ["/js/a/b/nope.js", "GET", ["POST"]],
    ] as const;
    for (const [path, allow, methods] of cases) {
      for (const method of methods) {
        const response = await handle(request(method, path), deps);
        assert.equal(response.status, 405, `${method} ${path}`);
        assert.equal(response.headers.get("Allow"), allow);
        assert.equal(response.headers.get("Cache-Control"), "no-store");
        if (method !== "HEAD") {
          const body = (await answer(response)).body as Record<string, unknown>;
          assert.deepEqual(body, {
            ok: false,
            error: "method_not_allowed",
            message: `This path accepts only ${allow}.`,
          });
        }
      }
    }
    assert.deepEqual(calls, []);
  });

  it("Answers /healthz 200 {ok: true}, ignoring the query", async () => {
    const { deps } = fakes();
    const found = await send(deps, "GET", "/healthz?probe=1");
    assert.equal(found.status, 200);
    assert.deepEqual(found.body, { ok: true });
    assert.equal(found.headers.get("Cache-Control"), "no-store");
    assert.equal(found.headers.get("Content-Type"), "application/json");
  });
});

describe("The page's files (api.md 3, UX-268)", () => {
  it("Serves a file with must-revalidate caching and keeps its ETag", async () => {
    const { calls, deps } = fakes();
    for (const path of ["/", "/css/frame.css"]) {
      const found = await handle(request("GET", path), deps);
      assert.equal(found.status, 200);
      assert.equal(found.headers.get("Cache-Control"), "public, max-age=0, must-revalidate");
      assert.equal(found.headers.get("ETag"), '"abc"');
      assert.equal(await found.text(), "file");
    }
    assert.deepEqual(calls, [
      { method: "assets", path: "/" },
      { method: "assets", path: "/css/frame.css" },
    ]);
  });

  it("Passes a 304 through with the same caching", async () => {
    const { deps } = fakes({
      assets: async () => new Response(null, { status: 304, headers: { ETag: '"abc"' } }),
    });
    const found = await handle(request("GET", "/css/frame.css", { headers: { "If-None-Match": '"abc"' } }), deps);
    assert.equal(found.status, 304);
    assert.equal(found.headers.get("Cache-Control"), "public, max-age=0, must-revalidate");
  });

  it("Answers a file the build does not hold 404 not_found in the contract's shape", async () => {
    const { deps } = fakes();
    for (const path of ["/css/nope.css", "/js/page/nope.js", "/fonts/nope.woff2", "/icons/nope.png"]) {
      expectError(await send(deps, "GET", path), 404, "not_found", "There is no such path.");
    }
  });
});

describe("The test clock (api.md 9)", () => {
  it("Gives the access check the real clock, never the header's time", async () => {
    for (const testClock of [true, false]) {
      const { accessTimes, deps } = fakes({ testClock });
      await send(deps, "GET", STATE_PATH, { headers: { [CLOCK_HEADER]: "1000" } });
      await send(deps, "POST", REPORT_PATH, { body: REPORT, headers: { [CLOCK_HEADER]: "2000.5" } });
      await send(deps, "GET", "/healthz", { headers: { [CLOCK_HEADER]: "3000" } });
      await send(deps, "GET", STATE_PATH);
      assert.deepEqual(accessTimes, [NOW, NOW, NOW, NOW], `test clock ${String(testClock)}`);
    }
  });

  it("Turns on for exactly one value of the switch", () => {
    assert.equal(testClockOn("on"), true);
    for (const value of [undefined, "", "false", "0", "off", "true", "1", "yes", " on", "on ", "ON", "On", "on\n"]) {
      assert.equal(testClockOn(value), false, JSON.stringify(value));
    }
  });

  it("Refuses the header without the test clock, whatever it holds, on every route, before the body", async () => {
    const { calls, deps } = fakes({ testClock: false });
    for (const value of ["1794573043", "1794573043.25", "0", "abc", "", "-1"]) {
      for (const [method, path] of [
        ["GET", STATE_PATH],
        ["GET", "/healthz"],
        ["GET", "/"],
        ["GET", "/css/nope.css"],
        ["POST", REPORT_PATH],
        ["POST", STOP_PATH],
      ] as const) {
        const found = await send(deps, method, path, {
          headers: { [CLOCK_HEADER]: value, "Content-Type": "text/plain" },
          raw: method === "POST" ? "{" : undefined,
        });
        expectError(found, 400, "test_clock_disabled", "This deployment does not accept a test clock.");
      }
    }
    assert.deepEqual(calls, []);
  });

  it("Checks the path and the method before the header", async () => {
    const { deps } = fakes({ testClock: false });
    assert.equal(errorOf(await send(deps, "GET", "/nope", { headers: { [CLOCK_HEADER]: "1" } })), "not_found");
    assert.equal(
      errorOf(await send(deps, "GET", REPORT_PATH, { headers: { [CLOCK_HEADER]: "1" } })),
      "method_not_allowed",
    );
    const on = fakes({ testClock: true }).deps;
    assert.equal(errorOf(await send(on, "GET", "/nope", { headers: { [CLOCK_HEADER]: "abc" } })), "not_found");
  });

  it("Refuses a malformed value with the test clock, before Content-Type", async () => {
    const { calls, deps } = fakes({ testClock: true });
    for (const value of [
      "abc",
      "-1",
      "+5",
      "1e9",
      "1.2.3",
      "0x10",
      "1794573043.",
      ".5",
      "1794573043.1234567",
      "1234567890123",
      "",
    ]) {
      for (const [method, path] of [
        ["GET", STATE_PATH],
        ["GET", "/healthz"],
        ["POST", REPORT_PATH],
        ["POST", STOP_PATH],
      ] as const) {
        const found = await send(deps, method, path, {
          headers: { [CLOCK_HEADER]: value, "Content-Type": "text/plain" },
          raw: method === "POST" ? "{" : undefined,
        });
        expectError(found, 400, "invalid_test_clock", "The test clock value is not epoch seconds.");
      }
    }
    assert.deepEqual(calls, []);
  });

  it("Makes the header's value a report's time and the state's now, and the real clock otherwise", async () => {
    const { calls, deps } = fakes({ testClock: true });
    const reported = await send(deps, "POST", REPORT_PATH, {
      body: REPORT,
      headers: { [CLOCK_HEADER]: "1794573043.250001" },
    });
    assert.equal((reported.body as { received_at: number }).received_at, 1_794_573_043.250_001);
    const state = await send(deps, "GET", STATE_PATH, { headers: { [CLOCK_HEADER]: "123456789012" } });
    assert.equal((state.body as StateBody).now, 123_456_789_012);
    await send(deps, "GET", STATE_PATH);
    assert.deepEqual(calls, [
      { method: "report", report: REPORT, at: 1_794_573_043.250_001 },
      { method: "state", now: 123_456_789_012 },
      { method: "state", now: NOW },
    ]);
  });
});

describe("A write's body (api.md 1, 4.2)", () => {
  it("Refuses a write that is not application/json 415, before its size", async () => {
    const { calls, deps } = fakes();
    // Bytes, not a string: Request gives a string body text/plain when no type is set.
    const oversize = new TextEncoder().encode("x".repeat(BODY_LIMIT + 10));
    for (const type of [undefined, "text/plain", "text/json", "application/jsonx", "application/xml"]) {
      for (const path of [REPORT_PATH, STOP_PATH]) {
        const headers = new Headers();
        if (type !== undefined) {
          headers.set("Content-Type", type);
        }
        const sent = new Request(`${ORIGIN}${path}`, { method: "POST", headers, body: oversize });
        const response = await handle(sent, deps);
        expectError(await answer(response), 415, "unsupported_media_type", "Send the body as application/json.");
      }
    }
    assert.deepEqual(calls, []);
  });

  it("Accepts application/json in any case, with any parameter", async () => {
    const { deps } = fakes();
    for (const type of ["Application/JSON", "application/json; charset=utf-8", "application/json ; charset=latin1"]) {
      const found = await send(deps, "POST", REPORT_PATH, { body: REPORT, headers: { "Content-Type": type } });
      assert.equal(found.status, 200, type);
    }
  });

  it("Refuses a body over 16 KiB 413, before it is parsed, with or without Content-Length", async () => {
    const { calls, deps } = fakes();
    expectError(
      await send(deps, "POST", REPORT_PATH, { raw: "x".repeat(BODY_LIMIT + 1) }),
      413,
      "body_too_large",
      "The body is over 16 KiB.",
    );
    expectError(
      await send(deps, "POST", STOP_PATH, { raw: "x".repeat(512 * 1024) }),
      413,
      "body_too_large",
      "The body is over 16 KiB.",
    );
    const chunk = new TextEncoder().encode("x".repeat(4096));
    let sent = 0;
    const stream = new ReadableStream<Uint8Array>({
      pull(controller) {
        sent += 1;
        controller.enqueue(chunk);
        if (sent > 100) {
          controller.close();
        }
      },
    });
    const streamed = new Request(`${ORIGIN}${REPORT_PATH}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: stream,
      duplex: "half",
    } as RequestInit);
    expectError(await answer(await handle(streamed, deps)), 413, "body_too_large", "The body is over 16 KiB.");
    assert.ok(sent < 10, `read ${String(sent)} chunks of a body already over the limit`);
    assert.deepEqual(calls, []);
  });

  it("Takes a body of exactly 16 KiB to its rules", async () => {
    const { deps } = fakes();
    const base = JSON.stringify({ ...REPORT, pad: "" });
    const padded = JSON.stringify({ ...REPORT, pad: "x".repeat(BODY_LIMIT - base.length) });
    assert.equal(padded.length, BODY_LIMIT);
    assert.equal(errorOf(await send(deps, "POST", REPORT_PATH, { raw: padded })), "invalid_report");
  });

  it("Refuses a body that is not UTF-8 JSON 400 invalid_json", async () => {
    const { calls, deps } = fakes();
    const bom = String.fromCharCode(0xfe_ff);
    const bodies: (string | Uint8Array)[] = [
      "",
      "{",
      "{'a': 1}",
      `${bom}${bom}${JSON.stringify(REPORT)}`,
      Uint8Array.from([0x7b, 0x22, 0xc3, 0x28, 0x22, 0x3a, 0x31, 0x7d]),
      Uint8Array.from([0xff, 0xfe, 0x7b, 0x00, 0x7d, 0x00]),
    ];
    for (const raw of bodies) {
      for (const path of [REPORT_PATH, STOP_PATH]) {
        expectError(await send(deps, "POST", path, { raw }), 400, "invalid_json", "The body is not UTF-8 JSON.");
      }
    }
    assert.deepEqual(calls, []);
  });

  it("Accepts and ignores one leading byte order mark", async () => {
    const { calls, deps } = fakes();
    const bom = String.fromCharCode(0xfe_ff);
    assert.equal((await send(deps, "POST", REPORT_PATH, { raw: `${bom}${JSON.stringify(REPORT)}` })).status, 200);
    assert.equal(
      (await send(deps, "POST", STOP_PATH, { raw: `${bom}${JSON.stringify({ project: "FGA", milestone: "M12" })}` }))
        .status,
      200,
    );
    assert.deepEqual(
      calls.map((call) => call.method),
      ["report", "stop"],
    );
  });
});

describe("Report (api.md 4)", () => {
  it("Refuses a report against its rules 400 invalid_report with problems, and stores nothing", async () => {
    const { calls, deps } = fakes();
    for (const body of [{}, [], null, 42, { ...REPORT, agent: "gpt" }, { ...REPORT, need_me: "x" }]) {
      const found = await send(deps, "POST", REPORT_PATH, { body });
      expectError(found, 400, "invalid_report", "The report breaks the schema; nothing was stored.");
      const problems = (found.body as { problems: unknown[] }).problems;
      assert.ok(Array.isArray(problems) && problems.length > 0);
    }
    assert.deepEqual(calls, []);
  });

  it("Answers a stored report 200 with the board's outcome, in 1.0's order of keys", async () => {
    const { deps } = fakes({
      reportOutcome: {
        kind: "stored",
        project: "fga",
        milestone: "m12",
        received_at: 5,
        added: false,
        sample: "duplicate",
      },
    });
    const response = await handle(request("POST", `${REPORT_PATH}?dry_run=1`, { body: REPORT }), deps);
    assert.equal(response.status, 200);
    assert.equal(response.headers.get("Cache-Control"), "no-store");
    assert.equal(
      await response.text(),
      '{"ok":true,"project":"fga","milestone":"m12","received_at":5,"added":false,"sample":"duplicate"}',
    );
  });

  it("Answers a report earlier than the milestone's last update 409 clock_went_backward", async () => {
    const { deps } = fakes({ reportOutcome: { kind: "clock_went_backward" } });
    expectError(
      await send(deps, "POST", REPORT_PATH, { body: REPORT }),
      409,
      "clock_went_backward",
      "The report's time is earlier than the milestone's last update; nothing was stored.",
    );
  });
});

describe("Stop (api.md 5)", () => {
  it("Refuses a malformed stop 400 invalid_stop with problems", async () => {
    const { calls, deps } = fakes();
    for (const body of [{}, [], null, { project: "FGA" }, { project: "FGA", milestone: "M12", force: true }]) {
      const found = await send(deps, "POST", STOP_PATH, { body });
      expectError(found, 400, "invalid_stop", "The stop request breaks the schema; nothing was changed.");
      assert.ok(((found.body as { problems: unknown[] }).problems ?? []).length > 0);
    }
    assert.deepEqual(calls, []);
  });

  it("Answers a stop 200 with the stored spelling, and an untracked one 404 not_tracked", async () => {
    const stopped = fakes({ stopOutcome: { kind: "stopped", project: "Fga", milestone: "m12" } }).deps;
    const response = await handle(request("POST", STOP_PATH, { body: { project: "FGA", milestone: "M12" } }), stopped);
    assert.equal(response.status, 200);
    assert.equal(await response.text(), '{"ok":true,"project":"Fga","milestone":"m12"}');
    const untracked = fakes({ stopOutcome: { kind: "not_tracked" } }).deps;
    expectError(
      await send(untracked, "POST", STOP_PATH, { body: { project: "FGA", milestone: "M12" } }),
      404,
      "not_tracked",
      "That milestone is not tracked; nothing was changed.",
    );
  });
});

describe("State (api.md 6)", () => {
  it("Answers the board's body as it is, no-store, ignoring the query", async () => {
    const { deps } = fakes();
    const found = await send(deps, "GET", `${STATE_PATH}?since=9999999999999`);
    assert.equal(found.status, 200);
    assert.deepEqual(found.body, EMPTY_STATE);
    assert.equal(found.headers.get("Cache-Control"), "no-store");
    assert.equal(found.headers.get("Content-Type"), "application/json");
  });
});

describe("Anything unexpected (api.md 8)", () => {
  it("Answers 500 internal with 1.0's fixed words, and never throws", async () => {
    const { deps } = fakes({ boardThrows: true });
    const originalError = console.error;
    console.error = () => undefined;
    try {
      for (const [method, path, body] of [
        ["POST", REPORT_PATH, REPORT],
        ["POST", STOP_PATH, { project: "FGA", milestone: "M12" }],
        ["GET", STATE_PATH, undefined],
      ] as const) {
        expectError(
          await send(deps, method, path, body === undefined ? {} : { body }),
          500,
          "internal",
          "The Worker failed unexpectedly.",
        );
      }
      const broken = fakes({
        assets: async () => {
          throw new Error("The assets failed.");
        },
      }).deps;
      expectError(await send(broken, "GET", "/"), 500, "internal", "The Worker failed unexpectedly.");
    } finally {
      console.error = originalError;
    }
  });
});
