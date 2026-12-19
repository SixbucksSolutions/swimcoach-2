// The swap's record of a board, and its read-back (docs/design.md, section 2.9). record.ts is its entry.
// RFC 2119 keywords; the capitals are load-bearing.
//
//   node tools/carry-over/record.ts save --config <file> --out <file>
//   node tools/carry-over/record.ts compare <before> <after>
//
// `save` reads one service's state, as a client of api.md through a config file of cli.md 5, and writes the body
// it answered to a new file, byte for byte. It never prints the service's address or token, and never sends the
// test clock's header. `compare` reads two saved state bodies and says, milestone by milestone, whether each field
// the carry-over keeps (tools/carry-over/README.md, "What changes at the swap") is the same in both, and whether
// the order is. Exit 0 when the save worked or the two boards match, 1 when a service failed or they do not match,
// 2 when the command line or a file cannot be used.
import { TIMEOUT_MS } from "../../shared/cli.ts";
import { readConfig } from "../../shared/config.ts";
import { STATE_PATH, milestoneKey } from "../../shared/contract.ts";
import { isRecord } from "../../shared/json.ts";
import { configWords, readMilestones } from "./carry.ts";

/** Everything the record touches outside itself, so that tests can stand in for each. */
export interface RecordIo {
  readonly argv: readonly string[];
  readonly stdout: (text: string) => void;
  readonly stderr: (text: string) => void;
  readonly readFile: (path: string) => Promise<Uint8Array>;
  /** Writes a file that MUST NOT exist yet, and rejects if it does. */
  readonly writeNewFile: (path: string, bytes: Uint8Array) => Promise<void>;
  readonly fetch: typeof fetch;
  /** The signal that ends one request after `ms` milliseconds: AbortSignal.timeout, but for tests. */
  readonly timeout: (ms: number) => AbortSignal;
}

export const EXIT_OK = 0;
export const EXIT_FAILED = 1;
export const EXIT_USAGE = 2;

const USAGE = [
  "Usage: node tools/carry-over/record.ts save --config <file> --out <file>",
  "       node tools/carry-over/record.ts compare <before> <after>",
].join("\n");

/**
 * The fields of a milestone that the carry-over keeps, each read by its path in the state body. Everything else of a
 * milestone starts again at the swap, so it is not compared.
 */
export const KEPT_FIELDS: readonly (readonly string[])[] = [
  ["agent"],
  ["project"],
  ["milestone"],
  ["active_hours"],
  ["cap_hours"],
  ["lanes", "ready_for_work"],
  ["lanes", "in_progress"],
  ["lanes", "needs_terry"],
  ["lanes", "ready_for_review"],
  ["lanes", "completed"],
  ["needs_me"],
  ["finished"],
  ["total"],
  ["mode"],
  ["metrics", "work"],
  ["metrics", "clock"],
  ["metrics", "rtr"],
];

/** A failure already put in words, which ends the run. */
class Stop extends Error {
  readonly code: number;

  constructor(message: string, code: number) {
    super(message);
    this.code = code;
  }
}

function plural(count: number, word: string): string {
  return `${String(count)} ${word}${count === 1 ? "" : "s"}`;
}

/** A Unix time in seconds, with its UTC form beside it, or "none". */
function when(value: unknown): string {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    return "none";
  }
  return `${String(value)} (${new Date(value * 1000).toISOString().replace(".000Z", "Z")})`;
}

async function save(io: RecordIo, args: readonly string[]): Promise<number> {
  let config: string | undefined;
  let out: string | undefined;
  for (let index = 0; index < args.length; index += 2) {
    const flag = args[index];
    const value = args[index + 1];
    if (value === undefined || (flag !== "--config" && flag !== "--out")) {
      throw new Stop(USAGE, EXIT_USAGE);
    }
    if (flag === "--config") {
      config = value;
    } else {
      out = value;
    }
  }
  if (config === undefined || out === undefined) {
    throw new Stop(`Both --config and --out are required.\n${USAGE}`, EXIT_USAGE);
  }

  let bytes: Uint8Array | null;
  try {
    bytes = await io.readFile(config);
  } catch {
    bytes = null;
  }
  const read = readConfig(bytes);
  if (!read.ok) {
    throw new Stop(`The config file ${config} cannot be used. ${configWords(read.problem)}`, EXIT_USAGE);
  }
  const { url, access_client_id, access_client_secret } = read.config;

  let status: number;
  let body: Uint8Array;
  try {
    const response = await io.fetch(`${url}${STATE_PATH}`, {
      method: "GET",
      headers: { "CF-Access-Client-Id": access_client_id, "CF-Access-Client-Secret": access_client_secret },
      redirect: "manual",
      signal: io.timeout(TIMEOUT_MS),
    });
    status = response.status;
    body = new Uint8Array(await response.arrayBuffer());
  } catch (error) {
    const why = error instanceof Error ? error.message : String(error);
    throw new Stop(`GET ${STATE_PATH} of the service in ${config} did not complete: ${why}`, EXIT_FAILED);
  }
  if (status !== 200) {
    throw new Stop(
      `GET ${STATE_PATH} of the service in ${config} answered HTTP ${String(status)}, and nothing was saved.`,
      EXIT_FAILED,
    );
  }
  let json: unknown;
  try {
    json = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(body));
  } catch {
    json = null;
  }
  const milestones = readMilestones(json);
  if (!milestones.ok || !isRecord(json)) {
    const why = milestones.ok ? "Its body is not a JSON object." : milestones.why;
    throw new Stop(`GET ${STATE_PATH} of the service in ${config} did not answer a state body. ${why}`, EXIT_FAILED);
  }
  try {
    await io.writeNewFile(out, body);
  } catch (error) {
    const why = error instanceof Error ? error.message : String(error);
    throw new Stop(`${out} could not be written, and nothing was saved: ${why}`, EXIT_USAGE);
  }
  io.stdout(
    `Saved ${out}: ${plural(milestones.milestones.length, "milestone")}, ` +
      `newest report ${when(json.last_report_at)}, now ${when(json.now)}.\n`,
  );
  return EXIT_OK;
}

/** One saved state body: its milestones, as they stand, and its newest report's time. */
interface Saved {
  readonly milestones: readonly Record<string, unknown>[];
  readonly lastReportAt: unknown;
}

async function readSaved(io: RecordIo, path: string): Promise<Saved> {
  let json: unknown;
  try {
    json = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(await io.readFile(path)));
  } catch {
    throw new Stop(`${path} cannot be read as a JSON file.`, EXIT_USAGE);
  }
  const read = readMilestones(json);
  if (!read.ok || !isRecord(json) || !Array.isArray(json.milestones)) {
    throw new Stop(`${path} is not a state body. ${read.ok ? "" : read.why}`.trimEnd(), EXIT_USAGE);
  }
  return { milestones: json.milestones as Record<string, unknown>[], lastReportAt: json.last_report_at };
}

function valueAt(entry: Record<string, unknown>, path: readonly string[]): unknown {
  let value: unknown = entry;
  for (const key of path) {
    value = isRecord(value) ? value[key] : undefined;
  }
  return value;
}

function keyOf(entry: Record<string, unknown>): string {
  return milestoneKey(String(entry.project), String(entry.milestone));
}

function titleOf(entry: Record<string, unknown>): string {
  return JSON.stringify(`${String(entry.project)} ${String(entry.milestone)}`);
}

function shown(value: unknown): string {
  return value === undefined ? "absent" : JSON.stringify(value);
}

async function compare(io: RecordIo, args: readonly string[]): Promise<number> {
  const [beforePath, afterPath, ...rest] = args;
  if (beforePath === undefined || afterPath === undefined || rest.length > 0) {
    throw new Stop(USAGE, EXIT_USAGE);
  }
  const before = await readSaved(io, beforePath);
  const after = await readSaved(io, afterPath);
  const afterByKey = new Map(after.milestones.map((entry) => [keyOf(entry), entry]));
  const beforeKeys = new Set(before.milestones.map(keyOf));

  let same = 0;
  let differ = 0;
  let missing = 0;
  for (const entry of before.milestones) {
    const other = afterByKey.get(keyOf(entry));
    if (other === undefined) {
      io.stdout(`Missing: ${titleOf(entry)} is in ${beforePath} and not in ${afterPath}.\n`);
      missing += 1;
      continue;
    }
    const changes: string[] = [];
    for (const path of KEPT_FIELDS) {
      const was = valueAt(entry, path);
      const now = valueAt(other, path);
      if (JSON.stringify(was) !== JSON.stringify(now)) {
        changes.push(`${path.join(".")} ${shown(was)} then ${shown(now)}`);
      }
    }
    if (changes.length > 0) {
      io.stdout(`Differs: ${titleOf(entry)}: ${changes.join("; ")}.\n`);
      differ += 1;
    } else {
      same += 1;
    }
  }
  const extra = after.milestones.filter((entry) => !beforeKeys.has(keyOf(entry)));
  for (const entry of extra) {
    io.stdout(`Extra: ${titleOf(entry)} is in ${afterPath} and not in ${beforePath}.\n`);
  }

  const common = new Set(before.milestones.map(keyOf).filter((key) => afterByKey.has(key)));
  const orderBefore = before.milestones.map(keyOf).filter((key) => common.has(key));
  const orderAfter = after.milestones.map(keyOf).filter((key) => common.has(key));
  const sameOrder = orderBefore.every((key, index) => orderAfter[index] === key);
  const sameNewest = JSON.stringify(before.lastReportAt) === JSON.stringify(after.lastReportAt);

  io.stdout(
    `Newest report: ${sameNewest ? `the same, ${when(before.lastReportAt)}` : `${when(before.lastReportAt)} then ${when(after.lastReportAt)}`}.\n`,
  );
  io.stdout(
    `Compared ${plural(before.milestones.length, "milestone")} with ${String(after.milestones.length)}: ` +
      `${String(same)} the same, ${String(differ)} differ, ${String(missing)} missing, ${String(extra.length)} extra; ` +
      `the order is ${sameOrder ? "the same" : "different"}.\n`,
  );
  const match = differ === 0 && missing === 0 && extra.length === 0 && sameOrder;
  io.stdout(match ? "Match: every kept field of every milestone, and the order.\n" : "No match.\n");
  return match ? EXIT_OK : EXIT_FAILED;
}

/** Runs one command line and resolves with its exit code. Never rejects. */
export async function runRecord(io: RecordIo): Promise<number> {
  try {
    const [command, ...args] = io.argv;
    if (command === "save") {
      return await save(io, args);
    }
    if (command === "compare") {
      return await compare(io, args);
    }
    throw new Stop(USAGE, EXIT_USAGE);
  } catch (error) {
    if (error instanceof Stop) {
      io.stderr(`${error.message}\n`);
      return error.code;
    }
    const why = error instanceof Error ? error.message : String(error);
    io.stderr(`The record failed: ${why}\n`);
    return EXIT_FAILED;
  }
}
