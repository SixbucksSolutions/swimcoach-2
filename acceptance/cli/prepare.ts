// What a suite that starts the command does before its first case, in this order: it reads the flags that
// name the command and the service, refuses a service that is not on this machine, and runs the opening
// check (preflight.ts). The command suite and the live suite (../live/) both begin here.
import { mkdtempSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import process from "node:process";
import { type Config, loadConfig } from "../api/config.ts";
import { createHarness } from "../api/harness.ts";
import { endCommands } from "./command.ts";
import { type OpenCase, openCase } from "./context.ts";
import { usesOurHome } from "./preflight.ts";
import type { CaseContext, CliCase } from "./types.ts";

/** The flags every such suite takes, for parseArgs. */
const COMMAND_FLAGS = {
  command: { type: "string", multiple: true, default: [] as string[] },
  config: { type: "string" },
  "allow-remote": { type: "boolean", default: false },
} as const;

/** The loopback hosts, as `URL.hostname` writes them. */
const LOOPBACK: readonly string[] = ["127.0.0.1", "[::1]", "localhost"];
/** The signals that would end the process without its "exit" handlers, and the exit status for each. */
const SIGNALS = { SIGHUP: 129, SIGINT: 130, SIGTERM: 143 } as const;

interface CommandFlags {
  readonly command: readonly string[];
  readonly config?: string | undefined;
  readonly "allow-remote": boolean;
}

interface Bench {
  readonly service: CaseContext["service"];
  /** The real service's address and Access token. The live suite loads the page with them. */
  readonly access: Config;
  /** Whether the service is on this machine. */
  readonly local: boolean;
  /** Folders and a command of one's own, under this name. */
  readonly open: (id: string) => Promise<OpenCase>;
  /** Opens them for one case, runs it, and closes them whatever happens. */
  readonly runCase: (entry: Pick<CliCase, "id" | "run">) => Promise<void>;
  /** Says what to clean up when a signal ends the suite, where no "after" hook runs. */
  readonly onInterrupt: (work: () => Promise<void>) => void;
}

function isLocal(url: string): boolean {
  return LOOPBACK.includes(new URL(url).hostname);
}

/** A word that names a file here becomes absolute, because the suite runs the command elsewhere. */
function resolveWord(word: string): string {
  if (statSync(word, { throwIfNoEntry: false })?.isFile() === true) {
    return resolve(word);
  }
  return word;
}

/** A temporary folder that goes when this process does. */
function temporaryRoot(): string {
  const root = mkdtempSync(join(tmpdir(), "swimcoach-command-"));
  process.on("exit", () => {
    try {
      rmSync(root, { recursive: true, force: true, maxRetries: 5 });
    } catch {
      // A virus scanner can hold a file open on Windows. That says nothing about the command.
      process.stderr.write(`Warning: the temporary folder ${root} could not be removed.\n`);
    }
  });
  return root;
}

/** What an interrupted suite still does before it ends. */
let cleanUp: (() => Promise<void>) | undefined;
let interrupted = false;

function onInterrupt(work: () => Promise<void>): void {
  cleanUp = work;
}

/** Ends the suite's commands, then cleans up, then exits. A second signal exits at once. */
async function interrupt(status: number): Promise<void> {
  if (interrupted) {
    process.exit(status);
  }
  interrupted = true;
  // First, so that no report arrives after the milestone it is about was stopped.
  endCommands();
  try {
    await cleanUp?.();
  } catch (error) {
    process.stderr.write(`${(error as Error).message}\n`);
  }
  process.exit(status);
}

/** Throws, with a message for the person who typed the flags, unless the suite MAY start. */
async function prepare(flags: CommandFlags): Promise<Bench> {
  if (flags.command.length === 0) {
    throw new Error("The flag --command is required.");
  }
  if (flags.config === undefined) {
    throw new Error("The flag --config is required.");
  }
  const configPath = resolve(flags.config);
  const loaded = await loadConfig(configPath);
  if (!loaded.ok) {
    throw new Error(loaded.message);
  }
  const { config } = loaded;
  const local = isLocal(config.url);
  if (!(local || flags["allow-remote"])) {
    const { host } = new URL(config.url);
    throw new Error(
      `The service at ${host} is not on this machine. Give --allow-remote to write to it all the same.`,
    );
  }

  const command = flags.command.map(resolveWord);
  const root = temporaryRoot();
  for (const [signal, status] of Object.entries(SIGNALS)) {
    process.on(signal, () => interrupt(status));
  }
  // The clock-free harness refuses to write anything that could touch Terry's own cards (api/guard.ts).
  const api = createHarness({ config, suite: "clock-free" });
  const service = { config: configPath, url: config.url, api };
  const serviceSecret = config.accessClientSecret;

  function open(id: string): Promise<OpenCase> {
    return openCase({ id, root, command, service, serviceSecret });
  }

  async function runCase(entry: Pick<CliCase, "id" | "run">): Promise<void> {
    const opened = await open(entry.id);
    try {
      await entry.run(opened.cli);
    } finally {
      await opened.close();
    }
  }

  // This MUST finish before any case starts, so it is not a case itself.
  await runCase({ id: "preflight", run: usesOurHome });
  return { service, access: config, local, open, runCase, onInterrupt };
}

export type { Bench };
export { COMMAND_FLAGS, isLocal, prepare };
