// The one request (cli.md 6) and what its answer means (cli.md 4): exit 0, 3, 4, 5 or 7, and the words for each.
import type { CliConfig } from "../shared/config.ts";
import type { Problem } from "../shared/contract.ts";
import type { CommandIo } from "./api.ts";
import { capitalize, type Naming, problemLine } from "./words.ts";

export interface Delivery {
  /** --json: print the server's body instead of the one-line summary. */
  readonly json: boolean;
  readonly naming: Naming;
  /** The success line for a 200 answer, or undefined when the answer is not the route's response shape. */
  readonly success: (answer: unknown) => string | undefined;
}

const TIMEOUT_MS = 15_000;
const LOGIN = "Terry must check the service token in the config file and the Access policy.";
const NEXT_PUSH = "The next push will replace this one.";
const REDACTED = "[redacted]";

const EXIT = { ok: 0, notTracked: 3, refused: 4, auth: 5, unreachable: 7 } as const;

/** Sends one POST, with no retry and no redirect followed, and prints what came back. Never prints the secret. */
export async function send(
  io: CommandIo,
  config: CliConfig,
  path: string,
  body: unknown,
  delivery: Delivery,
): Promise<number> {
  const secret = config.access_client_secret;
  const hide = (text: string): string => (secret === "" ? text : text.replaceAll(secret, REDACTED));
  const out = (lines: readonly string[]) => {
    io.stdout(hide(lines.map((line) => `${line}\n`).join("")));
  };
  const err = (lines: readonly string[]) => {
    io.stderr(hide(lines.map((line) => `${line}\n`).join("")));
  };

  let status: number;
  let text: string | undefined;
  try {
    const response = await io.fetch(`${config.url}${path}`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "CF-Access-Client-Id": config.access_client_id,
        "CF-Access-Client-Secret": secret,
      },
      body: JSON.stringify(body),
      redirect: "manual",
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    status = response.status;
    if (status >= 300 && status <= 399) {
      // Nothing a redirect carries is printed.
      err([`Authentication failed: the server redirected (${String(status)}) to an interactive login.`, LOGIN]);
      return EXIT.auth;
    }
    text = await response.text();
  } catch (error) {
    err([failure(error), NEXT_PUSH]);
    return EXIT.unreachable;
  }

  const answer = parseJson(text);
  const told = (found: unknown): string[] => [...messageOf(found), ...problemsOf(found, delivery.naming)];

  if (status === 401 || status === 403) {
    err([`Authentication failed: the server answered ${String(status)}.`, ...told(answer), LOGIN]);
    return EXIT.auth;
  }
  if (status === 200) {
    const line = delivery.success(answer);
    if (line !== undefined) {
      out([delivery.json ? text : line]);
      return EXIT.ok;
    }
  }
  const error = errorCode(answer);
  if (error !== undefined && status >= 400 && status <= 499) {
    err([`The server refused the request (${String(status)} ${error}).`, ...told(answer)]);
    return status === 404 && error === "not_tracked" ? EXIT.notTracked : EXIT.refused;
  }
  if (error !== undefined && status >= 500 && status <= 599) {
    err([...told(answer), `The server answered ${String(status)} (${error}).`]);
    return EXIT.unreachable;
  }
  err([`The server answered ${String(status)} with a response that is not this contract's JSON.`]);
  return EXIT.unreachable;
}

/** Why no whole answer arrived. */
function failure(error: unknown): string {
  if (error instanceof Error && error.name === "TimeoutError") {
    return `The request timed out after ${String(TIMEOUT_MS / 1000)} seconds.`;
  }
  const cause = error instanceof Error ? (error.cause as { code?: unknown } | undefined) : undefined;
  const code = cause?.code;
  return typeof code === "string" ? `The connection failed (${code}).` : "The connection failed.";
}

function parseJson(text: string): unknown {
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return undefined;
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** The error code of the contract's error shape (api.md 8): an object with ok false and a string error. */
function errorCode(answer: unknown): string | undefined {
  if (isRecord(answer) && answer.ok === false && typeof answer.error === "string") {
    return answer.error;
  }
  return undefined;
}

/** The server's message, as one line that starts with a capital. */
function messageOf(answer: unknown): string[] {
  if (isRecord(answer) && typeof answer.message === "string") {
    return [capitalize(answer.message)];
  }
  return [];
}

/** One line for each of the server's problems that has a string path and a string message. */
function problemsOf(answer: unknown, naming: Naming): string[] {
  if (!isRecord(answer) || !Array.isArray(answer.problems)) {
    return [];
  }
  return answer.problems
    .filter(
      (entry): entry is Problem =>
        isRecord(entry) && typeof entry.path === "string" && typeof entry.message === "string",
    )
    .map((problem) => problemLine(problem, naming));
}
