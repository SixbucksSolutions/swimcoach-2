// biome-ignore-all lint/suspicious/noMisplacedAssertion: the cases' run() bodies assert, and the harness registers each run() as a node:test test.
// biome-ignore-all lint/complexity/noExcessiveLinesPerFunction: a timed case is a script of reports and checks in order; cutting it into helpers hides the order that is the test.
// Timed cases for "the metrics count active work only" (Terry, 2026-12-15; api.md 4.4, 6.2, 6.3). The
// golden fixtures prove the numbers; these prove what a pause, a waiting card, a raised cap and
// restarted hours MUST NOT do, step by step.
import assert from "node:assert/strict";
import type { Case, Harness } from "../types.ts";
import {
  baseTime,
  eachSeries,
  expectConsistent,
  lanesOf,
  type MilestoneState,
  mustFind,
  reportBody,
  stateOf,
  type Tracker,
  tracker,
} from "./helpers.ts";

const MINUTE = 60;
const HOUR = 3600;

interface Step {
  readonly hours: number;
  readonly lanes: ReturnType<typeof lanesOf>;
  readonly cap?: number;
}

/** A report every 10 minutes of work: 1 of 6 finished, then 2 from the fourth. Ends at 2 hours. */
const STEADY: readonly Step[] = [1, 1.17, 1.33, 1.5, 1.67, 1.83, 2].map((hours, index) => {
  const finished = 1 + Number(index >= 3);
  const lanes = lanesOf({
    ready_for_work: 5 - finished,
    in_progress: 1,
    ready_for_review: finished,
  });
  return { hours, lanes };
});

interface Run {
  readonly h: Harness;
  readonly t: Tracker;
  readonly project: string;
  readonly milestone: string;
}

/** Sends the steps 10 minutes apart from `from`, and returns the card right after the last one. */
async function send(run: Run, steps: readonly Step[], from: number): Promise<MilestoneState> {
  const { t, project, milestone } = run;
  await eachSeries(steps, async ({ hours, lanes, cap }, index) => {
    const body = reportBody(project, milestone, {
      active_hours: hours,
      cap_hours: cap ?? 4,
      lanes,
    });
    await t.ok(body, from + index * 10 * MINUTE, `${milestone} at ${hours} h`);
  });
  return cardAt(run, from + (steps.length - 1) * 10 * MINUTE);
}

async function cardAt({ h, project, milestone }: Run, at: number): Promise<MilestoneState> {
  const entry = mustFind(await stateOf(h, at), project, milestone, milestone);
  expectConsistent(entry, milestone);
  return entry;
}

/** Runs `body` with a fresh milestone, and stops whatever it stored. */
async function withRun(
  h: Harness,
  milestone: string,
  body: (run: Run, start: number) => Promise<void>,
): Promise<void> {
  const t = tracker(h);
  try {
    await body({ h, t, project: h.project(), milestone }, baseTime());
  } finally {
    await t.cleanup();
  }
}

export const activeCases: Case[] = [
  {
    id: "API-126",
    title: "A pause changes no metric and never stalls a card, with reports during it or without",
    tier: "timed",
    cites:
      "api.md 6.2, 6.3: time is active time; active_minutes_since_move stands still between reports",
    async run(h) {
      await withRun(h, "pause", async (run, start) => {
        const before = await send(run, STEADY, start);
        assert.equal(before.active_minutes_since_move, 30, "half an hour of work since the move");
        assert.equal(before.metrics.too_early, false, "an hour of work is history enough");
        // The same report, asked about later: only the silence grows.
        const polled = await cardAt(run, start + 6 * HOUR);
        assert.equal(polled.active_minutes_since_move, 30, "no report, so no active time is known");
        assert.equal(polled.stalled, false, "silence is not a stall");
        assert.equal(polled.stale, true, "silence runs on wall-clock time");
        // Five hours of heartbeats from a paused agent.
        const last = STEADY.at(-1) as Step;
        const beats = Array.from({ length: 31 }, () => last);
        const after = await send(run, beats, start + 7 * HOUR);
        assert.deepEqual(after.metrics, before.metrics, "the pause changed no metric");
        assert.deepEqual(
          [after.color, after.reason, after.active_minutes_since_move, after.stalled],
          [before.color, before.reason, 30, false],
          "nor the verdict",
        );
        assert.equal(after.spark.length, STEADY.length + beats.length, "every report is sampled");
      });
    },
  },
  {
    id: "API-127",
    title:
      "Cards waiting on Terry leave RTR, not the counts; all waiting is red with no RTR or sample",
    tier: "timed",
    cites: "api.md 4.4 step 5, 6.2, 6.3, 6.6: counted cards are total - needs_terry",
    async run(h) {
      await withRun(h, "waiting", async (run, start) => {
        // 4 of 6 finished and one waiting, at 2 of 4 hours: 4 of the 5 that count, over half the cap.
        const one = { ready_for_work: 1, needs_terry: 1, ready_for_review: 4 };
        const first = await send(run, [{ hours: 2, lanes: lanesOf(one) }], start);
        h.expectClose(first.metrics.rtr, 4 / 5 / (2 / 4), "rtr leaves the waiting card out");
        assert.deepEqual([first.finished, first.total], [4, 6], "the counts keep all five lanes");
        assert.equal(first.color, "red", "one card waits on Terry");
        // Only Terry's card is left: not done, and red.
        const left = lanesOf({ needs_terry: 1, ready_for_review: 5 });
        const only = await send(run, [{ hours: 2.2, lanes: left }], start + 10 * MINUTE);
        assert.deepEqual([only.color, only.reason], ["red", "needs_terry"], "not done");
        h.expectClose(only.metrics.work, 1, "all the counted work is finished");
        // Every card waits: there is nothing to rate, and no sample.
        const at = start + 20 * MINUTE;
        const all = { active_hours: 2.4, lanes: lanesOf({ needs_terry: 6 }) };
        const reply = await run.t.ok(reportBody(run.project, run.milestone, all), at, "all wait");
        assert.equal(reply.sample, "none", "no card is left to count, so there is no sample");
        const none = await cardAt(run, at);
        assert.deepEqual(
          [none.metrics.work, none.metrics.rtr, none.color, none.mode, none.spark.length],
          [null, null, "red", "ratio", 2],
          "every card waits on Terry",
        );
      });
    },
  },
  {
    id: "API-128",
    title: "A raised cap reads every sample against the new cap: the pace stays positive",
    tier: "timed",
    cites: "api.md 6.3, 6.9: the clock is read against the cap now in force",
    async run(h) {
      await withRun(h, "raised", async (run, start) => {
        // The cap doubles for the last two reports. Read against its own cap, each clock would fall.
        const steps = STEADY.map((step, index) => ({ ...step, cap: 4 + 4 * Number(index >= 5) }));
        const entry = await send(run, steps, start);
        const { trend } = entry.metrics;
        assert.ok(trend, "an hour of work is history enough");
        h.expectClose(trend.pace, 1 / 6 / (1 / 8), "one card in an hour of an eight-hour cap");
        h.expectClose(entry.spark[0]?.[1], Number((1 / 6 / (1 / 8)).toFixed(4)), "the first point");
        // A cap alone is not in a sample, so raising it within a minute stores nothing new.
        const last = STEADY.at(-1) as Step;
        const body = { active_hours: last.hours, cap_hours: 16, lanes: last.lanes };
        const at = start + 60 * MINUTE + 30;
        const reply = await run.t.ok(reportBody(run.project, run.milestone, body), at, "raised");
        assert.equal(reply.sample, "duplicate", "the hours and counts did not change");
        h.expectClose((await cardAt(run, at)).metrics.clock, 2 / 16, "the new cap holds at once");
      });
    },
  },
  {
    id: "API-129",
    title: "Hours that go down start the trend and the stall timer again and keep the spark",
    tier: "timed",
    cites: "api.md 4.4 step 4: the trend MUST NOT read a sample from before the hours went down",
    async run(h) {
      await withRun(h, "restarted", async (run, start) => {
        const before = await send(run, STEADY, start);
        assert.equal(before.metrics.too_early, false, "a trend to lose");
        const { lanes } = STEADY.at(-1) as Step;
        const again = start + 70 * MINUTE;
        const down = await send(run, [{ hours: 0.7, lanes }], again);
        assert.equal(down.metrics.too_early, true, "nothing before the restart is read");
        assert.equal(down.active_minutes_since_move, 0, "the stall timer starts again");
        h.expectClose(down.last_move_at, start + 30 * MINUTE, "but no card moved");
        assert.equal(down.spark.length, STEADY.length + 1, "the older samples stay in the spark");
        // 45 minutes of work later there is a trend again, over the new hours only.
        const on = [0.95, 1.2, 1.45].map((hours) => ({ hours, lanes }));
        const entry = await send(run, on, again + 10 * MINUTE);
        assert.equal(entry.metrics.trend?.minutes, 45, "the trend reaches back to the restart");
      });
    },
  },
];
