// server/metrics/api.ts — face of `metrics`, the math and the verdicts (docs/design.md 2.3). The thresholds, and the
// whole state body at a time.
import type { Metrics, StateBody, Thresholds } from "../../shared/contract.ts";
import type { TrackedMilestone } from "../records.ts";
import { metricsOf } from "./math.ts";
import { stateOf } from "./state.ts";

export const THRESHOLDS: Thresholds = {
  stale_minutes: 25,
  stall_minutes: 45,
  trend_minutes: 60,
  min_history_minutes: 45,
  min_block_used: 0.15,
  min_stories_for_rtr: 3,
};

/**
 * api.md 6.3 for one milestone. The golden fixtures' tests read the metrics here; buildState reaches the same math
 * through state.ts.
 */
export function computeMetrics(tracked: TrackedMilestone, thresholds: Thresholds): Metrics {
  return metricsOf(tracked, thresholds);
}

/** The whole GET state body at `now` (api.md 6), milestones in the order of api.md 6.9. */
export function buildState(board: readonly TrackedMilestone[], now: number): StateBody {
  return stateOf(board, now, THRESHOLDS);
}
