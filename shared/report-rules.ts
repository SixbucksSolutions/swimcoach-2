// shared/report-rules.ts — face. The report's and the stop's rules (api.md 4.1, 5).
import type { Agent, LaneKey, Lanes, Problem, Report, StopRequest } from "./contract.ts";
import { LANE_KEYS } from "./contract.ts";

export type Checked<T> =
  | { readonly ok: true; readonly value: T }
  | { readonly ok: false; readonly problems: readonly Problem[] };

/** Every rule of api.md 4.1 and report.schema.json, over a parsed JSON value. One Problem per violation found. */
export function checkReport(body: unknown): Checked<Report> {
  if (!isObject(body)) {
    return refused([NOT_AN_OBJECT]);
  }
  const problems: Problem[] = [];
  missingAndUnknown(body, REPORT_FIELDS, ["needs_me"], problems);
  if (has(body, "agent") && body.agent !== "codex" && body.agent !== "claude") {
    problems.push({ path: "/agent", message: 'The field "agent" must be "claude" or "codex".' });
  }
  checkName(body, "project", PROJECT_MAX, problems);
  checkName(body, "milestone", MILESTONE_MAX, problems);
  const most = String(HOURS_MAX);
  checkHours(body, "active_hours", (hours) => hours >= 0 && hours <= HOURS_MAX, `from 0 to ${most} hours`, problems);
  checkHours(body, "cap_hours", (hours) => hours > 0 && hours <= HOURS_MAX, `over 0 and at most ${most} hours`, problems);
  if (has(body, "lanes")) {
    checkLanes(body.lanes, problems);
  }
  checkName(body, "needs_me", NEEDS_ME_MAX, problems);
  if (problems.length > 0) {
    return refused(problems);
  }
  const lanes = body.lanes as Record<LaneKey, number>;
  const ordered: Record<string, number> = {};
  for (const key of LANE_KEYS) {
    ordered[key] = lanes[key];
  }
  const report: Report = {
    agent: body.agent as Agent,
    project: body.project as string,
    milestone: body.milestone as string,
    active_hours: body.active_hours as number,
    cap_hours: body.cap_hours as number,
    lanes: ordered as Lanes,
    ...(has(body, "needs_me") ? { needs_me: body.needs_me as string } : {}),
  };
  return { ok: true, value: report };
}

/** The stopRequest rules of report.schema.json, over a parsed JSON value. */
export function checkStop(body: unknown): Checked<StopRequest> {
  if (!isObject(body)) {
    return refused([NOT_AN_OBJECT]);
  }
  const problems: Problem[] = [];
  missingAndUnknown(body, STOP_FIELDS, [], problems);
  checkName(body, "project", PROJECT_MAX, problems);
  checkName(body, "milestone", MILESTONE_MAX, problems);
  if (problems.length > 0) {
    return refused(problems);
  }
  return { ok: true, value: { project: body.project as string, milestone: body.milestone as string } };
}

const REPORT_FIELDS = ["agent", "project", "milestone", "active_hours", "cap_hours", "lanes"] as const;
const STOP_FIELDS = ["project", "milestone"] as const;
/** The limits of api.md 4.1: the longest names in code points, the most hours, the most cards in a lane. */
export const LIMITS = { project: 64, milestone: 32, needs_me: 200, hours: 168, lane: 999 } as const;
const PROJECT_MAX = LIMITS.project;
const MILESTONE_MAX = LIMITS.milestone;
const NEEDS_ME_MAX = LIMITS.needs_me;
const HOURS_MAX = LIMITS.hours;
const LANE_MAX = LIMITS.lane;
const NOT_AN_OBJECT: Problem = { path: "", message: "The body must be a JSON object." };

/**
 * api.md 4.1's two sets of code points, as fixed lists. Whitespace MUST NOT start or end a name; a control character
 * or line break MUST NOT appear anywhere in one. Neither is a regex \s or \S class.
 */
const WHITESPACE: readonly (readonly [number, number])[] = [
  [0x09, 0x0d],
  [0x20, 0x20],
  [0x85, 0x85],
  [0xa0, 0xa0],
  [0x1680, 0x1680],
  [0x2000, 0x200a],
  [0x2028, 0x2029],
  [0x202f, 0x202f],
  [0x205f, 0x205f],
  [0x3000, 0x3000],
  [0xfeff, 0xfeff],
];
const CONTROLS: readonly (readonly [number, number])[] = [
  [0x00, 0x1f],
  [0x7f, 0x9f],
  [0x2028, 0x2029],
];

type JsonObject = Record<string, unknown>;

function isObject(value: unknown): value is JsonObject {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function has(body: JsonObject, key: string): boolean {
  return Object.hasOwn(body, key);
}

function refused<T>(problems: readonly Problem[]): Checked<T> {
  return { ok: false, problems };
}

/** One reference token of a JSON Pointer (RFC 6901). */
function token(key: string): string {
  return key.replaceAll("~", "~0").replaceAll("/", "~1");
}

function within(code: number, ranges: readonly (readonly [number, number])[]): boolean {
  return ranges.some(([low, high]) => code >= low && code <= high);
}

/** Every required field that is missing, in the schema's order, then every field the schema does not define. */
function missingAndUnknown(
  body: JsonObject,
  required: readonly string[],
  optional: readonly string[],
  problems: Problem[],
): void {
  for (const key of required) {
    if (!has(body, key)) {
      problems.push({ path: "", message: `Required field "${key}" is missing.` });
    }
  }
  for (const key of Object.keys(body)) {
    if (!required.includes(key) && !optional.includes(key)) {
      problems.push({ path: `/${token(key)}`, message: `Unknown field "${key}".` });
    }
  }
}

/** A name's rules (api.md 4.1): a string, not empty, at most `max` code points, no edge whitespace, no control. */
function checkName(body: JsonObject, field: string, max: number, problems: Problem[]): void {
  if (!has(body, field)) {
    return;
  }
  const value = body[field];
  const path = `/${field}`;
  if (typeof value !== "string") {
    problems.push({ path, message: `The field "${field}" must be a string.` });
    return;
  }
  const points = [...value];
  if (points.length === 0) {
    problems.push({ path, message: `The field "${field}" must not be empty.` });
    return;
  }
  if (points.length > max) {
    problems.push({
      path,
      message: `The field "${field}" is ${String(points.length)} characters; the limit is ${String(max)}.`,
    });
  }
  const first = points[0]?.codePointAt(0) ?? 0;
  const last = points[points.length - 1]?.codePointAt(0) ?? 0;
  if (within(first, WHITESPACE) || within(last, WHITESPACE)) {
    problems.push({
      path,
      message: `The field "${field}" must not start or end with whitespace; the server does not trim names.`,
    });
  }
  const control = points.find((point) => within(point.codePointAt(0) ?? 0, CONTROLS));
  if (control !== undefined) {
    const code = (control.codePointAt(0) ?? 0).toString(16).toUpperCase().padStart(4, "0");
    problems.push({ path, message: `The field "${field}" contains the control character or line break U+${code}.` });
  }
}

function checkHours(
  body: JsonObject,
  field: string,
  inRange: (hours: number) => boolean,
  range: string,
  problems: Problem[],
): void {
  if (!has(body, field)) {
    return;
  }
  const value = body[field];
  const path = `/${field}`;
  if (typeof value !== "number") {
    problems.push({ path, message: `The field "${field}" must be a number of hours.` });
  } else if (!inRange(value)) {
    problems.push({ path, message: `The field "${field}" is ${String(value)}; it must be ${range}.` });
  }
}

/**
 * Every lane of LANE_KEYS, no other, each a whole number from 0 to LANE_MAX: the missing ones, the unknown ones, then
 * the values.
 */
function checkLanes(lanes: unknown, problems: Problem[]): void {
  if (!isObject(lanes)) {
    problems.push({ path: "/lanes", message: 'The field "lanes" must be a JSON object.' });
    return;
  }
  const known: readonly string[] = LANE_KEYS;
  for (const key of LANE_KEYS) {
    if (!has(lanes, key)) {
      problems.push({
        path: "/lanes",
        message: `Required lane "${key}" is missing; every update carries all five lanes.`,
      });
    }
  }
  for (const key of Object.keys(lanes)) {
    if (!known.includes(key)) {
      problems.push({
        path: `/lanes/${token(key)}`,
        message: `Unknown lane "${key}"; Backlog and Blocked are never reported.`,
      });
    }
  }
  for (const key of LANE_KEYS) {
    if (!has(lanes, key)) {
      continue;
    }
    const count = lanes[key];
    if (typeof count !== "number" || !Number.isInteger(count) || count < 0 || count > LANE_MAX) {
      problems.push({
        path: `/lanes/${key}`,
        message: `The lane "${key}" must be a whole number from 0 to ${String(LANE_MAX)}.`,
      });
    }
  }
}
