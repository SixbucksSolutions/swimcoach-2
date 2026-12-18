// Reading a poll's answer (UX-244, UX-154, UX-236). Pure, so Node tests it as it is.
//
// A body is read whole or not at all: one milestone the page cannot read fails the whole poll, so that no project
// vanishes while the box says LIVE. Every field the page draws from is checked for its kind and, where it is one of
// a list, for its value. A field the page does not know is passed over.
import type { Metrics, Milestone, StateBody, Thresholds, Trend } from "../../shared/contract.ts";
import { LANE_KEYS } from "../../shared/contract.ts";

/** What the frame does with the answer to one poll. */
export type AnswerKind =
  /** A 200: read the body. */
  | "body"
  /** Access refused the poll: a redirect to its login, 401 or 403 (UX-154). */
  | "signin"
  /** The API date was retired (UX-236). */
  | "retired"
  /** Any other answer: a failed poll. */
  | "failed";

const HTTP_OK = 200;
const HTTP_UNAUTHORIZED = 401;
const HTTP_FORBIDDEN = 403;
const HTTP_NOT_FOUND = 404;
const HTTP_REDIRECT_FIRST = 300;
const HTTP_REDIRECT_LAST = 399;

/** The parts of a fetch Response that decide what it is. `type` is "opaqueredirect" for a redirect not followed. */
export interface AnswerHead {
  readonly status: number;
  readonly type: string;
  readonly redirected: boolean;
}

export function answerKind(head: AnswerHead): AnswerKind {
  if (head.type === "opaqueredirect" || head.redirected) {
    return "signin";
  }
  if (head.status >= HTTP_REDIRECT_FIRST && head.status <= HTTP_REDIRECT_LAST) {
    return "signin";
  }
  if (head.status === HTTP_UNAUTHORIZED || head.status === HTTP_FORBIDDEN) {
    return "signin";
  }
  if (head.status === HTTP_NOT_FOUND) {
    return "retired";
  }
  if (head.status === HTTP_OK) {
    return "body";
  }
  return "failed";
}

type Json = { readonly [key: string]: unknown };

const FEEDS = ["live", "stale", "idle", "no_data"];
const AGENTS = ["codex", "claude"];
const MODES = ["ratio", "count_and_time"];
const COLORS = ["done", "red", "gray", "yellow", "green"];
const REASONS = [
  "done",
  "needs_terry",
  "silent",
  "running_late",
  "over_budget",
  "stalled",
  "toss_up",
  "too_early",
  "on_time",
  "under_budget",
];
const BINS = ["sharp_up", "up", "flat", "down", "sharp_down"];
const CALLS = ["on_time", "toss_up", "running_late"];

/** How a field is read: a number, a number or null, or by a check of its own. */
type Kind<V> = [V] extends [number] ? "number" : [V] extends [number | null] ? "nullable" : "own";

/**
 * Every field of a wire type, with how it is read. The compiler holds it to the type in shared/contract.ts: a field
 * added there, or one whose type changes, does not compile until it is listed here as what it is.
 */
type Kinds<T> = { readonly [K in keyof T]-?: Kind<T[K]> };

/** The fields of `kinds` that are read as `kind`. */
function fieldsOf<T>(kinds: Kinds<T>, kind: "number" | "nullable"): readonly string[] {
  return Object.keys(kinds).filter((key) => kinds[key as keyof T] === kind);
}

const THRESHOLD_KINDS: Kinds<Thresholds> = {
  stale_minutes: "number",
  stall_minutes: "number",
  trend_minutes: "number",
  min_history_minutes: "number",
  min_block_used: "number",
  min_stories_for_rtr: "number",
};
const TREND_KINDS: Kinds<Trend> = {
  delta: "number",
  minutes: "number",
  pace: "nullable",
  proj: "nullable",
  finish: "nullable",
  recent_done: "number",
  to_go: "number",
};
const METRIC_KINDS: Kinds<Metrics> = {
  work: "nullable",
  clock: "number",
  rtr: "nullable",
  too_early: "own",
  trend: "own",
  trend_bin: "own",
  projection_hours: "nullable",
  chance_on_time: "nullable",
  call: "own",
};
const MILESTONE_KINDS: Kinds<Milestone> = {
  project: "own",
  milestone: "own",
  agent: "own",
  active_hours: "number",
  cap_hours: "number",
  lanes: "own",
  needs_me: "own",
  first_report_at: "number",
  updated_at: "number",
  last_move_at: "number",
  active_minutes_since_move: "number",
  finished: "number",
  total: "number",
  stale: "own",
  stalled: "own",
  mode: "own",
  color: "own",
  reason: "own",
  metrics: "own",
  spark: "own",
};

const THRESHOLDS = fieldsOf(THRESHOLD_KINDS, "number");
const TREND_NUMBERS = fieldsOf(TREND_KINDS, "number");
const TREND_NULLABLE = fieldsOf(TREND_KINDS, "nullable");
const METRIC_NUMBERS = fieldsOf(METRIC_KINDS, "number");
const METRIC_NULLABLE = fieldsOf(METRIC_KINDS, "nullable");
const MILESTONE_NUMBERS = fieldsOf(MILESTONE_KINDS, "number");

function isObject(value: unknown): value is Json {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

function isNullableNumber(value: unknown): boolean {
  return value === null || isNumber(value);
}

function isText(value: unknown): value is string {
  return typeof value === "string" && value.length > 0;
}

function oneOf(value: unknown, list: readonly string[]): boolean {
  return typeof value === "string" && list.includes(value);
}

function nullableOneOf(value: unknown, list: readonly string[]): boolean {
  return value === null || oneOf(value, list);
}

function readTrend(trend: unknown): boolean {
  if (trend === null) {
    return true;
  }
  if (!isObject(trend)) {
    return false;
  }
  return TREND_NUMBERS.every((key) => isNumber(trend[key])) && TREND_NULLABLE.every((key) => isNullableNumber(trend[key]));
}

function readMetrics(metrics: unknown): boolean {
  if (!isObject(metrics)) {
    return false;
  }
  return (
    METRIC_NUMBERS.every((key) => isNumber(metrics[key])) &&
    typeof metrics.too_early === "boolean" &&
    METRIC_NULLABLE.every((key) => isNullableNumber(metrics[key])) &&
    readTrend(metrics.trend) &&
    nullableOneOf(metrics.trend_bin, BINS) &&
    nullableOneOf(metrics.call, CALLS)
  );
}

function readLanes(lanes: unknown): boolean {
  return isObject(lanes) && LANE_KEYS.every((key) => isNumber(lanes[key]));
}

function readSpark(spark: unknown): boolean {
  return (
    Array.isArray(spark) &&
    spark.every((point: unknown) => Array.isArray(point) && point.length === 2 && point.every(isNumber))
  );
}

function readMilestone(milestone: unknown): boolean {
  if (!isObject(milestone)) {
    return false;
  }
  const needsMe = milestone.needs_me;
  if (!(needsMe === null || isText(needsMe))) {
    return false;
  }
  // An ask with no words cannot be drawn: GO TO KEYBOARD would have nothing to say.
  if (milestone.reason === "needs_terry" && needsMe === null) {
    return false;
  }
  return (
    isText(milestone.project) &&
    isText(milestone.milestone) &&
    oneOf(milestone.agent, AGENTS) &&
    MILESTONE_NUMBERS.every((key) => isNumber(milestone[key])) &&
    readLanes(milestone.lanes) &&
    typeof milestone.stale === "boolean" &&
    typeof milestone.stalled === "boolean" &&
    oneOf(milestone.mode, MODES) &&
    oneOf(milestone.color, COLORS) &&
    oneOf(milestone.reason, REASONS) &&
    readMetrics(milestone.metrics) &&
    readSpark(milestone.spark)
  );
}

/** The body as the page draws it, or null when any part of it cannot be read. */
export function readBody(value: unknown): StateBody | null {
  if (!isObject(value)) {
    return null;
  }
  const { thresholds, milestones } = value;
  const ok =
    isNumber(value.now) &&
    isNullableNumber(value.last_report_at) &&
    oneOf(value.feed, FEEDS) &&
    isObject(thresholds) &&
    THRESHOLDS.every((key) => isNumber(thresholds[key])) &&
    Array.isArray(milestones) &&
    milestones.every(readMilestone);
  if (!ok) {
    return null;
  }
  return value as unknown as StateBody;
}
