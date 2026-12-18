// The state body: each state example's verdicts and order, spark's steps, the order by code point, and feed.
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import type { Lanes, Milestone, StateBody } from "../../shared/contract.ts";
import { needsMeSentence } from "../../shared/contract.ts";
import { verdict } from "../../shared/verdict.ts";
import type { TrackedMilestone } from "../records.ts";
import { buildState, THRESHOLDS } from "./api.ts";
import { callOf, trendBin } from "./math.ts";
import { REPLAY_START, replay } from "./replay.test-support.ts";
import { compareCodePoints, feedOf } from "./state.ts";

const EXAMPLES = join(import.meta.dirname, "../../contract/schemas/examples");

function lanes(finished: number, open: number, needsTerry = 0): Lanes {
  return { ready_for_work: open, in_progress: 0, needs_terry: needsTerry, ready_for_review: finished, completed: 0 };
}

const examples = readdirSync(EXAMPLES)
  .filter((name) => name.startsWith("state.") && name.endsWith(".json"))
  .sort()
  .map((name) => ({ name, body: JSON.parse(readFileSync(join(EXAMPLES, name), "utf8")) as StateBody }));

test("there are nine state examples", () => {
  assert.equal(examples.length, 9);
});

for (const { name, body } of examples) {
  test(`the verdicts, order and feed of ${name}`, () => {
    assert.deepEqual(body.thresholds, THRESHOLDS);
    for (const milestone of body.milestones) {
      const label = `${name}: ${milestone.project} ${milestone.milestone}`;
      const sum = Object.values(milestone.lanes).reduce((total, count) => total + count, 0);
      const finished = milestone.lanes.ready_for_review + milestone.lanes.completed;
      assert.equal(milestone.total, sum, label);
      assert.equal(milestone.finished, finished, label);
      const done = sum > 0 && finished === sum;
      if (milestone.needs_me === null) {
        assert.equal(needsMeSentence(milestone.lanes.needs_terry), null, label);
      }
      assert.equal(milestone.stale, !done && body.now - milestone.updated_at > THRESHOLDS.stale_minutes * 60, label);
      assert.equal(milestone.stalled, !done && milestone.active_minutes_since_move > THRESHOLDS.stall_minutes, label);
      assert.equal(milestone.mode, sum >= 3 ? "ratio" : "count_and_time", label);
      const metrics = milestone.metrics;
      assert.equal(metrics.too_early, metrics.trend === null, label);
      if (metrics.trend !== null && metrics.chance_on_time !== null) {
        assert.equal(metrics.trend_bin, trendBin(metrics.trend.delta), label);
        assert.equal(metrics.call, callOf(metrics.chance_on_time), label);
      }
      const found = verdict({ ...milestone, done });
      assert.deepEqual(found, { color: milestone.color, reason: milestone.reason }, label);
    }
    const updated = body.milestones.map((milestone) => milestone.updated_at);
    assert.equal(body.last_report_at, updated.length === 0 ? null : Math.max(...updated));
    assert.equal(feedOf(body.milestones, body.last_report_at, body.now, THRESHOLDS), body.feed);
    // buildState over records named and timed as the example's milestones puts them in the example's order.
    const board = body.milestones.map((milestone) => named(milestone));
    const built = buildState(board.reverse(), body.now);
    assert.deepEqual(
      built.milestones.map((milestone) => [milestone.project, milestone.milestone]),
      body.milestones.map((milestone) => [milestone.project, milestone.milestone]),
    );
  });
}

/** One report standing in for an example's milestone: its names, lanes, hours and newest time. */
function named(milestone: Milestone): TrackedMilestone {
  return replay(
    [
      {
        at: milestone.updated_at,
        active_hours: milestone.active_hours,
        cap_hours: milestone.cap_hours,
        lanes: milestone.lanes,
      },
    ],
    milestone.project,
    milestone.milestone,
  );
}

function one(project: string, milestone: string, at = REPLAY_START, reportLanes = lanes(1, 3)): TrackedMilestone {
  return replay([{ at, active_hours: 1, cap_hours: 4, lanes: reportLanes }], project, milestone);
}

test("milestones are ordered by ASCII-lowered project, then milestone, by code point", () => {
  const board = [one("b", "1"), one("FGA", "t2"), one("fga x", "1"), one("A", "1"), one("fga", "T1")];
  // U+FF5E sorts before U+1F600 by code point, though its UTF-16 code unit is the larger.
  board.push(one("\u{1F600}", "1"), one("～", "1"));
  assert.ok("\u{1F600}" < "～");
  const order = buildState(board, REPLAY_START).milestones.map(
    (milestone) => `${milestone.project}/${milestone.milestone}`,
  );
  assert.deepEqual(order, ["A/1", "b/1", "fga/T1", "FGA/t2", "fga x/1", "～/1", "\u{1F600}/1"]);
});

test("compareCodePoints", () => {
  assert.equal(compareCodePoints("", ""), 0);
  assert.equal(compareCodePoints("a", "ab"), -1);
  assert.equal(compareCodePoints("ab", "a"), 1);
  assert.equal(compareCodePoints("～", "\u{1F600}"), -1);
  assert.equal(compareCodePoints("x\u{1F600}y", "x\u{1F600}z"), -1);
  assert.equal(compareCodePoints("\u{1F600}", "\u{1F600}"), 0);
});

function samples(count: number): TrackedMilestone {
  const reports = Array.from({ length: count }, (_, index) => ({
    at: REPLAY_START + index * 600 + 0.4,
    active_hours: (index + 1) / 100,
    cap_hours: 4,
    lanes: lanes(index % 2, 3, 1),
  }));
  return replay(reports);
}

test("spark: every step-th of the first n - 1 samples, from the first, then the newest", () => {
  const cases: readonly (readonly [number, number])[] = [
    [1, 1],
    [2, 2],
    [159, 159],
    [160, 81],
    [200, 101],
    [240, 81],
    [12_800, 81],
  ];
  for (const [count, points] of cases) {
    const tracked = samples(count);
    const spark = buildState([tracked], REPLAY_START).milestones[0]?.spark ?? [];
    assert.equal(spark.length, points, `${String(count)} samples`);
    assert.equal(spark[0]?.[0], Math.round(tracked.samples[0]?.at ?? 0));
    assert.equal(spark.at(-1)?.[0], Math.round(tracked.samples.at(-1)?.at ?? 0));
  }
  // Each point: its time rounded to the second, and its RTR to 4 decimals, against the cap now in force and without
  // the card waiting on Terry. The second sample is 1 of 4 counted at 0.02h of a 4h cap: RTR 50.
  const spark = buildState([samples(3)], REPLAY_START).milestones[0]?.spark ?? [];
  assert.deepEqual(spark, [
    [REPLAY_START, 0],
    [REPLAY_START + 600, 50],
    [REPLAY_START + 1200, 0],
  ]);
});

test("spark keeps the samples from before the hours went down; the trend does not read them", () => {
  const tracked = replay([
    { at: REPLAY_START, active_hours: 2, cap_hours: 4, lanes: lanes(1, 3) },
    { at: REPLAY_START + 600, active_hours: 0.5, cap_hours: 4, lanes: lanes(1, 3) },
  ]);
  const milestone = buildState([tracked], REPLAY_START + 600).milestones[0];
  assert.equal(milestone?.spark.length, 2);
  assert.equal(milestone?.active_minutes_since_move, 0);
  assert.equal(milestone?.metrics.too_early, true);
});

test("feed: no_data, idle, stale after 25 wall-clock minutes, live", () => {
  assert.equal(buildState([], REPLAY_START).feed, "no_data");
  assert.equal(buildState([], REPLAY_START).last_report_at, null);
  const done = one("p", "m", REPLAY_START, lanes(4, 0));
  assert.equal(buildState([done], REPLAY_START + 9999).feed, "idle");
  const open = one("q", "m", REPLAY_START + 100);
  assert.equal(buildState([done, open], REPLAY_START + 100 + 1500).feed, "live");
  assert.equal(buildState([done, open], REPLAY_START + 100 + 1500.5).feed, "stale");
  assert.equal(buildState([done, open], REPLAY_START + 100).last_report_at, REPLAY_START + 100);
});

test("stale and stalled are never set on a done milestone, and done outranks an ask", () => {
  const tracked = replay([
    { at: REPLAY_START, active_hours: 1, cap_hours: 4, lanes: lanes(4, 0), needs_me: "Look at this" },
    { at: REPLAY_START + 600, active_hours: 2, cap_hours: 4, lanes: lanes(4, 0), needs_me: "Look at this" },
  ]);
  const milestone = buildState([tracked], REPLAY_START + 99_999).milestones[0];
  assert.equal(milestone?.active_minutes_since_move, 60);
  assert.equal(milestone?.stale, false);
  assert.equal(milestone?.stalled, false);
  assert.equal(milestone?.needs_me, "Look at this");
  assert.deepEqual([milestone?.color, milestone?.reason], ["done", "done"]);
});

test("needs_me: the report's own, else the server's sentence, else null", () => {
  const ask = replay(
    [{ at: REPLAY_START, active_hours: 1, cap_hours: 4, lanes: lanes(1, 2, 2), needs_me: "Mine" }],
    "a",
    "m",
  );
  const two = one("p", "m", REPLAY_START, lanes(1, 2, 2));
  const none = one("q", "m");
  const [first, second, third] = buildState([ask, two, none], REPLAY_START).milestones;
  assert.equal(first?.needs_me, "Mine");
  assert.equal(second?.needs_me, "2 tickets in Needs Terry");
  assert.equal(third?.needs_me, null);
  assert.equal(third?.color, "gray");
});

test("stalled: more than 45 active minutes since the last move, standing still between reports", () => {
  const steps = [0.25, 0.5, 1.0, 1.01].map((active_hours, index) => ({
    at: REPLAY_START + index * 600,
    active_hours,
    cap_hours: 4,
    lanes: lanes(1, 3),
  }));
  const at45 = buildState([replay(steps.slice(0, 3))], REPLAY_START + 1200).milestones[0];
  assert.equal(at45?.active_minutes_since_move, 45);
  assert.equal(at45?.stalled, false);
  const past = buildState([replay(steps)], REPLAY_START + 1800).milestones[0];
  assert.ok(Math.abs((past?.active_minutes_since_move ?? 0) - 45.6) < 1e-12);
  assert.equal(past?.stalled, true);
  // The same milestone a day later: nothing ticks forward between reports.
  assert.equal(buildState([replay(steps)], REPLAY_START + 86_400).milestones[0]?.active_minutes_since_move, 45.6);
});

test("the body's keys come in the contract's order", () => {
  const body = buildState([one("p", "m")], REPLAY_START);
  assert.deepEqual(Object.keys(body), ["now", "last_report_at", "feed", "thresholds", "milestones"]);
  const milestone = body.milestones[0] as Milestone;
  assert.deepEqual(Object.keys(milestone), [
    "project",
    "milestone",
    "agent",
    "active_hours",
    "cap_hours",
    "lanes",
    "needs_me",
    "first_report_at",
    "updated_at",
    "last_move_at",
    "active_minutes_since_move",
    "finished",
    "total",
    "stale",
    "stalled",
    "mode",
    "color",
    "reason",
    "metrics",
    "spark",
  ]);
  assert.deepEqual(Object.keys(milestone.metrics), [
    "work",
    "clock",
    "rtr",
    "too_early",
    "trend",
    "trend_bin",
    "projection_hours",
    "chance_on_time",
    "call",
  ]);
  assert.deepEqual(Object.keys(milestone.lanes), [
    "ready_for_work",
    "in_progress",
    "needs_terry",
    "ready_for_review",
    "completed",
  ]);
});

test("spark's RTR is rounded to 4 decimals", () => {
  // 1 of 3 counted at 0.5h of a 1h cap: RTR 0.6666…, which spark gives as 0.6667.
  const tracked = replay([{ at: REPLAY_START, active_hours: 0.5, cap_hours: 1, lanes: lanes(1, 2) }]);
  assert.deepEqual(buildState([tracked], REPLAY_START).milestones[0]?.spark, [[REPLAY_START, 0.6667]]);
});
