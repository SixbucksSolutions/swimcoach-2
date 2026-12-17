// Reading a poll's answer (UX-244, UX-154, UX-236). Pure, so Node tests it as it is.
//
// A body is read whole or not at all: one milestone the page cannot read fails the whole poll, so that no project
// vanishes while the box says LIVE. Every field the page draws from is checked for its kind and, where it is one of
// a list, for its value. A field the page does not know is passed over.
import type { StateBody } from "../../shared/contract.ts";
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
const THRESHOLDS = [
  "stale_minutes",
  "stall_minutes",
  "trend_minutes",
  "min_history_minutes",
  "min_block_used",
  "min_stories_for_rtr",
];
const TREND_NUMBERS = ["delta", "minutes", "recent_done", "to_go"];
const TREND_NULLABLE = ["pace", "proj", "finish"];
const MILESTONE_NUMBERS = [
  "active_hours",
  "cap_hours",
  "first_report_at",
  "updated_at",
  "last_move_at",
  "active_minutes_since_move",
  "finished",
  "total",
];
const METRIC_NULLABLE = ["work", "rtr", "projection_hours", "chance_on_time"];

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
    isNumber(metrics.clock) &&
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
