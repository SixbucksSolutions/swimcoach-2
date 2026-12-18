// The local service (docs/design.md, section 2.8): a Worker started from its Wrangler config with Wrangler's local
// runtime, behind the stand-in for Access of access.ts.
//
// RFC 2119 keywords; the capitals are load-bearing.
//
// - The Worker MUST get no setting production lacks, but SWIMCOACH_TEST_CLOCK set to TEST_CLOCK_ON when asked, and the
//   stand-in team's domain and AUD tag in place of the real ones. So the config's top level is used whatever
//   CLOUDFLARE_ENV says, and no .dev.vars, .env file or shell variable reaches it. The settings Wrangler resolves are
//   checked before the service is ready, and a start whose settings differ fails.
// - Every outbound request of the Worker fails, but its fetch of the team's published keys, which is answered here.
// - Each start is a new, empty board: nothing is persisted. Every listener is on 127.0.0.1.
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import process from "node:process";
import { unstable_readConfig, unstable_startWorker } from "wrangler";
import { TEST_CLOCK_ON } from "../../shared/contract.ts";
import { createStandInTeam, type StandInTeam, startProxy } from "./access.ts";
import type { LocalOptions, LocalService } from "./api.ts";

/** How long the service has to answer once Wrangler says the Worker is ready, in milliseconds. */
const ANSWER_MS = 30_000;

/** The answer to any outbound request of the Worker but its fetch of the team's keys. */
export const REFUSED = "The local service lets the Worker reach no address but its team's published keys.";

type Worker = Awaited<ReturnType<typeof unstable_startWorker>>;
/** The Worker's settings and bindings as Wrangler resolved them, by name. */
export type Bindings = NonNullable<Worker["config"]["bindings"]>;
type StartInput = Parameters<typeof unstable_startWorker>[0];
type Outbound = NonNullable<NonNullable<StartInput["dev"]>["outboundService"]>;

/**
 * The variables of the shell that would let Wrangler give the Worker a setting of its own choosing, each set as here
 * while the Worker starts.
 *
 * - CLOUDFLARE_ENV picks another environment of the config.
 * - CLOUDFLARE_LOAD_DEV_VARS_FROM_DOT_ENV "false" keeps Wrangler from reading .env files and the shell's variables,
 *   which it reads for a config that declares secrets, whatever CLOUDFLARE_INCLUDE_PROCESS_ENV says. Wrangler reads
 *   that variable nowhere else, so it needs no setting here.
 *
 * A .dev.vars file is kept out by envFiles, below.
 */
const QUIET: Readonly<Record<string, string | undefined>> = {
  CLOUDFLARE_ENV: undefined,
  CLOUDFLARE_LOAD_DEV_VARS_FROM_DOT_ENV: "false",
  WRANGLER_SEND_METRICS: "false",
};

/** Runs `body` with QUIET's variables set, and puts the shell's back after. */
async function quietly<T>(body: () => Promise<T>): Promise<T> {
  const saved = new Map(Object.keys(QUIET).map((name) => [name, process.env[name]]));
  const put = (values: ReadonlyMap<string, string | undefined>): void => {
    for (const [name, value] of values) {
      if (value === undefined) {
        delete process.env[name];
      } else {
        process.env[name] = value;
      }
    }
  };
  put(new Map(Object.entries(QUIET)));
  try {
    return await body();
  } finally {
    put(saved);
  }
}

/** The settings the Worker MUST have, by name, and no other but those of the config's top level. */
function expectedSettings(team: StandInTeam, testClock: boolean): Record<string, string> {
  return {
    ACCESS_TEAM_DOMAIN: team.domain,
    ACCESS_AUD: team.aud,
    ...(testClock ? { SWIMCOACH_TEST_CLOCK: TEST_CLOCK_ON } : {}),
  };
}

/** Why the Worker's resolved settings are not what this service gives it, or null when they are. */
export function settingsProblem(
  bindings: Bindings,
  topLevel: Readonly<Record<string, unknown>>,
  expected: Readonly<Record<string, string>>,
): string | null {
  const found: Record<string, string> = {};
  for (const [name, binding] of Object.entries(bindings)) {
    if (binding.type === "secret_text") {
      return `${name} came from a file or the shell.`;
    }
    if (binding.type === "plain_text") {
      found[name] = binding.value;
    } else if (binding.type === "json") {
      found[name] = JSON.stringify(binding.value);
    }
  }
  for (const [name, value] of Object.entries(expected)) {
    if (found[name] !== value) {
      return `${name} is not the local service's own value.`;
    }
  }
  if (!("SWIMCOACH_TEST_CLOCK" in expected) && "SWIMCOACH_TEST_CLOCK" in found) {
    return "SWIMCOACH_TEST_CLOCK is set, and the test clock was not asked for.";
  }
  for (const name of Object.keys(found)) {
    if (!(name in expected) && !(name in topLevel)) {
      return `${name} is not a setting of the config's top level.`;
    }
  }
  return null;
}

/** Answers the Worker's fetch of the team's keys, and fails every other outbound request. */
function outbound(team: StandInTeam): Outbound {
  return (request) => {
    if (request.method === "GET" && request.url === team.certsUrl) {
      return Response.json(team.certs) as unknown as ReturnType<Outbound>;
    }
    const refusal = new Response(REFUSED, { status: 502, headers: { "content-type": "text/plain" } });
    return refusal as unknown as ReturnType<Outbound>;
  };
}

async function answers(url: string, team: StandInTeam): Promise<void> {
  const deadline = Date.now() + ANSWER_MS;
  const headers = { "CF-Access-Client-Id": team.clientId, "CF-Access-Client-Secret": team.clientSecret };
  for (;;) {
    try {
      const response = await fetch(`${url}/`, { headers, redirect: "manual" });
      await response.arrayBuffer();
      if (response.status !== 502) {
        return;
      }
    } catch {
      // Not listening yet.
    }
    if (Date.now() > deadline) {
      throw new Error(`The Worker did not answer within ${String(ANSWER_MS / 1000)} s.`);
    }
    await new Promise((done) => setTimeout(done, 100));
  }
}

export async function startLocalService(options: LocalOptions): Promise<LocalService> {
  const wranglerConfig = resolve(options.wranglerConfig);
  const folder = await mkdtemp(join(tmpdir(), "swimcoach-local-service-"));
  const undo: (() => Promise<void> | void)[] = [() => rmSync(folder, { recursive: true, force: true })];
  const close = async (): Promise<void> => {
    for (const step of undo.splice(0).reverse()) {
      try {
        await step();
      } catch {
        // Each step is tried, whatever the one before did.
      }
    }
  };
  try {
    const team = await createStandInTeam();
    const expected = expectedSettings(team, options.testClock);
    const noEnvFile = join(folder, "no.env");
    writeFileSync(noEnvFile, "");
    const worker = await quietly(async () => {
      const config = unstable_readConfig({ config: wranglerConfig });
      if (config.assets?.directory !== undefined) {
        mkdirSync(resolve(dirname(wranglerConfig), config.assets.directory), { recursive: true });
      }
      const started = await unstable_startWorker({
        config: wranglerConfig,
        envFiles: [noEnvFile],
        bindings: Object.fromEntries(
          Object.entries(expected).map(([name, value]) => [name, { type: "plain_text", value }]),
        ),
        sendMetrics: false,
        dev: {
          server: { hostname: "127.0.0.1", port: 0 },
          inspector: false,
          persist: false,
          watch: false,
          liveReload: false,
          logLevel: "error",
          registry: join(folder, "registry"),
          outboundService: outbound(team),
        },
      });
      undo.push(() => started.dispose());
      await started.ready;
      const problem = settingsProblem(started.config.bindings ?? {}, config.vars, expected);
      if (problem !== null) {
        throw new Error(`The Worker's settings are not the local service's: ${problem}`);
      }
      return started;
    });
    const proxy = await startProxy(team, await worker.url);
    undo.push(() => proxy.close());
    await answers(proxy.url, team);
    const config = join(folder, "cli.json");
    const file = { url: proxy.url, access_client_id: team.clientId, access_client_secret: team.clientSecret };
    writeFileSync(config, `${JSON.stringify(file, null, 2)}\n`, { mode: 0o664 });
    return { url: proxy.url, config, close };
  } catch (error) {
    await close();
    throw error;
  }
}
