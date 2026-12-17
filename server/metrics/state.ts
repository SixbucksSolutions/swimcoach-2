// api.md 6: the verdicts of one milestone, and the whole state body at a time. Pure: `now` is always an argument.
import { asciiLower, LANE_KEYS, needsMeSentence } from "../../shared/contract.ts";
import type {
  Color,
  Feed,
  Lanes,
  Metrics,
  Milestone,
  Mode,
  Reason,
  SparkPoint,
  StateBody,
  Thresholds,
} from "../../shared/contract.ts";
import type { MilestoneRecord, SampleRecord, TrackedMilestone } from "../records.ts";
import { activeSeconds, metricsOf } from "./math.ts";

/** What api.md 6.6's table reads. */
export interface VerdictInputs {
  readonly done: boolean;
  readonly needs_me: string | null;
  readonly stale: boolean;
  readonly stalled: boolean;
  readonly mode: Mode;
  readonly active_hours: number;
  readonly cap_hours: number;
  readonly metrics: Pick<Metrics, "call" | "too_early">;
}

/** api.md 6.6: color and reason, first match wins. */
export function verdict(inputs: VerdictInputs): { readonly color: Color; readonly reason: Reason } {
  const ratio = inputs.mode === "ratio";
  if (inputs.done) {
    return { color: "done", reason: "done" };
  }
  if (inputs.needs_me !== null) {
    return { color: "red", reason: "needs_terry" };
  }
  if (inputs.stale) {
    return { color: "gray", reason: "silent" };
  }
  if (!ratio) {
    return inputs.active_hours > inputs.cap_hours
      ? { color: "yellow", reason: "over_budget" }
      : { color: "green", reason: "under_budget" };
  }
  if (inputs.metrics.call === "running_late") {
    return { color: "yellow", reason: "running_late" };
  }
  if (inputs.stalled) {
    return { color: "yellow", reason: "stalled" };
  }
  if (inputs.metrics.call === "toss_up") {
    return { color: "yellow", reason: "toss_up" };
  }
  if (inputs.metrics.too_early) {
    return { color: "gray", reason: "too_early" };
  }
  return { color: "green", reason: "on_time" };
}

/** RTR to 4 decimals for spark. Ties MAY break either way (api.md 6.9). */
function round4(value: number): number {
  return Math.round(value * 10_000) / 10_000;
}

/** A stored sample's RTR, read as api.md 6.3 says: against the cap now in force, without the cards waiting on Terry. */
function sampleRtr(sample: SampleRecord, cap: number): number {
  return sample.finished / (sample.total - sample.needs_terry) / (sample.active_hours / cap);
}

/** api.md 6.9: every step-th of the first n - 1 samples, from the first, then the newest. */
export function sparkOf(samples: readonly SampleRecord[], cap: number): SparkPoint[] {
  const count = samples.length;
  if (count === 0) {
    return [];
  }
  const step = Math.max(1, Math.floor(count / 80));
  const picked: SampleRecord[] = [];
  for (let index = 0; index < count - 1; index += step) {
    picked.push(samples[index] as SampleRecord);
  }
  picked.push(samples[count - 1] as SampleRecord);
  return picked.map((sample): SparkPoint => [Math.round(sample.at), round4(sampleRtr(sample, cap))]);
}

/** Compares two strings by code point, which is not JavaScript's comparison once a character is beyond U+FFFF. */
export function compareCodePoints(a: string, b: string): number {
  let i = 0;
  let j = 0;
  while (i < a.length && j < b.length) {
    const x = a.codePointAt(i) as number;
    const y = b.codePointAt(j) as number;
    if (x !== y) {
      return x < y ? -1 : 1;
    }
    i += x > 0xffff ? 2 : 1;
    j += y > 0xffff ? 2 : 1;
  }
  const restA = a.length - i;
  const restB = b.length - j;
  return restA === restB ? 0 : restA < restB ? -1 : 1;
}

/** api.md 6.9: by project, then milestone, each ASCII-lowered, then by code point for exact ties. */
export function compareMilestones(a: MilestoneRecord, b: MilestoneRecord): number {
  return (
    compareCodePoints(asciiLower(a.project), asciiLower(b.project)) ||
    compareCodePoints(asciiLower(a.milestone), asciiLower(b.milestone)) ||
    compareCodePoints(a.project, b.project) ||
    compareCodePoints(a.milestone, b.milestone)
  );
}

function lanesInOrder(lanes: Lanes): Lanes {
  const [ready_for_work, in_progress, needs_terry, ready_for_review, completed] = LANE_KEYS.map((key) => lanes[key]);
  return {
    ready_for_work: ready_for_work as number,
    in_progress: in_progress as number,
    needs_terry: needs_terry as number,
    ready_for_review: ready_for_review as number,
    completed: completed as number,
  };
}

/** One milestone of the state body at `now` (api.md 6.2 to 6.6, 6.9). */
export function milestoneOf(tracked: TrackedMilestone, now: number, thresholds: Thresholds): Milestone {
  const record = tracked.record;
  const lanes = lanesInOrder(record.lanes);
  const finished = lanes.ready_for_review + lanes.completed;
  const total = LANE_KEYS.reduce((sum, key) => sum + lanes[key], 0);
  const done = total > 0 && finished === total;
  const needs_me = record.needs_me ?? needsMeSentence(lanes.needs_terry);
  const active_minutes_since_move = (activeSeconds(record.active_hours) - activeSeconds(record.move_hours)) / 60;
  const stale = !done && now - record.updated_at > thresholds.stale_minutes * 60;
  const stalled = !done && active_minutes_since_move > thresholds.stall_minutes;
  const mode: Mode = total >= thresholds.min_stories_for_rtr ? "ratio" : "count_and_time";
  const metrics = metricsOf(tracked, thresholds);
  const { color, reason } = verdict({
    done,
    needs_me,
    stale,
    stalled,
    mode,
    active_hours: record.active_hours,
    cap_hours: record.cap_hours,
    metrics,
  });
  return {
    project: record.project,
    milestone: record.milestone,
    agent: record.agent,
    active_hours: record.active_hours,
    cap_hours: record.cap_hours,
    lanes,
    needs_me,
    first_report_at: record.first_report_at,
    updated_at: record.updated_at,
    last_move_at: record.last_move_at,
    active_minutes_since_move,
    finished,
    total,
    stale,
    stalled,
    mode,
    color,
    reason,
    metrics,
    spark: sparkOf(tracked.samples, record.cap_hours),
  };
}

/** api.md 6.7, first match wins. */
export function feedOf(
  milestones: readonly Milestone[],
  lastReportAt: number | null,
  now: number,
  thresholds: Thresholds,
): Feed {
  if (milestones.length === 0 || lastReportAt === null) {
    return "no_data";
  }
  if (milestones.every((milestone) => milestone.color === "done")) {
    return "idle";
  }
  if (now - lastReportAt > thresholds.stale_minutes * 60) {
    return "stale";
  }
  return "live";
}

/** The whole state body at `now` (api.md 6). */
export function stateOf(board: readonly TrackedMilestone[], now: number, thresholds: Thresholds): StateBody {
  const ordered = [...board].sort((a, b) => compareMilestones(a.record, b.record));
  const milestones = ordered.map((tracked) => milestoneOf(tracked, now, thresholds));
  let last_report_at: number | null = null;
  for (const tracked of board) {
    if (last_report_at === null || tracked.record.updated_at > last_report_at) {
      last_report_at = tracked.record.updated_at;
    }
  }
  return {
    now,
    last_report_at,
    feed: feedOf(milestones, last_report_at, now, thresholds),
    thresholds: { ...thresholds },
    milestones,
  };
}
