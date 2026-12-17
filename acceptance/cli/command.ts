// Starts the command under test. Every start goes through here, because of two rules:
//
// - HOME and USERPROFILE point at folders of the suite's own. On Terry's laptop the default config path
//   holds the real token (contract/cli.md section 5), and a broken command MUST NOT find it.
// - Both output streams are searched for every secret the command was given before anything else looks
//   at them. A failure says which stream held one and never shows the text.
//
// No command outlives the suite either: whatever still runs when this process exits is ended with it.
import { type ChildProcess, spawn, spawnSync } from "node:child_process";
import { parse } from "node:path";
import process from "node:process";
import { batchLine } from "./quote.ts";
import type { Run, RunOptions, Shell } from "./types.ts";

const WINDOWS = process.platform === "win32";
const BATCH_FILE = /\.(?:cmd|bat)$/iu;
/** Set by this module, or meaning something to a Node child of node:test that is not meant for it. */
const REPLACED = /^(?:home|userprofile|homedrive|homepath|node_test_context)$/iu;
/** Longer than the command's own 15 s, so only a command that hangs meets it. */
const RUN_LIMIT_MS = 45_000;
/** taskkill takes well under a second. The suite MUST NOT wait for one that hangs. */
const TASKKILL_LIMIT_MS = 10_000;

/** The folders of one case. The command's current folder is none of the checkout's. */
interface Folders {
  readonly work: string;
  readonly home: string;
  /** What the other platform's variable names: a command that reads the wrong one finds nothing. */
  readonly decoy: string;
}

interface Launch {
  readonly file: string;
  readonly args: readonly string[];
  /** True when `args` is already quoted for cmd.exe and Node MUST NOT quote it again. */
  readonly verbatim?: boolean;
}

interface StartOptions extends RunOptions {
  readonly label: string;
  readonly folders: Folders;
  readonly secrets: readonly string[];
}

function cmdLine(line: string): Launch {
  // With /s, cmd strips the first and the last quote and reads the rest as it stands.
  return { file: "cmd.exe", args: ["/d", "/s", "/c", `"${line}"`], verbatim: true };
}

/** How to start the command with these arguments. */
function launchCommand(command: readonly string[], args: readonly string[]): Launch {
  const [program = "", ...rest] = command;
  if (WINDOWS && BATCH_FILE.test(program)) {
    return cmdLine(batchLine(program, [...rest, ...args]));
  }
  return { file: program, args: [...rest, ...args] };
}

/** How to have a shell read a line. `script` is a file that holds it, which PowerShell runs. */
function launchShell(shell: Shell, line: string, script: string): Launch {
  if (shell === "cmd") {
    return cmdLine(line);
  }
  if (shell === "powershell") {
    const flags = ["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-File"];
    return { file: "powershell.exe", args: [...flags, script] };
  }
  return { file: "sh", args: ["-c", line] };
}

function environment({ home, decoy }: Folders): NodeJS.ProcessEnv {
  // biome-ignore lint/style/noProcessEnv: the command needs the rest of it: PATH, and SystemRoot on Windows.
  const inherited = Object.entries(process.env).filter(([name]) => !REPLACED.test(name));
  let homes = { HOME: home, USERPROFILE: decoy };
  if (WINDOWS) {
    homes = { HOME: decoy, USERPROFILE: home };
  }
  // Windows has a second name for the home folder, in two parts. Left out, Node could put the real one back.
  const drive = parse(homes.USERPROFILE).root.slice(0, -1);
  const split = { HOMEDRIVE: drive, HOMEPATH: homes.USERPROFILE.slice(drive.length) };
  return { ...Object.fromEntries(inherited), ...homes, ...split };
}

/** Throws when a stream holds a secret, without showing the stream. */
function refuseSecrets(run: Run, secrets: readonly string[]): void {
  for (const stream of ["stdout", "stderr"] as const) {
    if (secrets.some((secret) => run[stream].includes(secret))) {
      throw new Error(`${run.label}: the command printed the service token secret on ${stream}.`);
    }
  }
}

/**
 * Ends the command and whatever it started: a shell, or cmd.exe, would leave the program behind. It is
 * synchronous, so it also works in an "exit" handler, and no event of the command can come in between.
 */
function endTree(child: ChildProcess): void {
  if (child.pid === undefined) {
    return;
  }
  if (WINDOWS) {
    const tree = ["/pid", String(child.pid), "/t", "/f"];
    spawnSync("taskkill", tree, { stdio: "ignore", timeout: TASKKILL_LIMIT_MS });
    // In case taskkill is missing, slow or failed. It does nothing to a command that has ended.
    child.kill("SIGKILL");
    return;
  }
  try {
    // The command leads a process group of its own (`detached`, below).
    process.kill(-child.pid, "SIGKILL");
  } catch {
    // It ended by itself in the meantime.
  }
}

/** Every command that has not ended. Its own process group keeps a signal to the suite from it. */
const running = new Set<ChildProcess>();
let over = false;

/** Ends every command still running, and lets no other start. */
function endCommands(): void {
  over = true;
  for (const child of running) {
    endTree(child);
  }
}
process.on("exit", endCommands);

function start(launch: Launch, options: StartOptions): Promise<Run> {
  const { label, folders, secrets, stdin = "" } = options;
  if (over) {
    return Promise.reject(new Error(`${label}: the suite was interrupted.`));
  }
  return new Promise((resolve, reject) => {
    const child = spawn(launch.file, launch.args, {
      cwd: folders.work,
      env: environment(folders),
      stdio: "pipe",
      detached: !WINDOWS,
      windowsHide: true,
      windowsVerbatimArguments: launch.verbatim === true,
    });
    running.add(child);
    const limit = setTimeout(() => {
      // First, so that the killed command's own "close" cannot pass for a finished run.
      reject(new Error(`${label}: the command was still running after ${RUN_LIMIT_MS / 1000} s.`));
      endTree(child);
      child.stdout.destroy();
      child.stderr.destroy();
    }, RUN_LIMIT_MS);
    const stdout: Buffer[] = [];
    const stderr: Buffer[] = [];
    child.stdout.on("data", (chunk: Buffer) => stdout.push(chunk));
    child.stderr.on("data", (chunk: Buffer) => stderr.push(chunk));
    // A command that refuses its arguments exits without reading its input, which breaks the pipe.
    child.stdin.on("error", () => undefined);
    child.stdin.end(stdin);
    child.on("error", (error) => {
      clearTimeout(limit);
      running.delete(child);
      reject(new Error(`${label}: ${launch.file} did not start.`, { cause: error }));
    });
    child.on("close", (code) => {
      clearTimeout(limit);
      running.delete(child);
      const run: Run = {
        label,
        code,
        stdout: Buffer.concat(stdout).toString("utf8"),
        stderr: Buffer.concat(stderr).toString("utf8"),
      };
      try {
        refuseSecrets(run, secrets);
        resolve(run);
      } catch (error) {
        reject(error);
      }
    });
  });
}

export type { Folders };
export { endCommands, launchCommand, launchShell, start, WINDOWS };
