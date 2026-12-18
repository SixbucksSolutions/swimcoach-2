// The swap's carry-over (docs/design.md, section 2.9). RFC 2119 keywords; the capitals are load-bearing.
//
//   node tools/carry-over/run.ts --from <config> --to <config> [--dry-run] [--skip-existing]
//
// Reads the source's state and sends one report for each of its milestones to the target, as a client of api.md
// and through two config files of cli.md 5. Each file's token goes only to its own url. It never sends the test
// clock's header, so it reads and writes on each service's own clock. Exit 0 when every report it meant to send was
// accepted, 1 when a service refused or could not be reached, 2 when the command line or a config file is unusable.
import { parseArgs } from "node:util";
import { readConfig } from "../../shared/config.ts";
import type { CliConfig, ConfigProblem } from "../../shared/config.ts";
import { LANE_KEYS, REPORT_PATH, STATE_PATH, milestoneKey, needsMeSentence } from "../../shared/contract.ts";
import type { Agent, ErrorResponse, Lanes, Report, ReportResponse } from "../../shared/contract.ts";

/** Everything the carry-over touches outside itself, so that tests can stand in for each. */
export interface CarryIo {
  readonly argv: readonly string[];
  readonly stdout: (text: string) => void;
  readonly stderr: (text: string) => void;
  readonly readFile: (path: string) => Promise<Uint8Array>;
  readonly fetch: typeof fetch;
  /** The signal that ends one request after `ms` milliseconds: AbortSignal.timeout, but for tests. */
  readonly timeout: (ms: number) => AbortSignal;
}

export const EXIT_OK = 0;
export const EXIT_FAILED = 1;
export const EXIT_USAGE = 2;

/** As long as the command waits for one answer (cli.md 6). */
export const TIMEOUT_MS = 15_000;

const USAGE = "Usage: node tools/carry-over/run.ts --from <config> --to <config> [--dry-run] [--skip-existing]";

/** What a milestone of the state body holds that a report can carry (api.md 4.1, 6.2), and nothing else. */
export interface Carried {
  readonly agent: Agent;
  readonly project: string;
  readonly milestone: string;
  readonly active_hours: number;
  readonly cap_hours: number;
  readonly lanes: Lanes;
  readonly needs_me: string | null;
}

/** One service: its config file's path, for the words, and what that file holds. */
interface Service {
  readonly side: "--from" | "--to";
  readonly path: string;
  readonly config: CliConfig;
}

/** A failure already put in words, which ends the run. */
class Stop extends Error {
  readonly code: number;

  constructor(message: string, code: number) {
    super(message);
    this.code = code;
  }
}

/**
 * The report that makes the target show this milestone: every field a report carries, as the source holds it.
 * `needs_me` is left out when it is null, or when it equals the sentence the target makes again by itself from
 * `needs_terry` (api.md 6.4), so that the target holds what the agent sent.
 */
export function reportOf(carried: Carried): Report {
  const lanes = Object.fromEntries(LANE_KEYS.map((key) => [key, carried.lanes[key]])) as unknown as Lanes;
  const base = {
    agent: carried.agent,
    project: carried.project,
    milestone: carried.milestone,
    active_hours: carried.active_hours,
    cap_hours: carried.cap_hours,
    lanes,
  };
  if (carried.needs_me === null || carried.needs_me === needsMeSentence(carried.lanes.needs_terry)) {
    return base;
  }
  return { ...base, needs_me: carried.needs_me };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/**
 * The milestones of a state body, each cut down to what a report carries. Only the JavaScript types are checked
 * here, so that nothing is sent when the body is not a state body at all; the target applies the report's rules.
 */
export function readMilestones(
  body: unknown,
): { readonly ok: true; readonly milestones: readonly Carried[] } | { readonly ok: false; readonly why: string } {
  if (!isRecord(body) || !Array.isArray(body.milestones)) {
    return { ok: false, why: "Its body has no milestones array." };
  }
  const milestones: Carried[] = [];
  for (const [index, entry] of body.milestones.entries()) {
    const where = `Milestone ${String(index + 1)} of ${String(body.milestones.length)}`;
    if (!isRecord(entry)) {
      return { ok: false, why: `${where} is not an object.` };
    }
    const { agent, project, milestone, active_hours, cap_hours, lanes, needs_me } = entry;
    if (agent !== "codex" && agent !== "claude") {
      return { ok: false, why: `${where} has no agent of "codex" or "claude".` };
    }
    if (typeof project !== "string" || typeof milestone !== "string") {
      return { ok: false, why: `${where} has no project or milestone name.` };
    }
    if (typeof active_hours !== "number" || typeof cap_hours !== "number") {
      return { ok: false, why: `${where} has no active_hours or cap_hours number.` };
    }
    if (!isRecord(lanes) || !LANE_KEYS.every((key) => typeof lanes[key] === "number")) {
      return { ok: false, why: `${where} has no lanes with a number for each of the five keys.` };
    }
    if (needs_me !== null && typeof needs_me !== "string") {
      return { ok: false, why: `${where} has a needs_me that is neither a string nor null.` };
    }
    const counts = Object.fromEntries(LANE_KEYS.map((key) => [key, lanes[key]])) as unknown as Lanes;
    milestones.push({ agent, project, milestone, active_hours, cap_hours, lanes: counts, needs_me });
  }
  return { ok: true, milestones };
}

/** A config file's problem, in words (cli.md 5). */
export function configWords(problem: ConfigProblem): string {
  switch (problem.kind) {
    case "unreadable":
      return "It is missing or cannot be read.";
    case "not_utf8":
      return "It is not UTF-8.";
    case "not_json":
      return "It is not JSON.";
    case "not_object":
      return "It is not a JSON object.";
    case "bad_url":
      return 'Its "url" is not an http: or https: URL.';
    case "missing_keys":
      return `It has no non-empty string ${problem.keys.map((key) => `"${key}"`).join(", ")}.`;
  }
}

async function readService(io: CarryIo, side: Service["side"], path: string): Promise<Service> {
  let bytes: Uint8Array | null;
  try {
    bytes = await io.readFile(path);
  } catch {
    bytes = null;
  }
  const read = readConfig(bytes);
  if (!read.ok) {
    throw new Stop(`The ${side} config file ${path} cannot be used. ${configWords(read.problem)}`, EXIT_USAGE);
  }
  return { side, path, config: read.config };
}

/** The same service when the two urls name the same origin and path, so that the run never reads what it writes. */
function sameService(a: CliConfig, b: CliConfig): boolean {
  const left = new URL(a.url);
  const right = new URL(b.url);
  return left.origin === right.origin && left.pathname.replace(/\/+$/u, "") === right.pathname.replace(/\/+$/u, "");
}

/** One request to one service, with that service's own token and nothing else of the other's. */
async function call(
  io: CarryIo,
  service: Service,
  method: "GET" | "POST",
  path: string,
  body?: string,
): Promise<{ readonly status: number; readonly json: unknown }> {
  const headers: Record<string, string> = {
    "CF-Access-Client-Id": service.config.access_client_id,
    "CF-Access-Client-Secret": service.config.access_client_secret,
  };
  if (body !== undefined) {
    headers["Content-Type"] = "application/json";
  }
  const target = `${service.config.url}${path}`;
  // The body is read inside the same try as the request: the timeout MAY fire while it still arrives.
  let status: number;
  let text: string;
  try {
    const response = await io.fetch(target, {
      method,
      headers,
      redirect: "manual",
      signal: io.timeout(TIMEOUT_MS),
      ...(body === undefined ? {} : { body }),
    });
    status = response.status;
    text = await response.text();
  } catch (error) {
    const why = error instanceof Error ? error.message : String(error);
    throw new Stop(`${method} ${target} (${service.side}) did not complete: ${why}`, EXIT_FAILED);
  }
  if (status === 401 || status === 403 || (status >= 300 && status < 400)) {
    throw new Stop(
      `${method} ${target} (${service.side}) was refused as unauthenticated (HTTP ${String(status)}). ` +
        `Check the token in ${service.path}.`,
      EXIT_FAILED,
    );
  }
  let json: unknown = null;
  try {
    json = JSON.parse(text);
  } catch {
    json = null;
  }
  return { status, json };
}

function errorWords(json: unknown): string {
  if (!isRecord(json)) {
    return "Its body is not the contract's error shape.";
  }
  const error = json as Partial<ErrorResponse>;
  const words = [`${String(error.error)}: ${String(error.message)}`];
  for (const problem of Array.isArray(error.problems) ? error.problems : []) {
    words.push(`${problem.path === "" ? "(body)" : problem.path}: ${problem.message}`);
  }
  return words.join(" ");
}

async function readState(io: CarryIo, service: Service): Promise<readonly Carried[]> {
  const { status, json } = await call(io, service, "GET", STATE_PATH);
  const target = `${service.config.url}${STATE_PATH}`;
  if (status !== 200) {
    throw new Stop(`GET ${target} (${service.side}) answered HTTP ${String(status)}. ${errorWords(json)}`, EXIT_FAILED);
  }
  const read = readMilestones(json);
  if (!read.ok) {
    throw new Stop(`GET ${target} (${service.side}) did not answer a state body. ${read.why}`, EXIT_FAILED);
  }
  return read.milestones;
}

function title(carried: Pick<Carried, "project" | "milestone">): string {
  return JSON.stringify(`${carried.project} ${carried.milestone}`);
}

function plural(count: number, word: string): string {
  return `${String(count)} ${word}${count === 1 ? "" : "s"}`;
}

interface Options {
  readonly from: string;
  readonly to: string;
  readonly dryRun: boolean;
  readonly skipExisting: boolean;
}

function parse(argv: readonly string[]): Options {
  let values: { from?: string | undefined; to?: string | undefined; "dry-run"?: boolean; "skip-existing"?: boolean };
  try {
    ({ values } = parseArgs({
      args: [...argv],
      options: {
        from: { type: "string" },
        to: { type: "string" },
        "dry-run": { type: "boolean" },
        "skip-existing": { type: "boolean" },
      },
      strict: true,
      allowPositionals: false,
    }));
  } catch (error) {
    const why = error instanceof Error ? error.message : String(error);
    throw new Stop(`${why}\n${USAGE}`, EXIT_USAGE);
  }
  if (values.from === undefined || values.to === undefined) {
    throw new Stop(`Both --from and --to are required.\n${USAGE}`, EXIT_USAGE);
  }
  return {
    from: values.from,
    to: values.to,
    dryRun: values["dry-run"] === true,
    skipExisting: values["skip-existing"] === true,
  };
}

async function carry(io: CarryIo): Promise<number> {
  const options = parse(io.argv);
  const from = await readService(io, "--from", options.from);
  const to = await readService(io, "--to", options.to);
  if (sameService(from.config, to.config)) {
    throw new Stop(`The --from and --to config files name the same service, ${from.config.url}.`, EXIT_USAGE);
  }

  const source = await readState(io, from);
  const before = await readState(io, to);
  io.stdout(`From: ${from.config.url} (${from.path}), ${plural(source.length, "milestone")}.\n`);
  io.stdout(`To: ${to.config.url} (${to.path}), ${plural(before.length, "milestone")}.\n`);

  if (before.length > 0 && !options.skipExisting) {
    io.stderr(`Refused: the target already holds ${plural(before.length, "milestone")}, and nothing was sent.\n`);
    for (const held of before) {
      io.stderr(`Held by the target: ${title(held)}.\n`);
    }
    io.stderr("Pass --skip-existing to send only the milestones the target does not hold.\n");
    return EXIT_FAILED;
  }

  const held = new Set(before.map((entry) => milestoneKey(entry.project, entry.milestone)));
  const count = source.length;
  let sent = 0;
  let skipped = 0;
  let tried = 0;
  const stopped = (): string =>
    `Stopped after ${plural(sent, "report")} sent and ${String(skipped)} skipped; ` +
    `${String(count - tried)} not tried.\n`;
  for (const [index, carried] of source.entries()) {
    tried = index;
    const place = `${String(index + 1)} of ${String(count)}`;
    const key = milestoneKey(carried.project, carried.milestone);
    if (held.has(key)) {
      io.stdout(`Skipped ${place}: ${title(carried)}, which the target already holds.\n`);
      skipped += 1;
      tried = index + 1;
      continue;
    }
    const body = JSON.stringify(reportOf(carried));
    if (options.dryRun) {
      io.stdout(`Would send ${place}: ${body}\n`);
      continue;
    }
    // An agent MAY report to the target while this runs: its report is newer than the source's, so it is kept.
    let now: readonly Carried[];
    try {
      now = await readState(io, to);
    } catch (error) {
      if (error instanceof Stop) {
        io.stderr(`${error.message}\n${stopped()}`);
        return error.code;
      }
      throw error;
    }
    if (now.some((entry) => milestoneKey(entry.project, entry.milestone) === key)) {
      io.stdout(`Skipped ${place}: ${title(carried)}, which reached the target while this ran.\n`);
      skipped += 1;
      tried = index + 1;
      continue;
    }
    io.stdout(`Sending ${place}: ${body}\n`);
    tried = index + 1;
    let answered: { readonly status: number; readonly json: unknown };
    try {
      answered = await call(io, to, "POST", REPORT_PATH, body);
    } catch (error) {
      if (error instanceof Stop) {
        io.stderr(`${error.message}\nWhether the target stored report ${place} is not known.\n${stopped()}`);
        return error.code;
      }
      throw error;
    }
    const { status, json } = answered;
    if (status !== 200) {
      io.stderr(`Refused ${place}: HTTP ${String(status)}. ${errorWords(json)}\n${stopped()}`);
      return EXIT_FAILED;
    }
    const answer = json as Partial<ReportResponse>;
    io.stdout(
      `Sent ${place}: added ${String(answer.added)}, sample ${String(answer.sample)}, ` +
        `received_at ${String(answer.received_at)}.\n`,
    );
    sent += 1;
  }

  if (options.dryRun) {
    io.stdout(
      `Dry run: ${plural(count - skipped, "report")} would be sent, ${String(skipped)} skipped, nothing sent.\n`,
    );
  } else {
    io.stdout(`Done: ${plural(sent, "report")} sent to ${to.config.url}, ${String(skipped)} skipped.\n`);
  }
  return EXIT_OK;
}

/** Runs one command line and resolves with its exit code. Never rejects. */
export async function runCarry(io: CarryIo): Promise<number> {
  try {
    return await carry(io);
  } catch (error) {
    if (error instanceof Stop) {
      io.stderr(`${error.message}\n`);
      return error.code;
    }
    const why = error instanceof Error ? error.message : String(error);
    io.stderr(`The carry-over failed: ${why}\n`);
    return EXIT_FAILED;
  }
}
