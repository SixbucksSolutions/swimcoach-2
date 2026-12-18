// run.ts's own tests: its command line, and runLocal started in a process of its own with the stand-in Worker. Each
// message and status is 1.0's, as running 1.0's tools/local-service/run.ts showed it on 2026-12-17.
import assert from "node:assert/strict";
import { type ChildProcess, spawn } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { after, describe, test } from "node:test";
import { pathToFileURL } from "node:url";
import { readArguments } from "./run.ts";

const STAND_IN = join(import.meta.dirname, "stand-in", "wrangler.jsonc");
const RUN = pathToFileURL(join(import.meta.dirname, "run.ts")).href;

const scratch = mkdtempSync(join(tmpdir(), "swimcoach-local-run-test-"));
after(() => rmSync(scratch, { recursive: true, force: true }));

/**
 * A command for run.ts to run: it reads the config it is given, asks the stand-in for `/`, and prints a line. Its first
 * argument says what it does then: "wait" until SIGINT or SIGTERM, print which, and exit 0; "linger" the same, but
 * exit about a second after the signal; "kill" itself with SIGTERM; or exit with that number.
 */
const PROBE = join(scratch, "probe.mjs");
writeFileSync(
  PROBE,
  [
    'import { readFileSync } from "node:fs";',
    "const args = process.argv.slice(2);",
    'const config = JSON.parse(readFileSync(args.at(-1), "utf8"));',
    "const headers = {",
    "  'CF-Access-Client-Id': config.access_client_id,",
    "  'CF-Access-Client-Secret': config.access_client_secret,",
    "};",
    "const echo = await (await fetch(`${config.url}/`, { headers })).json();",
    "const clock = echo.settings.SWIMCOACH_TEST_CLOCK ?? null;",
    // The handlers go in before the line is printed: the tests signal as soon as they read it.
    "const waits = args[0] === 'wait' || args[0] === 'linger';",
    "if (waits) {",
    "  const delay = args[0] === 'linger' ? 1000 : 0;",
    "  for (const signal of ['SIGINT', 'SIGTERM']) {",
    "    process.on(signal, () => { console.log(`Got ${signal}`); setTimeout(() => process.exit(0), delay); });",
    "  }",
    "  setInterval(() => {}, 1000);",
    "}",
    "console.log(JSON.stringify({ args, clock, config: args.at(-1), pid: process.pid }));",
    "if (args[0] === 'kill') {",
    "  process.kill(process.pid, 'SIGTERM');",
    "} else if (!waits) {",
    "  process.exit(Number(args[0] ?? 0));",
    "}",
    "",
  ].join("\n"),
);

interface Ended {
  readonly status: number | null;
  readonly stdout: string;
  readonly stderr: string;
}

/** Starts runLocal(args, config) in a process of its own, as run.ts's own entry would. */
function start(args: readonly string[], config = STAND_IN): { child: ChildProcess; ended: Promise<Ended> } {
  const script = [
    `import { runLocal } from ${JSON.stringify(RUN)};`,
    `process.exitCode = await runLocal(${JSON.stringify(args)}, ${JSON.stringify(config)});`,
    "process.exit();",
  ].join("\n");
  const child = spawn(process.execPath, ["--input-type=module", "-e", script], { stdio: ["ignore", "pipe", "pipe"] });
  let stdout = "";
  let stderr = "";
  child.stdout?.on("data", (chunk: Buffer) => {
    stdout += chunk.toString("utf8");
  });
  child.stderr?.on("data", (chunk: Buffer) => {
    stderr += chunk.toString("utf8");
  });
  const ended = new Promise<Ended>((done) => {
    child.on("close", (status) => done({ status, stdout, stderr }));
  });
  return { child, ended };
}

async function until(child: ChildProcess, pattern: RegExp): Promise<string> {
  return new Promise((done, fail) => {
    let seen = "";
    const timer = setTimeout(() => fail(new Error(`Timed out waiting for ${String(pattern)}; saw ${seen}`)), 60_000);
    child.stdout?.on("data", (chunk: Buffer) => {
      seen += chunk.toString("utf8");
      const found = pattern.exec(seen);
      if (found !== null) {
        clearTimeout(timer);
        done(found[0]);
      }
    });
  });
}

const USAGE = "Usage: node tools/local-service/run.ts [--test-clock] [-- <command> [arguments]]\n";

interface Probed {
  readonly args: readonly string[];
  readonly clock: string | null;
  readonly config: string;
  readonly pid: number;
}

function alive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

describe("readArguments", () => {
  test("reads --test-clock wherever it stands, and every other argument as the command, as 1.0 does", () => {
    assert.deepEqual(readArguments([]), { ok: true, testClock: false, command: null });
    assert.deepEqual(readArguments(["--test-clock"]), { ok: true, testClock: true, command: null });
    assert.deepEqual(readArguments(["--"]), { ok: true, testClock: false, command: null });
    assert.deepEqual(readArguments(["--test-clock", "--"]), { ok: true, testClock: true, command: null });
    assert.deepEqual(readArguments(["--test-clock", "--", "node", "a.ts", "--suite", "full"]), {
      ok: true,
      testClock: true,
      command: ["node", "a.ts", "--suite", "full"],
    });
    assert.deepEqual(readArguments(["echo", "hi"]), { ok: true, testClock: false, command: ["echo", "hi"] });
    assert.deepEqual(readArguments(["echo", "--", "x"]), { ok: true, testClock: false, command: ["echo", "x"] });
    assert.deepEqual(readArguments(["echo", "hi", "--test-clock"]), {
      ok: true,
      testClock: true,
      command: ["echo", "hi"],
    });
    assert.deepEqual(readArguments(["--", "node", "--test-clock", "--", "x"]), {
      ok: true,
      testClock: false,
      command: ["node", "--test-clock", "--", "x"],
    });
  });

  test("puts 1.0's words before a problem with the arguments", () => {
    assert.deepEqual(readArguments(["--test-clock=on"]), {
      ok: false,
      problem: "The arguments cannot be read: Option '--test-clock' does not take an argument",
    });
    assert.deepEqual(readArguments(["echo", "--bogus"]).ok, false);
  });
});

describe("runLocal", { timeout: 120_000 }, () => {
  test("runs a command with --config added, exits with its status, and leaves only its output", async () => {
    const { ended } = start(["--", process.execPath, PROBE, "3"]);
    const { status, stdout, stderr } = await ended;
    assert.equal(status, 3, stderr);
    const lines = stdout.trimEnd().split("\n");
    assert.equal(lines.length, 1, stdout);
    const seen = JSON.parse(lines[0] ?? "") as Probed;
    assert.deepEqual(seen.args.slice(0, 2), ["3", "--config"]);
    assert.equal(seen.args.length, 3);
    assert.equal(seen.clock, null, "The test clock is off");
    assert.equal(existsSync(seen.config), false, "The config file is gone");
    assert.equal(stderr, "");
  });

  test("runs a command given without --, and drops a -- among its arguments, as 1.0 does", async () => {
    const { status, stdout, stderr } = await start([process.execPath, PROBE, "4", "--", "x"]).ended;
    assert.equal(status, 4, stderr);
    const seen = JSON.parse(stdout) as Probed;
    assert.deepEqual(seen.args.slice(0, 3), ["4", "x", "--config"]);
  });

  test("turns the test clock on with --test-clock, wherever it stands", async () => {
    for (const args of [
      ["--test-clock", "--", process.execPath, PROBE, "0"],
      [process.execPath, PROBE, "0", "--test-clock"],
    ]) {
      const { status, stdout, stderr } = await start(args).ended;
      assert.equal(status, 0, stderr);
      assert.equal((JSON.parse(stdout) as Probed).clock, "on", JSON.stringify(args));
    }
  });

  test("sends the command SIGTERM for SIGTERM or SIGINT, as 1.0 does, and exits 128 + the signal", async () => {
    for (const [signal, expected] of [
      ["SIGTERM", 143],
      ["SIGINT", 130],
    ] as const) {
      const { child, ended } = start(["--", process.execPath, PROBE, "wait"]);
      const line = await until(child, /\{.*\}\n/u);
      const seen = JSON.parse(line) as Probed;
      assert.ok(existsSync(seen.config));
      child.kill(signal);
      const { status, stdout } = await ended;
      assert.equal(status, expected, `${signal}, though the command exited 0`);
      const got = stdout.split("\n").at(-2);
      assert.equal(got, "Got SIGTERM", `${signal} to run.ts`);
      assert.equal(alive(seen.pid), false, "The command is not left running");
      assert.equal(existsSync(dirname(seen.config)), false, "The config file's folder is gone");
    }
  });

  test("waits for the command to end after passing a signal on, and leaves nothing running", async () => {
    const { child, ended } = start(["--", process.execPath, PROBE, "linger"]);
    const seen = JSON.parse(await until(child, /\{.*\}\n/u)) as Probed;
    let over = false;
    const done = ended.then((result) => {
      over = true;
      return result;
    });
    const sent = Date.now();
    child.kill("SIGTERM");
    await new Promise((wait) => setTimeout(wait, 500));
    assert.equal(over, false, "run.ts is still running while the command lingers");
    assert.ok(child.pid !== undefined && alive(child.pid), "run.ts's process is alive");
    assert.ok(alive(seen.pid), "The command is alive, finishing");
    const { status, stdout } = await done;
    assert.ok(Date.now() - sent >= 900, `run.ts ended ${String(Date.now() - sent)} ms after the signal`);
    assert.equal(status, 143);
    assert.ok(stdout.endsWith("Got SIGTERM\n"), stdout);
    assert.equal(alive(seen.pid), false, "The command is not left running");
    assert.equal(existsSync(dirname(seen.config)), false, "The config file's folder is gone");
  });

  test("exits 1 when a signal ends the command", async () => {
    const { status, stdout, stderr } = await start(["--", process.execPath, PROBE, "kill"]).ended;
    assert.equal(status, 1);
    assert.equal(stderr, "");
    assert.equal((JSON.parse(stdout) as Probed).args[0], "kill");
  });

  test("with no command, or a bare --, prints the Ready line once and runs until SIGTERM or SIGINT", async () => {
    for (const [args, signal, expected] of [
      [[], "SIGTERM", 143],
      [["--"], "SIGINT", 130],
    ] as const) {
      const { child, ended } = start(args);
      const line = await until(child, /^Ready\. Config file: (.+)\n/u);
      const config = line.slice("Ready. Config file: ".length).trimEnd();
      const file = JSON.parse(readFileSync(config, "utf8")) as Record<string, unknown>;
      assert.deepEqual(Object.keys(file), ["url", "access_client_id", "access_client_secret"]);
      child.kill(signal);
      const { status, stdout, stderr } = await ended;
      assert.equal(status, expected, `${signal}: ${stderr}`);
      assert.equal(stdout, line, "Nothing but the Ready line");
      assert.equal(existsSync(dirname(config)), false, "The config file's folder is gone");
    }
  });

  test("ends with 1.0's usage line, its words and status 1 on arguments it cannot read", async () => {
    const cases: [string[], string][] = [
      [
        ["--bogus"],
        "The arguments cannot be read: Unknown option '--bogus'. To specify a positional argument starting " +
          "with a '-', place it at the end of the command after '--', as in '-- \"--bogus\"\n",
      ],
      [["--test-clock=on"], "The arguments cannot be read: Option '--test-clock' does not take an argument\n"],
    ];
    for (const [args, words] of cases) {
      const { status, stdout, stderr } = await start(args).ended;
      assert.equal(status, 1);
      assert.equal(stdout, "");
      assert.equal(stderr, USAGE + words);
    }
  });

  test("ends with status 1 and a message when the Worker does not start", async () => {
    const broken = join(scratch, "broken.jsonc");
    const config = { name: "broken", main: join(scratch, "missing.ts"), compatibility_date: "2026-12-16" };
    writeFileSync(broken, JSON.stringify(config));
    const { status, stdout, stderr } = await start(["--", process.execPath, PROBE, "0"], broken).ended;
    assert.equal(status, 1);
    assert.equal(stdout, "");
    assert.match(stderr, /^The local service did not start: /u);
  });

  test("ends with 1.0's words and status 1 when the command cannot be started", async () => {
    const missing = join(scratch, "no-such-command");
    for (const args of [["--", missing], [missing]]) {
      const { status, stdout, stderr } = await start(args).ended;
      assert.equal(status, 1);
      assert.equal(stdout, "");
      assert.equal(stderr, `The command did not run: spawn ${missing} ENOENT\n`);
    }
  });
});
