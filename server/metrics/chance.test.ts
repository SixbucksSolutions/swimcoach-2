// The chance's edge cases. No golden fixture pins the order of n <= 0 and left <= 0, so the series below were sent to
// the running 1.0 (its tools/local-service with the test clock, localswim #0121) and its answers are copied here.
import assert from "node:assert/strict";
import { test } from "node:test";
import type { Lanes } from "../../shared/contract.ts";
import { computeMetrics, THRESHOLDS } from "./api.ts";
import { callOf, chanceOnTime, roundMinutesHalfEven, trendBin } from "./math.ts";
import { REPLAY_START, replay } from "./replay.test-support.ts";

function lanes(finished: number, open: number, needsTerry = 0): Lanes {
  return { ready_for_work: open, in_progress: 0, needs_terry: needsTerry, ready_for_review: finished, completed: 0 };
}

/** Reports 10 minutes apart on the wall clock, as the probe sent them. */
function series(cap: number, steps: readonly (readonly [number, Lanes])[]) {
  return replay(
    steps.map(([active_hours, reportLanes], index) => ({
      at: REPLAY_START + index * 600,
      active_hours,
      cap_hours: cap,
      lanes: reportLanes,
    })),
  );
}

function close(actual: number | null | undefined, expected: number, label: string): void {
  assert.ok(typeof actual === "number" && Math.abs(actual - expected) <= 1e-9, `${label}: ${String(actual)}`);
}

test("1.0: nothing to go past the cap is a chance of 1, so n <= 0 is decided before left <= 0", () => {
  const metrics = computeMetrics(
    series(1, [
      [0.2, lanes(0, 4)],
      [0.4, lanes(1, 3)],
      [0.6, lanes(1, 3)],
      [0.8, lanes(2, 2)],
      [1.0, lanes(3, 1)],
      [1.2, lanes(4, 0)],
    ]),
    THRESHOLDS,
  );
  // 1.0 answered: clock 1.2, trend {delta 0.8333…, minutes 60, pace 1, proj null, finish 1.2, recent_done 4,
  // to_go 0}, chance_on_time 1, call on_time.
  close(metrics.clock, 1.2, "clock");
  assert.equal(metrics.trend?.to_go, 0);
  close(metrics.trend?.delta, 0.8333333333333334, "delta");
  close(metrics.trend?.pace, 1, "pace");
  assert.equal(metrics.trend?.proj, null);
  close(metrics.trend?.finish, 1.2, "finish");
  assert.equal(metrics.trend?.minutes, 60);
  assert.equal(metrics.chance_on_time, 1);
  assert.equal(metrics.call, "on_time");
});

test("1.0: nothing to go at exactly the cap is a chance of 1", () => {
  const metrics = computeMetrics(
    series(1, [
      [0.2, lanes(0, 4)],
      [0.4, lanes(1, 3)],
      [0.6, lanes(1, 3)],
      [0.8, lanes(2, 2)],
      [1.0, lanes(4, 0)],
    ]),
    THRESHOLDS,
  );
  // 1.0 answered: clock 1, trend {delta 1, minutes 48, pace 1.25, proj null, finish 1, to_go 0}, chance 1, on_time.
  close(metrics.clock, 1, "clock");
  assert.equal(metrics.trend?.minutes, 48);
  close(metrics.trend?.pace, 1.25, "pace");
  assert.equal(metrics.trend?.proj, null);
  assert.equal(metrics.chance_on_time, 1);
  assert.equal(metrics.call, "on_time");
});

test("1.0: a card still to go past the cap is a chance of 0", () => {
  const metrics = computeMetrics(
    series(1, [
      [0.2, lanes(0, 4)],
      [0.4, lanes(1, 3)],
      [0.6, lanes(1, 3)],
      [0.8, lanes(2, 2)],
      [1.0, lanes(3, 1)],
      [1.2, lanes(3, 1)],
    ]),
    THRESHOLDS,
  );
  // 1.0 answered: trend {delta 0.625, pace 0.75, finish 1.5333…, recent_done 3, to_go 1}, chance 0, running_late.
  close(metrics.trend?.delta, 0.625, "delta");
  close(metrics.trend?.finish, 1.5333333333333332, "finish");
  assert.equal(metrics.chance_on_time, 0);
  assert.equal(metrics.call, "running_late");
});

test("1.0: the 15% gate reads the newest sample's clock, not a newer report's that stored none", () => {
  const steps: readonly (readonly [number, Lanes])[] = [
    [0.2, lanes(0, 4)],
    [0.5, lanes(1, 3)],
    [0.75, lanes(1, 3)],
    [1.0, lanes(2, 2)],
    [2.0, lanes(0, 0, 4)],
  ];
  // On a 10h cap the newest sample is at 10% and the newest report at 20%: 1.0 answered too early.
  const gated = computeMetrics(series(10, steps), THRESHOLDS);
  close(gated.clock, 0.2, "clock");
  assert.equal(gated.too_early, true);
  assert.equal(gated.chance_on_time, null);
  // On a 6h cap the newest sample is at 16.7%: 1.0 answered with a trend and a chance of 0.9777….
  const open = computeMetrics(series(6, steps), THRESHOLDS);
  assert.equal(open.too_early, false);
  assert.equal(open.trend?.minutes, 48);
  close(open.trend?.delta, 3, "delta");
  close(open.trend?.pace, 3.75, "pace");
  close(open.trend?.proj, 3.625, "proj");
  close(open.trend?.finish, 0.3, "finish");
  assert.equal(open.trend?.to_go, 2);
  close(open.chance_on_time, 0.9777065090744841, "chance");
});

test("the chance's cases in the contract's order", () => {
  assert.equal(chanceOnTime(0, 0.5, 0, -0.2), 1);
  assert.equal(chanceOnTime(3, 0.5, -1, 0), 1);
  assert.equal(chanceOnTime(3, 0.5, 1, 0), 0);
  assert.equal(chanceOnTime(3, 0.5, 1, -0.1), 0);
  assert.equal(chanceOnTime(3, 0, 1, 0.5), 0);
  assert.equal(chanceOnTime(3, -0.1, 1, 0.5), 0);
});

test("the chance's limits: p that is 0 in floating point gives 1, and 1 - p that is 0 gives 0", () => {
  assert.equal(5e-324 / (5e-324 + 1e10), 0);
  assert.equal(chanceOnTime(2, 5e-324, 3, 1e10), 1);
  assert.equal(1 - 1 / (1 + 1e-17), 0);
  assert.equal(chanceOnTime(2, 1, 3, 1e-17), 0);
});

test("the chance is the negative binomial's tail", () => {
  // r = 2.5 and p = 0.5: NB(0) = 0.5^2.5, NB(1) = 2.5 × 0.5^3.5, so the chance for 2 to go is 1 less both.
  const expected = 1 - 0.5 ** 2.5 - 2.5 * 0.5 ** 3.5;
  assert.ok(Math.abs(chanceOnTime(2, 0.3, 2, 0.3) - expected) <= 1e-15);
});

test("trend.minutes rounds an exact half minute to the even minute", () => {
  assert.equal(roundMinutesHalfEven(58.5 * 60), 58);
  assert.equal(roundMinutesHalfEven(59.5 * 60), 60);
  assert.equal(roundMinutesHalfEven(60.5 * 60), 60);
  assert.equal(roundMinutesHalfEven(61.5 * 60), 62);
  assert.equal(roundMinutesHalfEven(59 * 60 + 29), 59);
  assert.equal(roundMinutesHalfEven(59 * 60 + 31), 60);
});

test("the bins and the call include their edges (concept.md 4.2, 4.5)", () => {
  assert.equal(trendBin(0.2), "sharp_up");
  assert.equal(trendBin(0.19999999999999998), "up");
  assert.equal(trendBin(0.05), "up");
  assert.equal(trendBin(0.049999999999999996), "flat");
  assert.equal(trendBin(0), "flat");
  assert.equal(trendBin(-0.049999999999999996), "flat");
  assert.equal(trendBin(-0.05), "down");
  assert.equal(trendBin(-0.19999999999999998), "down");
  assert.equal(trendBin(-0.2), "sharp_down");
  assert.equal(callOf(0.7), "on_time");
  assert.equal(callOf(0.6999999999999998), "toss_up");
  assert.equal(callOf(0.30000000000000004), "toss_up");
  assert.equal(callOf(0.3), "running_late");
});
