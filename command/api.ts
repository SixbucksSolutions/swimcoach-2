// command/api.ts — face of `command`, swimcoach (docs/design.md 2.7). Runs one command line against everything it
// touches outside itself, so that tests can stand in for each.

import { run } from "./run.ts";

/** Everything the command touches outside itself, so that tests can stand in for each. */
export interface CommandIo {
  readonly argv: readonly string[];
  readonly platform: NodeJS.Platform;
  /** HOME and USERPROFILE, read for the default config path and nothing else. */
  readonly home: { readonly HOME: string | undefined; readonly USERPROFILE: string | undefined };
  readonly stdout: (text: string) => void;
  readonly stderr: (text: string) => void;
  readonly readFile: (path: string) => Promise<Uint8Array>;
  readonly readStdin: () => Promise<Uint8Array>;
  readonly fetch: typeof fetch;
}

/** Runs one command line and resolves with its exit code (cli.md 4). Never rejects. */
export const runCommand: (io: CommandIo) => Promise<number> = run;
