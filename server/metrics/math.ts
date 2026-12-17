// api.md 6.3: the metric math for one milestone. Pure: every input is an argument, and no value is rounded.
import type { Call, Metrics, Thresholds, Trend, TrendBin } from "../../shared/contract.ts";
import type { MilestoneRecord, SampleRecord, TrackedMilestone } from "../records.ts";

/** At least this many samples from the comparison sample to the newest, both included (concept.md 4.6). */
export const MIN_TREND_SAMPLES = 4;

/** Active hours in whole seconds: times 3600, rounded to the nearest integer (api.md 6.3). */
export function activeSeconds(hours: number): number {
  return Math.round(hours * 3600);
}

/** A whole number of seconds in minutes, rounded to the nearest minute, an exact half to the even one. */
export function roundMinutesHalfEven(seconds: number): number {
  const whole = Math.floor(seconds / 60);
  const rest = seconds - whole * 60;
  if (rest > 30) {
    return whole + 1;
  }
  if (rest < 30) {
    return whole;
  }
  return whole % 2 === 0 ? whole : whole + 1;
}

/** The cards a sample or a report counts: all five lanes but those waiting on Terry. */
function counted(total: number, needsTerry: number): number {
  return total - needsTerry;
}

/**
 * The samples the trend reads: those received at or after the hours last went down (api.md 4.4 step 4), oldest first.
 */
export function trendSamples(tracked: TrackedMilestone): readonly SampleRecord[] {
  const from = tracked.record.trend_from;
  return tracked.samples.filter((sample) => sample.at >= from);
}

/**
 * The comparison sample's index: of the samples at least min_history_minutes older than the newest, the one closest to
 * trend_minutes older, the first received on a tie. -1 when there is none.
 */
export function comparisonIndex(samples: readonly SampleRecord[], thresholds: Thresholds): number {
  const newest = samples.at(-1);
  if (newest === undefined) {
    return -1;
  }
  const s1 = activeSeconds(newest.active_hours);
  const history = thresholds.min_history_minutes * 60;
  const target = thresholds.trend_minutes * 60;
  let best = -1;
  let bestDistance = Number.POSITIVE_INFINITY;
  for (let index = 0; index < samples.length - 1; index += 1) {
    const sample = samples[index] as SampleRecord;
    const back = s1 - activeSeconds(sample.active_hours);
    if (back < history) {
      continue;
    }
    const distance = Math.abs(back - target);
    if (distance < bestDistance) {
      best = index;
      bestDistance = distance;
    }
  }
  return best;
}

/**
 * The chance every card still to go lands in the time left (api.md 6.3, concept.md 4.4). n <= 0 is decided first, so
 * a milestone with nothing to go is 1 even at or past its cap; 1.0 answers so (localswim #0121).
 */
export function chanceOnTime(recentDone: number, span: number, toGo: number, left: number): number {
  if (toGo <= 0) {
    return 1;
  }
  if (left <= 0 || span <= 0) {
    return 0;
  }
  const r = recentDone + 0.5;
  const p = span / (span + left);
  const q = 1 - p;
  if (p === 0) {
    return 1;
  }
  if (q === 0) {
    return 0;
  }
  // NB(0) = p^r, and NB(j) = NB(j - 1) × (r + j - 1) / j × (1 - p).
  let term = p ** r;
  let sum = term;
  for (let j = 1; j < toGo; j += 1) {
    term *= ((r + j - 1) / j) * q;
    sum += term;
  }
  return Math.min(1, Math.max(0, 1 - sum));
}

/** concept.md 4.2's five bins. */
export function trendBin(delta: number): TrendBin {
  if (delta >= 0.2) {
    return "sharp_up";
  }
  if (delta >= 0.05) {
    return "up";
  }
  if (delta <= -0.2) {
    return "sharp_down";
  }
  if (delta <= -0.05) {
    return "down";
  }
  return "flat";
}

/** concept.md 4.5. */
export function callOf(chance: number): Call {
  if (chance >= 0.7) {
    return "on_time";
  }
  if (chance <= 0.3) {
    return "running_late";
  }
  return "toss_up";
}

/** The trend, and the chance's span and time left, which read the same two samples. */
export interface LookBack {
  readonly trend: Trend;
  readonly span: number;
  readonly left: number;
}

/** The trend's formulas over the trend's samples, or null while a gate of concept.md 4.6 fails. */
export function lookBack(tracked: TrackedMilestone, thresholds: Thresholds): LookBack | null {
  const samples = trendSamples(tracked);
  const index = comparisonIndex(samples, thresholds);
  if (index < 0 || samples.length - index < MIN_TREND_SAMPLES) {
    return null;
  }
  const cap = tracked.record.cap_hours;
  const then = samples[index] as SampleRecord;
  const newest = samples.at(-1) as SampleRecord;
  const c1 = newest.active_hours / cap;
  // The block-used gate reads the newest sample's clock, not the newest report's when it stored none (localswim #0121).
  if (c1 < thresholds.min_block_used) {
    return null;
  }
  const c0 = then.active_hours / cap;
  const n1 = counted(newest.total, newest.needs_terry);
  const n0 = counted(then.total, then.needs_terry);
  const d1 = newest.finished;
  const d0 = then.finished;
  const w1 = d1 / n1;
  const w0 = d0 / n0;
  const pace = Math.max(0, (w1 - w0) / (c1 - c0));
  let finish: number | null = null;
  if (w1 >= 1) {
    finish = c1;
  } else if (pace > 0) {
    finish = c1 + (1 - w1) / pace;
  }
  const trend: Trend = {
    delta: w1 / c1 - w0 / c0,
    minutes: roundMinutesHalfEven(activeSeconds(newest.active_hours) - activeSeconds(then.active_hours)),
    pace,
    proj: c1 < 1 ? w1 + pace * (1 - c1) : null,
    finish,
    recent_done: Math.max(0, d1 - d0),
    to_go: n1 - d1,
  };
  return { trend, span: c1 - c0, left: 1 - c1 };
}

function lanesTotal(record: MilestoneRecord): number {
  const lanes = record.lanes;
  return lanes.ready_for_work + lanes.in_progress + lanes.needs_terry + lanes.ready_for_review + lanes.completed;
}

/** api.md 6.3 for one milestone. */
export function metricsOf(tracked: TrackedMilestone, thresholds: Thresholds): Metrics {
  const record = tracked.record;
  const finished = record.lanes.ready_for_review + record.lanes.completed;
  const countedNow = counted(lanesTotal(record), record.lanes.needs_terry);
  const work = countedNow > 0 ? finished / countedNow : null;
  const clock = record.active_hours / record.cap_hours;
  const rtr = work === null || clock === 0 ? null : work / clock;
  const found = lookBack(tracked, thresholds);
  if (found === null) {
    return {
      work,
      clock,
      rtr,
      too_early: true,
      trend: null,
      trend_bin: null,
      projection_hours: null,
      chance_on_time: null,
      call: null,
    };
  }
  const { trend, span, left } = found;
  const chance = chanceOnTime(trend.recent_done, span, trend.to_go, left);
  return {
    work,
    clock,
    rtr,
    too_early: false,
    trend,
    trend_bin: trendBin(trend.delta),
    projection_hours: trend.finish === null ? null : trend.finish * record.cap_hours,
    chance_on_time: chance,
    call: callOf(chance),
  };
}
