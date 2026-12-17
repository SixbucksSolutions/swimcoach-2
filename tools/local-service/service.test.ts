// The local service's own tests (docs/design.md, section 4.4): each starts the stand-in Worker of stand-in/ through
// startLocalService, and looks at what reached it.
import assert from "node:assert/strict";
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import process from "node:process";
import { after, before, describe, test } from "node:test";
import { createLocalJWKSet, type JSONWebKeySet, jwtVerify } from "jose";
import { readConfig } from "../../shared/config.ts";
import { TEST_CLOCK_ON } from "../../shared/contract.ts";
import { CLIENT_ID, TEAM_DOMAIN } from "./access.ts";
import { type LocalService, startLocalService } from "./api.ts";
import type { Echo } from "./stand-in/worker.ts";

const STAND_IN = join(import.meta.dirname, "stand-in");
const WRANGLER_CONFIG = join(STAND_IN, "wrangler.jsonc");

/** The stand-in config's own Access settings, which the service MUST replace. */
const CONFIG_DOMAIN = "production-team.cloudflareaccess.com";
const CONFIG_AUD = "0".repeat(64);

interface Token {
  readonly id: string;
  readonly secret: string;
}

function token(service: LocalService): Token {
  const read = readConfig(readFileSync(service.config));
  assert.ok(read.ok, "The config file is usable");
  return { id: read.config.access_client_id, secret: read.config.access_client_secret };
}

function tokenHeaders(given: Token): Record<string, string> {
  return { "CF-Access-Client-Id": given.id, "CF-Access-Client-Secret": given.secret };
}

async function get(service: LocalService, path: string, headers: Record<string, string>, init: RequestInit = {}) {
  const response = await fetch(`${service.url}${path}`, { headers, redirect: "manual", ...init });
  return { status: response.status, headers: response.headers, text: await response.text() };
}

async function echo(service: LocalService, path = "/", init: RequestInit = {}): Promise<Echo> {
  const answer = await get(service, path, tokenHeaders(token(service)), init);
  assert.equal(answer.status, 200, answer.text);
  return JSON.parse(answer.text) as Echo;
}

async function count(service: LocalService): Promise<number> {
  const answer = await get(service, "/__stand-in/count", tokenHeaders(token(service)));
  assert.equal(answer.status, 200, answer.text);
  return (JSON.parse(answer.text) as { count: number }).count;
}

/** A copy of the stand-in's config in a folder of its own, whose main is the stand-in's Worker. */
function configCopy(change: (config: Record<string, unknown>) => void = () => {}): string {
  const folder = mkdtempSync(join(tmpdir(), "swimcoach-local-test-"));
  const text = readFileSync(WRANGLER_CONFIG, "utf8").replace(/^\s*\/\/.*$/gmu, "");
  const config = JSON.parse(text) as Record<string, unknown>;
  config.$schema = undefined;
  config.main = join(STAND_IN, "worker.ts");
  change(config);
  const path = join(folder, "wrangler.jsonc");
  writeFileSync(path, JSON.stringify(config, null, 2));
  return path;
}

describe("the stand-in for Access, with the test clock off", { timeout: 120_000 }, () => {
  let service: LocalService;
  before(async () => {
    service = await startLocalService({ wranglerConfig: WRANGLER_CONFIG, testClock: false });
  });
  after(async () => {
    await service.close();
  });

  test("listens on 127.0.0.1, and writes a config file of cli.md 5's shape for itself", () => {
    assert.match(service.url, /^http:\/\/127\.0\.0\.1:\d+$/u);
    const read = readConfig(readFileSync(service.config));
    assert.ok(read.ok);
    assert.equal(read.config.url, service.url);
    assert.equal(read.config.access_client_id, CLIENT_ID);
    assert.match(read.config.access_client_secret, /^[0-9a-f]{64}$/u);
    if (process.platform !== "win32") {
      assert.equal(statSync(service.config).mode & 0o777, 0o600, "Only its owner reads the file");
      assert.equal(statSync(dirname(service.config)).mode & 0o777, 0o700, "Only its owner opens the folder");
    }
  });

  test("redirects a request with no token to the team's login page, and the Worker never sees it", async () => {
    for (const method of ["GET", "POST", "HEAD"]) {
      const answer = await get(service, "/__stand-in/count", {}, { method });
      assert.equal(answer.status, 302, method);
      assert.equal(answer.headers.get("location"), `https://${TEAM_DOMAIN}/cdn-cgi/access/login`);
    }
    const cookie = await get(service, "/", { Cookie: "CF_Authorization=anything" });
    assert.equal(cookie.status, 302);
    const forged = await get(service, "/", { "Cf-Access-Jwt-Assertion": "eyJhbGciOiJub25lIn0.e30." });
    assert.equal(forged.status, 302);
    assert.equal(await count(service), 1, "None of them reached the Worker");
  });

  test("answers a wrong token with 403, and the Worker never sees it", async () => {
    const right = token(service);
    const wrong: Record<string, string>[] = [
      { "CF-Access-Client-Id": right.id, "CF-Access-Client-Secret": "0".repeat(64) },
      { "CF-Access-Client-Id": "someone-else.access", "CF-Access-Client-Secret": right.secret },
      { "CF-Access-Client-Id": right.id },
      { "CF-Access-Client-Secret": right.secret },
      { "CF-Access-Client-Id": right.id, "CF-Access-Client-Secret": right.secret.slice(1) },
      { "CF-Access-Client-Id": "", "CF-Access-Client-Secret": "" },
    ];
    const before = await count(service);
    for (const headers of wrong) {
      const answer = await get(service, "/__stand-in/count", headers);
      assert.equal(answer.status, 403, JSON.stringify(headers));
      assert.equal(answer.text, "Forbidden");
    }
    assert.equal(await count(service), before + 1, "None of them reached the Worker");
  });

  test("lets the right token through with a signed assertion, which replaces the client's", async () => {
    const seen = await echo(service, "/api/2026-12-15/report?x=1", {
      method: "POST",
      headers: {
        ...tokenHeaders(token(service)),
        "Content-Type": "application/json",
        "Cf-Access-Jwt-Assertion": "the client's own",
      },
      body: '{"agent":"claude"}',
    });
    assert.equal(seen.method, "POST");
    assert.equal(seen.path, "/api/2026-12-15/report?x=1");
    assert.equal(seen.body, '{"agent":"claude"}');
    assert.equal(seen.headers["content-type"], "application/json");
    assert.equal(seen.headers["cf-access-client-id"], undefined, "The client ID does not reach the Worker");
    assert.equal(seen.headers["cf-access-client-secret"], undefined, "The secret does not reach the Worker");
    const assertion = seen.headers["cf-access-jwt-assertion"];
    assert.ok(assertion !== undefined && assertion !== "the client's own");
    assert.ok(seen.keys !== null && "status" in seen.keys, "The Worker fetched its team's keys");
    assert.equal(seen.keys.status, 200);
    const keys = createLocalJWKSet(seen.keys.body as JSONWebKeySet);
    const domain = seen.settings.ACCESS_TEAM_DOMAIN;
    const { payload, protectedHeader } = await jwtVerify(assertion, keys, {
      algorithms: ["RS256"],
      issuer: `https://${String(domain)}`,
      audience: seen.settings.ACCESS_AUD ?? "",
      requiredClaims: ["exp", "nbf"],
    });
    assert.equal(protectedHeader.alg, "RS256");
    assert.equal(payload.common_name, CLIENT_ID);
    assert.equal(payload.sub, "");
  });

  test("gives a new assertion for each request", async () => {
    const first = (await echo(service)).headers["cf-access-jwt-assertion"];
    await new Promise((done) => setTimeout(done, 1100));
    const second = (await echo(service)).headers["cf-access-jwt-assertion"];
    assert.notEqual(first, second);
  });

  test("gives the Worker the stand-in team's settings in place of the config's, and no test clock", async () => {
    const seen = await echo(service);
    assert.deepEqual(Object.keys(seen.settings).sort(), ["ACCESS_AUD", "ACCESS_TEAM_DOMAIN"]);
    assert.equal(seen.settings.ACCESS_TEAM_DOMAIN, TEAM_DOMAIN);
    assert.match(seen.settings.ACCESS_AUD ?? "", /^[0-9a-f]{64}$/u);
    assert.notEqual(seen.settings.ACCESS_AUD, CONFIG_AUD);
    assert.notEqual(seen.settings.ACCESS_TEAM_DOMAIN, CONFIG_DOMAIN);
    assert.deepEqual(seen.names, ["ACCESS_AUD", "ACCESS_TEAM_DOMAIN", "ASSETS", "COUNTER"]);
  });

  test("fails every outbound request of the Worker but its fetch of the team's keys", async () => {
    for (const url of [
      "https://example.com/",
      `https://${TEAM_DOMAIN}/cdn-cgi/access/login`,
      `http://${TEAM_DOMAIN}/cdn-cgi/access/certs`,
      `${service.url}/`,
    ]) {
      const path = `/__stand-in/outbound?url=${encodeURIComponent(url)}`;
      const answer = await get(service, path, tokenHeaders(token(service)));
      assert.deepEqual(JSON.parse(answer.text), { ok: true, status: 502 }, url);
    }
  });
});

describe("the test clock", { timeout: 120_000 }, () => {
  test("is TEST_CLOCK_ON when asked for", async () => {
    const service = await startLocalService({ wranglerConfig: WRANGLER_CONFIG, testClock: true });
    try {
      const seen = await echo(service);
      assert.equal(seen.settings.SWIMCOACH_TEST_CLOCK, TEST_CLOCK_ON);
      assert.equal(seen.settings.ACCESS_TEAM_DOMAIN, TEAM_DOMAIN);
      assert.deepEqual(Object.keys(seen.settings).sort(), ["ACCESS_AUD", "ACCESS_TEAM_DOMAIN", "SWIMCOACH_TEST_CLOCK"]);
    } finally {
      await service.close();
    }
  });

  test("stays off whatever a .dev.vars file, a .env file, CLOUDFLARE_ENV or the shell says", async () => {
    const config = configCopy();
    const folder = dirname(config);
    writeFileSync(join(folder, ".dev.vars"), "SWIMCOACH_TEST_CLOCK=on\nFROM_DEV_VARS=1\n");
    writeFileSync(join(folder, ".env"), "SWIMCOACH_TEST_CLOCK=on\nFROM_DOT_ENV=1\n");
    const shell = {
      SWIMCOACH_TEST_CLOCK: "on",
      CLOUDFLARE_ENV: "test",
      CLOUDFLARE_INCLUDE_PROCESS_ENV: "true",
      CLOUDFLARE_LOAD_DEV_VARS_FROM_DOT_ENV: "true",
    };
    const saved = Object.fromEntries(Object.keys(shell).map((name) => [name, process.env[name]]));
    Object.assign(process.env, shell);
    try {
      const service = await startLocalService({ wranglerConfig: config, testClock: false });
      try {
        assert.deepEqual(process.env.CLOUDFLARE_ENV, "test", "The shell's variables are put back");
        const seen = await echo(service);
        assert.deepEqual(Object.keys(seen.settings).sort(), ["ACCESS_AUD", "ACCESS_TEAM_DOMAIN"]);
        assert.equal(seen.settings.ACCESS_TEAM_DOMAIN, TEAM_DOMAIN);
      } finally {
        await service.close();
      }
    } finally {
      for (const [name, value] of Object.entries(saved)) {
        if (value === undefined) {
          delete process.env[name];
        } else {
          process.env[name] = value;
        }
      }
      rmSync(folder, { recursive: true, force: true });
    }
  });
});

describe("each start", { timeout: 120_000 }, () => {
  test("is a new, empty board, and close stops it and removes the config file", async () => {
    const first = await startLocalService({ wranglerConfig: WRANGLER_CONFIG, testClock: false });
    assert.equal(await count(first), 1);
    assert.equal(await count(first), 2);
    const { url, config } = first;
    await first.close();
    assert.equal(existsSync(config), false, "The config file is removed");
    assert.equal(existsSync(dirname(config)), false, "Its folder is removed");
    await assert.rejects(fetch(`${url}/`, { redirect: "manual" }), "Nothing listens there any more");
    await first.close();
    const second = await startLocalService({ wranglerConfig: WRANGLER_CONFIG, testClock: false });
    try {
      assert.equal(await count(second), 1, "The count starts again");
    } finally {
      await second.close();
    }
  });

  test("makes the config's assets folder, empty, when it is absent", async () => {
    const config = configCopy((raw) => {
      raw.assets = { directory: "built/page", binding: "ASSETS", run_worker_first: true };
    });
    const assets = join(dirname(config), "built", "page");
    try {
      assert.equal(existsSync(assets), false);
      const service = await startLocalService({ wranglerConfig: config, testClock: false });
      try {
        assert.deepEqual(readdirSync(assets), []);
        assert.equal((await echo(service)).method, "GET");
      } finally {
        await service.close();
      }
    } finally {
      rmSync(dirname(config), { recursive: true, force: true });
    }
  });

  test("fails when the Worker does not bundle, and leaves no folder of its own behind", async () => {
    const config = configCopy((raw) => {
      raw.main = join(STAND_IN, "no-such-worker.ts");
    });
    const temporary = mkdtempSync(join(tmpdir(), "swimcoach-local-test-tmp-"));
    const saved = process.env.TMPDIR;
    process.env.TMPDIR = temporary;
    try {
      await assert.rejects(startLocalService({ wranglerConfig: config, testClock: false }), (error: Error) => {
        assert.match(String((error.cause as Error | undefined)?.message), /entry-point file/u);
        return true;
      });
      assert.deepEqual(readdirSync(temporary), []);
    } finally {
      if (saved === undefined) {
        delete process.env.TMPDIR;
      } else {
        process.env.TMPDIR = saved;
      }
      rmSync(temporary, { recursive: true, force: true });
      rmSync(dirname(config), { recursive: true, force: true });
    }
  });
});
