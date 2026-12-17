// Builds what one case works with (types.ts): its own folders, its stand-in services, and the two ways to
// start the command.
import { randomBytes } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { BYTE_ORDER_MARK } from "../api/json.ts";
import { type Folders, launchCommand, launchShell, start } from "./command.ts";
import { doubleQuoted } from "./quote.ts";
import { accept, type Stub, startStub } from "./stub.ts";
import type { CaseContext, Shell } from "./types.ts";

/** Made up for this run, in the shape of an Access token. */
const TOKEN = { id: "cli-suite.access", secret: randomBytes(32).toString("hex") };
/** `swimcoach` where a shell reads a command: at the start of a line or after a pipe. */
const COMMAND_WORD = /(?<=^|\| )swimcoach(?= )/gmu;

interface ContextOptions {
  readonly id: string;
  /** The suite's temporary folder. */
  readonly root: string;
  readonly command: readonly string[];
  readonly service: CaseContext["service"];
  /** The real service's secret, looked for in every output beside the made-up one. */
  readonly serviceSecret: string;
}

interface OpenCase {
  readonly cli: CaseContext;
  readonly close: () => Promise<void>;
}

/** The line as the shell gets it: the command under test in place of `swimcoach`. */
function withCommand(shell: Shell, line: string, command: readonly string[]): string {
  let words = command.map(doubleQuoted).join(" ");
  if (shell === "powershell") {
    words = `& ${words}`;
  }
  return line.replace(COMMAND_WORD, () => words);
}

function keysFor(url: string): Record<string, string> {
  return { url, access_client_id: TOKEN.id, access_client_secret: TOKEN.secret };
}

/** Writes a file and the folders above it. An object is written as JSON. */
async function save(path: string, content: string | Uint8Array | object): Promise<string> {
  let data = content;
  if (typeof data !== "string" && !(data instanceof Uint8Array)) {
    data = JSON.stringify(data);
  }
  await mkdir(dirname(path), { recursive: true });
  await writeFile(path, data);
  return path;
}

async function openCase(options: ContextOptions): Promise<OpenCase> {
  const { command, service, serviceSecret } = options;
  const base = join(options.root, options.id);
  // The space is there on purpose: every path a case passes has one, as "C:\Users\First Last" does.
  const folders: Folders = {
    work: join(base, "work folder"),
    home: join(base, "home"),
    decoy: join(base, "other home"),
  };
  await Promise.all(Object.values(folders).map((path) => mkdir(path, { recursive: true })));
  const secrets = [TOKEN.secret, serviceSecret];
  const stubs: Stub[] = [];

  function write(name: string, content: string | Uint8Array | object): Promise<string> {
    return save(join(folders.work, name), content);
  }

  const cli: CaseContext = {
    run: (args, { stdin } = {}) => {
      const label = `swimcoach ${args.map((arg) => JSON.stringify(arg)).join(" ")}`;
      return start(launchCommand(command, args), { label, folders, secrets, stdin });
    },
    type: async (shell, line) => {
      const typed = withCommand(shell, line, command);
      // Windows PowerShell reads a script without a byte order mark in the machine's old code page.
      const script = await write(
        "typed.ps1",
        `${BYTE_ORDER_MARK}${typed}\r\nexit $LASTEXITCODE\r\n`,
      );
      return start(launchShell(shell, typed, script), {
        label: `${shell}: ${line}`,
        folders,
        secrets,
      });
    },
    stub: async (answer = accept) => {
      const stub = await startStub(answer);
      stubs.push(stub);
      const config = await write(`config ${stubs.length}.json`, keysFor(stub.url));
      return { ...stub, config };
    },
    write,
    keys: keysFor,
    writeDefaultConfig: async (keys) => {
      await save(join(folders.home, ".secrets", "swimcoach", "cli.json"), keys);
    },
    folder: folders.work,
    secret: TOKEN.secret,
    service,
  };
  return {
    cli,
    close: async () => {
      await Promise.all(stubs.map((stub) => stub.close()));
    },
  };
}

export type { OpenCase };
export { openCase };
