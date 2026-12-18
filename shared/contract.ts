// shared/contract.ts — shared file. The wire format of contract/schemas/ as types, and the rules on it that several
// parts apply: the milestone's key, the server's needs_me sentence and the test clock switch's value.
export const API_DATE = "2026-12-15";
export const REPORT_PATH = "/api/2026-12-15/report";
export const STOP_PATH = "/api/2026-12-15/stop";
export const STATE_PATH = "/api/2026-12-15/state";

/** The one value of the Worker's SWIMCOACH_TEST_CLOCK that turns the test clock on, compared exactly (api.md 9). */
export const TEST_CLOCK_ON = "on";

/** Each list of values the wire format allows, as a value, with its type derived from it (contract/schemas/). */
export const AGENTS = ["codex", "claude"] as const;
export type Agent = (typeof AGENTS)[number];
export const LANE_KEYS = ["ready_for_work", "in_progress", "needs_terry", "ready_for_review", "completed"] as const;
export type LaneKey = (typeof LANE_KEYS)[number];
export type Lanes = { readonly [K in LaneKey]: number };

export interface Report {
  readonly agent: Agent;
  readonly project: string;
  readonly milestone: string;
  readonly active_hours: number;
  readonly cap_hours: number;
  readonly lanes: Lanes;
  readonly needs_me?: string;
}

export interface StopRequest {
  readonly project: string;
  readonly milestone: string;
}

export type SampleResult = "stored" | "duplicate" | "none";

export interface ReportResponse {
  readonly ok: true;
  readonly project: string;
  readonly milestone: string;
  readonly received_at: number;
  readonly added: boolean;
  readonly sample: SampleResult;
}

export interface StopResponse {
  readonly ok: true;
  readonly project: string;
  readonly milestone: string;
}

export type ErrorCode =
  | "invalid_json"
  | "invalid_report"
  | "invalid_stop"
  | "unsupported_media_type"
  | "body_too_large"
  | "not_found"
  | "method_not_allowed"
  | "not_tracked"
  | "unauthenticated"
  | "test_clock_disabled"
  | "invalid_test_clock"
  | "clock_went_backward"
  | "internal";

/** One violation: a JSON Pointer ("" for the whole body) and one sentence that starts with a capital. */
export interface Problem {
  readonly path: string;
  readonly message: string;
}

export interface ErrorResponse {
  readonly ok: false;
  readonly error: ErrorCode;
  readonly message: string;
  readonly problems?: readonly Problem[];
}

export interface Thresholds {
  readonly stale_minutes: number;
  readonly stall_minutes: number;
  readonly trend_minutes: number;
  readonly min_history_minutes: number;
  readonly min_block_used: number;
  readonly min_stories_for_rtr: number;
}

export const FEEDS = ["live", "stale", "idle", "no_data"] as const;
export type Feed = (typeof FEEDS)[number];
export const MODES = ["ratio", "count_and_time"] as const;
export type Mode = (typeof MODES)[number];
export const COLORS = ["done", "red", "gray", "yellow", "green"] as const;
export type Color = (typeof COLORS)[number];
export const REASONS = [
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
] as const;
export type Reason = (typeof REASONS)[number];
/** In order, from the sharpest rise to the sharpest fall. */
export const TREND_BINS = ["sharp_up", "up", "flat", "down", "sharp_down"] as const;
export type TrendBin = (typeof TREND_BINS)[number];
export const CALLS = ["on_time", "toss_up", "running_late"] as const;
export type Call = (typeof CALLS)[number];

export interface Trend {
  readonly delta: number;
  readonly minutes: number;
  readonly pace: number | null;
  readonly proj: number | null;
  readonly finish: number | null;
  readonly recent_done: number;
  readonly to_go: number;
}

export interface Metrics {
  readonly work: number | null;
  readonly clock: number;
  readonly rtr: number | null;
  readonly too_early: boolean;
  readonly trend: Trend | null;
  readonly trend_bin: TrendBin | null;
  readonly projection_hours: number | null;
  readonly chance_on_time: number | null;
  readonly call: Call | null;
}

/** [sample time in whole epoch seconds, RTR rounded to 4 decimals]. */
export type SparkPoint = readonly [number, number];

export interface Milestone {
  readonly project: string;
  readonly milestone: string;
  readonly agent: Agent;
  readonly active_hours: number;
  readonly cap_hours: number;
  readonly lanes: Lanes;
  readonly needs_me: string | null;
  readonly first_report_at: number;
  readonly updated_at: number;
  readonly last_move_at: number;
  readonly active_minutes_since_move: number;
  readonly finished: number;
  readonly total: number;
  readonly stale: boolean;
  readonly stalled: boolean;
  readonly mode: Mode;
  readonly color: Color;
  readonly reason: Reason;
  readonly metrics: Metrics;
  readonly spark: readonly SparkPoint[];
}

export interface StateBody {
  readonly now: number;
  readonly last_report_at: number | null;
  readonly feed: Feed;
  readonly thresholds: Thresholds;
  readonly milestones: readonly Milestone[];
}

/** A to Z become a to z; every other code unit is kept (api.md 4.3, 6.9). */
export function asciiLower(text: string): string {
  return text.replace(/[A-Z]/gu, (letter) => String.fromCharCode(letter.charCodeAt(0) + 32));
}

/**
 * The key of a (project, milestone): both ASCII-lowered, joined by U+0000, which no name may hold (api.md 4.1, 4.3).
 */
export function milestoneKey(project: string, milestone: string): string {
  return asciiLower(project) + String.fromCharCode(0) + asciiLower(milestone);
}

/** The server's needs_me for a milestone whose newest report sent none: null unless needs_terry > 0 (api.md 6.4). */
export function needsMeSentence(needsTerry: number): string | null {
  if (needsTerry <= 0) {
    return null;
  }
  return needsTerry === 1 ? "1 ticket in Needs Terry" : `${String(needsTerry)} tickets in Needs Terry`;
}
