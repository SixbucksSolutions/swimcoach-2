// shared/lanes.ts — face of `rules` (docs/design.md 2.2). Which lanes count as finished, and a milestone's totals,
// worked out from LANE_KEYS alone (api.md 4.4 step 5, 6.2). The store, the metrics, the command and the carry-over all
// use these.
import type { LaneKey, Lanes } from "./contract.ts";
import { LANE_KEYS } from "./contract.ts";

/** The lanes whose cards are finished: Ready For Review and Completed. */
export const FINISHED_LANES: readonly LaneKey[] = ["ready_for_review", "completed"];

/** The cards in the finished lanes. */
export function finishedOf(lanes: Lanes): number {
  return FINISHED_LANES.reduce((sum, key) => sum + lanes[key], 0);
}

/** The cards in every lane. */
export function totalOf(lanes: Lanes): number {
  return LANE_KEYS.reduce((sum, key) => sum + lanes[key], 0);
}

/** A Lanes with its keys in LANE_KEYS's order, each count from `count`. */
export function lanesFrom(count: (key: LaneKey) => number): Lanes {
  return Object.fromEntries(LANE_KEYS.map((key) => [key, count(key)])) as Record<LaneKey, number>;
}
