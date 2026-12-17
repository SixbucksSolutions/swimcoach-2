// The checks a suite MUST make before it sends or loads anything, run on its run.ts as a person starts it:
// the flags it needs, its refusal of a service that is not on this machine, and the opening check of the
// command. The command here is a fake that records what it was started with, so nothing needs a service,
// and no browser starts.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import process from "node:process";
import { after, describe, it } from "node:test";
import { fileURLToPath } from "node:url";

const SECRET = "selftest-secret-value-0123456789";
const LOCAL = "http://127.0.0.1:9";
const STOP = ["stop", "--project", "zz acceptance preflight", "--milestone", "none"];
const STOP_WITH_CONFIG = [...STOP, "--config", "no such config.json"];
/** Records its arguments, then exits with the first code, or with the second when it gets a --config. */
const FAKE = `import { appendFileSync } from "node:fs";
const [log, plain, withConfig, ...args] = process.argv.slice(2);
appendFileSync(log, JSON.stringify(args) + "\\n");
console.log("selftest output that no error shows");
process.exit(Number(args.includes("--config") ? withConfig : plain));
`;

interface Starter {
  readonly fakeCommand: (plain: number, withConfig: number) => string[];
  readonly configFor: (url: string) => string[];
  readonly refuses: (args: readonly string[], why: RegExp) => string[][];
}

/** What it takes to start the suite in this folder of acceptance/ with a fake command. */
function starterFor(suite: string): Starter {
  const run = fileURLToPath(new URL(`../${suite}/run.ts`, import.meta.url));
  const folder = mkdtempSync(join(tmpdir(), `swimcoach-${suite}-selftest-`));
  after(() => rmSync(folder, { recursive: true }));
  const log = join(folder, "log");
  const fake = join(folder, "fake.mjs");
  writeFileSync(fake, FAKE);

  /** The flags that give the fake command as the one under test. */
  function fakeCommand(plain: number, withConfig: number): string[] {
    const words = [process.execPath, fake, log, String(plain), String(withConfig)];
    return words.flatMap((word) => ["--command", word]);
  }

  function configFor(url: string): string[] {
    const path = join(folder, "config.json");
    writeFileSync(
      path,
      JSON.stringify({ url, access_client_id: "selftest.access", access_client_secret: SECRET }),
    );
    return ["--config", path];
  }

  /** Proves that the suite ends with exit 2 and runs no case. Returns what the command was started with. */
  function refuses(args: readonly string[], why: RegExp): string[][] {
    rmSync(log, { force: true });
    const { status, stdout, stderr } = spawnSync(process.execPath, [run, ...args], {
      encoding: "utf8",
    });
    assert.equal(status, 2, stderr);
    assert.match(stderr, why);
    assert.equal(stdout, "", "No case was registered");
    assert.ok(!stderr.includes(SECRET), "The secret is not shown");
    assert.ok(!stderr.includes("selftest output"), "What the command printed is not shown");
    if (!existsSync(log)) {
      return [];
    }
    const lines = readFileSync(log, "utf8").trim().split("\n");
    return lines.map((line) => JSON.parse(line) as string[]);
  }

  return { fakeCommand, configFor, refuses };
}

/** Registers the checks for the suite in this folder of acceptance/. */
function describeRefusals(suite: string): void {
  const { fakeCommand, configFor, refuses } = starterFor(suite);
  describe(`${suite}/run.ts, before its first case`, () => {
    it("Requires the command and the config file", () => {
      assert.deepEqual(refuses(configFor(LOCAL), /--command is required/u), []);
      assert.deepEqual(refuses(fakeCommand(6, 6), /--config is required/u), []);
    });

    it("Refuses a service that is not on this machine before the command starts", () => {
      const args = [...fakeCommand(6, 6), ...configFor("https://board.invalid")];
      assert.deepEqual(refuses(args, /board\.invalid is not on this machine.*--allow-remote/u), []);
    });

    it("Stops when the command may have found a config file of its own", () => {
      const config = configFor(LOCAL);
      // Exit 3 is what a stop of that name gets from the real board.
      for (const code of [0, 3, 5, 7]) {
        const started = refuses([...fakeCommand(code, 6), ...config], /not 6/u);
        assert.deepEqual(started, [STOP], "One harmless stop, and nothing after it");
      }
      const started = refuses([...fakeCommand(6, 3), ...config], /not 6/u);
      assert.deepEqual(started, [STOP, STOP_WITH_CONFIG]);
    });

    it("Stops when the command exits 6 but does not use the config file in its home folder", () => {
      const started = refuses([...fakeCommand(6, 6), ...configFor(LOCAL)], /0 requests/u);
      assert.deepEqual(started, [STOP, STOP_WITH_CONFIG, STOP]);
    });
  });
}

export { describeRefusals };
