// What a case of the command suite sees. A case never starts the command or opens a port itself: it
// asks for them here, so the safety rules (command.ts, run.ts) hold for every case.
import type { AcceptanceHarness } from "../api/harness.ts";
import type { Answer, Stub } from "./stub.ts";

/** One finished run of the command. The secret has already been looked for in both streams. */
interface Run {
  readonly label: string;
  readonly code: number | null;
  readonly stdout: string;
  readonly stderr: string;
}

interface RunOptions {
  readonly stdin?: string | Uint8Array;
}

/** A stand-in service, and the config file that points the command at it. */
interface StubService extends Stub {
  readonly config: string;
}

type Shell = "sh" | "cmd" | "powershell";

interface CaseContext {
  /** Runs the command under test with exactly these arguments. */
  readonly run: (args: readonly string[], options?: RunOptions) => Promise<Run>;
  /** Types a line into a shell. Each `swimcoach` that starts a command becomes the command under test. */
  readonly type: (shell: Shell, line: string) => Promise<Run>;
  /** Starts a stand-in service. It accepts everything unless an answer is given. */
  readonly stub: (answer?: Answer) => Promise<StubService>;
  /** Writes a file in the case's own folder and returns its path. An object is written as JSON. */
  readonly write: (name: string, content: string | Uint8Array | object) => Promise<string>;
  /** A config file's keys for this address, with the suite's made-up token. */
  readonly keys: (url: string) => Record<string, string>;
  /** Writes the config file the command uses when it gets no --config (contract/cli.md 5). */
  readonly writeDefaultConfig: (keys: object) => Promise<void>;
  /** The case's own folder: the command's current folder. */
  readonly folder: string;
  /** The made-up secret in every config file the suite writes. */
  readonly secret: string;
  /** The real service: its config file, and the API suite's harness to read the board with. */
  readonly service: {
    readonly config: string;
    readonly url: string;
    readonly api: AcceptanceHarness;
  };
}

interface CliCase {
  readonly id: string;
  readonly title: string;
  readonly cites: string;
  /** Why the case runs only against a service on this machine; left out when it runs anywhere. */
  readonly localOnly?: string;
  readonly run: (cli: CaseContext) => Promise<void>;
}

export type { CaseContext, CliCase, Run, RunOptions, Shell, StubService };
