// Starts the repository's Worker on this machine, behind the stand-in for Access (docs/design.md, section 2.8).
//
//   node tools/local-service/run.ts [--test-clock] [-- <command> [arguments]]
//
// With a command, it adds "--config <file>" at the command's end, runs it, stops the service and exits with the
// command's status. Without one, it prints "Ready. Config file: <path>" once the service answers, and runs until
// SIGINT or SIGTERM. A service that does not start ends it with a message and status 1. README.md says more.
import { spawn } from "node:child_process";
import { constants } from "node:os";
import { join } from "node:path";
import process from "node:process";
import { parseArgs } from "node:util";
import { type LocalService, startLocalService } from "./api.ts";

const USAGE = "Usage: node tools/local-service/run.ts [--test-clock] [-- <command> [arguments]]";

/** The repository's own Wrangler config, at its top level. */
const WRANGLER_CONFIG = join(import.meta.dirname, "..", "..", "wrangler.jsonc");

const SIGNALS = ["SIGINT", "SIGTERM"] as const;

/** What the command line asks for, or why it cannot be read. */
export type Request =
  | { readonly ok: true; readonly testClock: boolean; readonly command: readonly string[] | null }
  | { readonly ok: false; readonly problem: string };

/** Reads the arguments after run.ts. A command, when there is one, follows "--" and is not read. */
export function readArguments(args: readonly string[]): Request {
  const parse = () =>
    parseArgs({
      args: [...args],
      options: { "test-clock": { type: "boolean" } },
      allowPositionals: true,
      strict: true,
      tokens: true,
    } as const);
  let parsed: ReturnType<typeof parse>;
  try {
    parsed = parse();
  } catch (error) {
    return { ok: false, problem: error instanceof Error ? error.message : String(error) };
  }
  const end = parsed.tokens.find((token) => token.kind === "option-terminator");
  const stray: string[] = [];
  for (const token of parsed.tokens) {
    if (token.kind === "positional" && (end === undefined || token.index < end.index)) {
      stray.push(token.value);
    }
  }
  if (stray.length > 0) {
    return { ok: false, problem: `The command goes after "--", and this came before it: ${stray.join(" ")}` };
  }
  const testClock = parsed.values["test-clock"] === true;
  if (end === undefined) {
    return { ok: true, testClock, command: null };
  }
  const command = args.slice(end.index + 1);
  if (command.length === 0) {
    return { ok: false, problem: 'No command follows "--".' };
  }
  return { ok: true, testClock, command };
}

/** An error's message and those of its causes, one after the other: Wrangler's own words are in the causes. */
function explain(error: unknown): string {
  const messages: string[] = [];
  for (let each: unknown = error; each !== undefined && messages.length < 8; ) {
    messages.push(each instanceof Error ? each.message : String(each));
    each = each instanceof Error ? each.cause : undefined;
  }
  return messages.join("\n");
}

function signalStatus(signal: NodeJS.Signals): number {
  return 128 + (constants.signals[signal] ?? 0);
}

/** Runs the command with --config added, and resolves with its status. Signals that reach run.ts are passed on. */
function runCommand(command: readonly string[], config: string): Promise<number> {
  const [program = "", ...rest] = command;
  return new Promise((done) => {
    const child = spawn(program, [...rest, "--config", config], { stdio: "inherit" });
    const pass = (signal: NodeJS.Signals): void => {
      child.kill(signal);
    };
    for (const signal of SIGNALS) {
      process.on(signal, pass);
    }
    const finish = (status: number): void => {
      for (const signal of SIGNALS) {
        process.off(signal, pass);
      }
      done(status);
    };
    child.on("error", (error) => {
      process.stderr.write(`The command could not be run: ${error.message}\n`);
      finish(127);
    });
    child.on("exit", (code, signal) => {
      finish(code ?? (signal === null ? 1 : signalStatus(signal)));
    });
  });
}

/** Waits for SIGINT or SIGTERM, and resolves with the status a process ended by it has. */
function untilSignal(): Promise<number> {
  return new Promise((done) => {
    const stop = (signal: NodeJS.Signals): void => {
      for (const each of SIGNALS) {
        process.off(each, stop);
      }
      done(signalStatus(signal));
    };
    for (const signal of SIGNALS) {
      process.on(signal, stop);
    }
  });
}

/** All of run.ts but its Wrangler config, so that tests run it with a Worker of their own. Resolves with its status. */
export async function runLocal(args: readonly string[], wranglerConfig: string): Promise<number> {
  const request = readArguments(args);
  if (!request.ok) {
    process.stderr.write(`${USAGE}\n${request.problem}\n`);
    return 1;
  }
  let service: LocalService;
  try {
    service = await startLocalService({ wranglerConfig, testClock: request.testClock });
  } catch (error) {
    process.stderr.write(`The local service did not start: ${explain(error)}\n`);
    return 1;
  }
  // Wrangler's local runtime ends the process on SIGINT and SIGTERM by itself, before the command has ended and the
  // service is stopped. From here on run.ts answers them: it passes them to the command, or stops, and then cleans up.
  for (const signal of SIGNALS) {
    process.removeAllListeners(signal);
  }
  try {
    if (request.command !== null) {
      return await runCommand(request.command, service.config);
    }
    const stopped = untilSignal();
    process.stdout.write(`Ready. Config file: ${service.config}\n`);
    return await stopped;
  } finally {
    await service.close();
  }
}

if (import.meta.main) {
  process.exitCode = await runLocal(process.argv.slice(2), WRANGLER_CONFIG);
  // Wrangler's local runtime can leave handles open after it is disposed; the service is stopped by now.
  process.exit();
}
