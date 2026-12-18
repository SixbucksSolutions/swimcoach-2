// `swimcoach report` and `swimcoach stop` (cli.md 2 to 6): what each sends, and what it prints and exits with.
import { posix, win32 } from "node:path";
import { type ConfigProblem, readConfig } from "../shared/config.ts";
import { REPORT_PATH, STOP_PATH, type Problem, type Report, type StopRequest } from "../shared/contract.ts";
import { checkReport, checkStop } from "../shared/report-rules.ts";
import type { CommandIo } from "./api.ts";
import { FIELD_FLAGS, parse, type ReportOptions, type StopOptions } from "./program.ts";
import { send } from "./send.ts";
import { type Naming, problemLine } from "./words.ts";

const EXIT = { ok: 0, failed: 1, usage: 2, config: 6 } as const;

/** Hours from a flag: digits, or digits, a point and digits (cli.md 2). Anything else stays text, which is refused. */
const HOURS = /^\d+(?:\.\d+)?$/u;
/** A lane count from a flag: digits only. */
const COUNT = /^\d+$/u;

/**
 * Runs one command line. `io.argv` holds the arguments after the command's own name. Resolves with the exit code of
 * cli.md 4, and never rejects: anything unexpected is exit 1.
 */
export async function run(io: CommandIo): Promise<number> {
  try {
    const parsed = await parse(io.argv, io.stdout, io.stderr);
    if (parsed.kind === "exit") {
      return parsed.code;
    }
    if (parsed.kind === "report") {
      return await report(io, parsed.options);
    }
    return await stop(io, parsed.options);
  } catch (error) {
    io.stderr(`The command failed unexpectedly: ${error instanceof Error ? error.message : String(error)}\n`);
    return EXIT.failed;
  }
}

async function report(io: CommandIo, options: ReportOptions): Promise<number> {
  let body: unknown;
  let naming: Naming;
  if (options.file === undefined) {
    const missing = FIELD_FLAGS.filter(([, key]) => options[key] === undefined).map(([flag]) => flag);
    if (missing.length > 0) {
      io.stderr(
        `Missing required flags: ${missing.join(", ")}.\n` +
          "Every status update is complete and no flag has a default; run swimcoach help report for the list.\n",
      );
      return EXIT.usage;
    }
    body = fromFlags(options);
    naming = "flags";
  } else {
    const read = await readReport(io, options.file);
    if (!read.ok) {
      io.stderr(`${read.message}\n`);
      return EXIT.usage;
    }
    body = read.value;
    naming = "pointer";
  }
  const checked = checkReport(body);
  if (!checked.ok) {
    return refuse(io, checked.problems, naming);
  }
  return deliver(io, options, REPORT_PATH, checked.value, naming, (answer) => reported(checked.value, answer));
}

async function stop(io: CommandIo, options: StopOptions): Promise<number> {
  const checked = checkStop({ project: options.project, milestone: options.milestone });
  if (!checked.ok) {
    return refuse(io, checked.problems, "flags");
  }
  return deliver(io, options, STOP_PATH, checked.value, "flags", stopped);
}

/** The body the field flags give, in the report's shape. A value that is no number stays text, for checkReport. */
function fromFlags(options: ReportOptions): Record<string, unknown> {
  const value = (key: (typeof FIELD_FLAGS)[number][1]): string => options[key] ?? "";
  const hours = (text: string): unknown => (HOURS.test(text) ? Number(text) : text);
  const count = (text: string): unknown => (COUNT.test(text) ? Number(text) : text);
  return {
    agent: value("agent"),
    project: value("project"),
    milestone: value("milestone"),
    active_hours: hours(value("activeHours")),
    cap_hours: hours(value("capHours")),
    lanes: {
      ready_for_work: count(value("readyForWork")),
      in_progress: count(value("inProgress")),
      needs_terry: count(value("needsTerry")),
      ready_for_review: count(value("readyForReview")),
      completed: count(value("completed")),
    },
    ...(options.needsMe === undefined ? {} : { needs_me: options.needsMe }),
  };
}

type Read = { readonly ok: true; readonly value: unknown } | { readonly ok: false; readonly message: string };

/** The report of --file: UTF-8 JSON from a path, or from standard input for `-` (cli.md 2). */
async function readReport(io: CommandIo, file: string): Promise<Read> {
  const name = file === "-" ? "standard input" : file;
  let bytes: Uint8Array;
  try {
    bytes = file === "-" ? await io.readStdin() : await io.readFile(file);
  } catch {
    return { ok: false, message: `The report from ${name} cannot be read.` };
  }
  let text: string;
  try {
    // The decoder drops one byte order mark, and one more is dropped here, as 1.0 does.
    text = new TextDecoder("utf-8", { fatal: true }).decode(bytes).replace(/^\uFEFF/u, "");
  } catch {
    return { ok: false, message: `The report from ${name} is not valid UTF-8.` };
  }
  try {
    return { ok: true, value: JSON.parse(text) as unknown };
  } catch {
    return { ok: false, message: `The report from ${name} is not valid JSON.` };
  }
}

function refuse(io: CommandIo, problems: readonly Problem[], naming: Naming): number {
  const text = ["The request is invalid, so nothing was sent.", ...problems.map((p) => problemLine(p, naming))];
  io.stderr(text.map((line) => `${line}\n`).join(""));
  return EXIT.usage;
}

/** The success line of a stored report (cli.md 4), or undefined when the answer is not reportResponse's shape. */
function reported(sent: Report, answer: unknown): string | undefined {
  if (!isRecord(answer) || answer.ok !== true || typeof answer.added !== "boolean") {
    return undefined;
  }
  const names = echoed(answer);
  if (names === undefined) {
    return undefined;
  }
  const { lanes } = sent;
  const finished = lanes.ready_for_review + lanes.completed;
  const total = lanes.ready_for_work + lanes.in_progress + lanes.needs_terry + finished;
  const added = answer.added ? " New on the board." : "";
  return (
    `Reported ${names}: ${String(finished)} of ${String(total)} finished, ` +
    `${String(sent.active_hours)} of ${String(sent.cap_hours)} h used.${added}`
  );
}

/** The success line of a stop, or undefined when the answer is not stopResponse's shape. */
function stopped(answer: unknown): string | undefined {
  if (!isRecord(answer) || answer.ok !== true) {
    return undefined;
  }
  const names = echoed(answer);
  return names === undefined ? undefined : `Stopped tracking ${names}.`;
}

/** The project and milestone the server echoed, in its stored spelling. */
function echoed(answer: Record<string, unknown>): string | undefined {
  const { project, milestone } = answer;
  return typeof project === "string" && typeof milestone === "string" ? `${project} ${milestone}` : undefined;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** The default config file's path (cli.md 5). */
function defaultConfig(io: CommandIo): string {
  if (io.platform === "win32") {
    return win32.join(io.home.USERPROFILE ?? "", ".secrets", "swimcoach", "cli.json");
  }
  return posix.join(io.home.HOME ?? "", ".secrets", "swimcoach", "cli.json");
}

/** The words for a config file that cannot be used (cli.md 4, exit 6). */
function configWords(path: string, problem: ConfigProblem): string {
  switch (problem.kind) {
    case "unreadable":
    case "not_utf8":
      return `The config file ${path} is missing or cannot be read as UTF-8.`;
    case "not_json":
      return `The config file ${path} is not valid JSON.`;
    case "not_object":
      return `The config file ${path} must hold one JSON object.`;
    case "missing_keys":
      return `The config file ${path} lacks a non-empty string for: ${problem.keys.join(", ")}.`;
    case "bad_url":
      return `The key "url" in ${path} is not an http or https address.`;
  }
}

/** --dry-run prints the body; otherwise the config file is read and the body is sent. */
async function deliver(
  io: CommandIo,
  options: ReportOptions | StopOptions,
  path: string,
  body: Report | StopRequest,
  naming: Naming,
  success: (answer: unknown) => string | undefined,
): Promise<number> {
  if (options.dryRun === true) {
    io.stdout(`${JSON.stringify(body, null, 2)}\n`);
    return EXIT.ok;
  }
  const file = options.config ?? defaultConfig(io);
  let bytes: Uint8Array | null;
  try {
    bytes = await io.readFile(file);
  } catch {
    bytes = null;
  }
  const config = readConfig(bytes);
  if (!config.ok) {
    io.stderr(`${configWords(file, config.problem)}\n`);
    return EXIT.config;
  }
  return send(io, config.config, path, body, {
    json: options.json === true,
    naming,
    success,
  });
}
