// What a project's display shows, from the contract's own examples (UX-086, UX-092, UX-097 to UX-101, UX-140,
// UX-226 to UX-231, UX-240 to UX-243, UX-249, UX-258, UX-259, UX-273, UX-276, UX-283).
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { describe, it } from "node:test";
import type { Call, Lanes, Milestone, Mode, Reason, StateBody } from "../../shared/contract.ts";
import { CALLS, MODES } from "../../shared/contract.ts";
import { verdict } from "../../shared/verdict.ts";
import {
  barsOf,
  callReason,
  chanceWords,
  chartOf,
  flagsOf,
  footOf,
  heroCall,
  heroOf,
  lanesOf,
  signedWords,
  tilesOf,
  toneOf,
} from "./model.ts";

const MINUS = String.fromCharCode(0x2212);
const EN_DASH = String.fromCharCode(0x2013);

function example(name: string): StateBody {
  const url = new URL(`../../contract/schemas/examples/state.${name}.json`, import.meta.url);
  return JSON.parse(readFileSync(url, "utf8")) as StateBody;
}

function find(body: StateBody, title: string): Milestone {
  const found = body.milestones.find((m) => `${m.project} ${m.milestone}` === title);
  assert.ok(found, `No milestone "${title}".`);
  return found;
}

/** A copy of a milestone with some fields changed. */
function as(m: Milestone, fields: Partial<Milestone>, metrics: Partial<Milestone["metrics"]> = {}): Milestone {
  return { ...m, ...fields, metrics: { ...m.metrics, ...metrics } };
}

const afternoon = example("afternoon");
const green = find(afternoon, "FGA T04");
const yellow = find(afternoon, "docs-site T02");
const gray = find(afternoon, "auth-refresh M3");
const red = find(afternoon, "search-index T03");
const done = find(afternoon, "localswim V2 T06");
const small = example("small-blocks");
const under = find(small, "dotfiles M1");
const over = find(small, "flickr-sync T01");
const now = afternoon.now;

describe("the hero", () => {
  it("writes the RTR to two decimals, the trend in lower case, and the call (UX-078, UX-079)", () => {
    assert.deepEqual(heroOf(green, now), {
      big: { head: "1.2", last: "5" },
      bin: "sharp_up",
      label: "RTR · sharp up",
      call: "On time",
    });
    assert.equal(heroOf(yellow, now).call, "Toss-up");
  });
  it("draws no hand, and says RTR alone, when the agent is silent or the block is done (UX-276, UX-092)", () => {
    const silent = as(green, { stale: true, color: "gray", reason: "silent", updated_at: now - 1800 });
    assert.deepEqual(heroOf(silent, now), {
      big: { head: "1.2", last: "5" },
      bin: null,
      label: "RTR",
      call: "Agent silent for 30m",
    });
    assert.equal(heroOf(done, now).bin, null);
    assert.equal(heroOf(done, now).call, "Done");
    assert.equal(heroOf(gray, now).label, "RTR");
    assert.equal(heroOf(gray, now).call, "Too early to call");
  });
  it("has no large RTR on a small block or with no RTR, only the words (UX-140, UX-231, UX-273)", () => {
    assert.deepEqual(heroOf(under, small.now), { big: null, bin: null, label: null, call: "Under budget" });
    assert.equal(heroOf(over, small.now).call, "Over budget");
    assert.equal(heroOf(as(green, {}, { rtr: null }), now).big, null);
  });
  it("gives the server's reason in words, whatever the other fields would say (design 3.1)", () => {
    const cases: [Milestone, string][] = [
      // Each body's other fields point to another call: only `reason` decides.
      [as(green, { reason: "toss_up", stale: true, stalled: true }, { call: "on_time" }), "Toss-up"],
      [as(yellow, { reason: "on_time" }, { call: "running_late", too_early: true }), "On time"],
      [as(green, { reason: "running_late" }, { call: "on_time" }), "Running late"],
      [as(green, { reason: "stalled", active_minutes_since_move: 52 }, { call: "running_late" }), "No move in 52m of work"],
      [as(green, { reason: "too_early" }, { call: "on_time", too_early: false }), "Too early to call"],
      [as(green, { reason: "silent", stale: false, updated_at: now - 1800 }), "Agent silent for 30m"],
      [as(green, { reason: "done", stale: true }, { call: "running_late" }), "Done"],
      [as(under, { reason: "under_budget", active_hours: 9 }), "Under budget"],
      [as(over, { reason: "over_budget", active_hours: 0.5 }), "Over budget"],
    ];
    for (const [m, words] of cases) {
      assert.equal(heroCall(m, now), words, `reason ${m.reason}`);
    }
  });
  it("draws the hand by the call: none for a silent reason, even with stale false", () => {
    assert.equal(heroOf(as(green, { reason: "silent", stale: false }), now).bin, null);
    assert.equal(heroOf(as(green, { reason: "on_time", stale: true }), now).bin, "sharp_up");
  });
  it("keeps the hand on a red, silent display, whose call is silent (the server's reason is needs_terry)", () => {
    const bin = red.metrics.trend_bin;
    assert.ok(bin !== null);
    const silentRed = as(red, { reason: "needs_terry", stale: true, updated_at: now - 1800 });
    const hero = heroOf(silentRed, now);
    assert.equal(hero.call, "Agent silent for 30m");
    assert.equal(hero.bin, bin);
    assert.match(hero.label ?? "", /^RTR · /u);
  });
  it("gives a red display the call it would have without its ask, in api.md 6.6's order (UX-249)", () => {
    const ask = { color: "red" as const, reason: "needs_terry" as const, needs_me: "Choose" };
    const cases: [Milestone, string][] = [
      [as(red, { ...ask, stale: true, stalled: true, updated_at: now - 1800 }), "Agent silent for 30m"],
      [as(red, { ...ask, stalled: true }), "Running late"],
      [as(red, { ...ask, stalled: true, active_minutes_since_move: 52 }, { call: "toss_up" }), "No move in 52m of work"],
      [as(red, ask, { call: "toss_up" }), "Toss-up"],
      [as(gray, ask), "Too early to call"],
      [as(red, ask, { call: "on_time" }), "On time"],
      [as(over, ask), "Over budget"],
      [as(under, ask), "Under budget"],
      [as(over, { ...ask, stale: true, updated_at: now - 1800 }), "Agent silent for 30m"],
    ];
    for (const [m, words] of cases) {
      assert.equal(heroCall(m, now), words);
    }
  });
  it("wears the display's color", () => {
    assert.deepEqual(
      [green, yellow, red, gray, done].map((m) => toneOf(m.color)),
      ["ok", "risk", "bad", "dim", "done"],
    );
  });
});

describe("the flags", () => {
  it("carry the ask on a red display, and the silence when the agent is silent (UX-081, UX-082, UX-283)", () => {
    assert.deepEqual(flagsOf(red, now), { ask: red.needs_me, silent: null });
    assert.deepEqual(flagsOf(green, now), { ask: null, silent: null });
    const both = as(red, { stale: true, updated_at: now - 1800 });
    assert.deepEqual(flagsOf(both, now), {
      ask: red.needs_me,
      silent: "No report for 30m. Its agent may have stopped.",
    });
  });
  it("show no ask on a done display that still carries one (UX-280)", () => {
    assert.equal(flagsOf(as(done, { needs_me: "Still here" }), now).ask, null);
  });
});

describe("the Projection tiles", () => {
  it("give the chance, where it lands, the RTR at the end and the trend (UX-226, UX-086, UX-227)", () => {
    assert.deepEqual(tilesOf(green, afternoon.thresholds), [
      { label: "Chance on time", value: "88%", caption: "3 landed in last 60m of work, 3 to go" },
      { label: "Lands", value: "1h 10m early", caption: "projected landing" },
      { label: "RTR at end of block", value: "1.50", caption: "if the recent pace holds" },
      { label: "RTR trend", value: "+0.56", caption: "over the last 60m of work" },
    ]);
    const falling = tilesOf(yellow, afternoon.thresholds);
    assert.equal(falling[1]?.value, "1h 00m late");
    assert.equal(falling[3]?.value, `${MINUS}0.50`);
  });
  it("say No progress, and an en dash, with nothing landing (UX-258)", () => {
    const stuck = as(green, {}, {
      projection_hours: null,
      trend: { ...(green.metrics.trend as NonNullable<Milestone["metrics"]["trend"]>), proj: null },
    });
    const tiles = tilesOf(stuck, afternoon.thresholds);
    assert.deepEqual(tiles[1], { label: "Lands", value: "No progress", caption: "at the recent pace" });
    assert.equal(tiles[2]?.value, EN_DASH);
  });
  it("are one tile when it is too early, with the gates, and one when done (UX-228, UX-092)", () => {
    assert.deepEqual(tilesOf(gray, afternoon.thresholds), [
      {
        label: "The call",
        value: "Too early to call",
        caption: "Needs 45m of work and 15% of the time block used.",
      },
    ]);
    assert.deepEqual(tilesOf(done, afternoon.thresholds), [
      { label: "The call", value: "Done", caption: "Every ticket in this block is finished." },
    ]);
  });
  it("hold the chance from 1% to 99% (UX-240)", () => {
    assert.deepEqual([1, 0.994, 0.985, 0.0004, 0].map(chanceWords), ["99%", "99%", "99%", "1%", "1%"]);
  });
  it("sign the trend with + or the minus sign", () => {
    assert.deepEqual([0.56, -0.5, 0, -0.001].map(signedWords), ["+0.56", `${MINUS}0.50`, "+0.00", "+0.00"]);
  });
});

describe("Work against time", () => {
  it("has a Work bar over all five lanes, then the Time bar (UX-229, UX-259)", () => {
    assert.deepEqual(barsOf(green), [
      { label: "Work", figures: "4 of 7", unit: "tickets", percent: 57, fill: 57 },
      { label: "Time", figures: "1.83 of 4.0", unit: "hrs", percent: 46, fill: 46 },
    ]);
    assert.equal(barsOf(yellow)[1]?.figures, "2 of 3.0");
  });
  it("lets the percent pass 100 while the bar stops at full", () => {
    assert.deepEqual(barsOf(over)[1], { label: "Time", figures: "2.6 of 2.0", unit: "hrs", percent: 130, fill: 100 });
  });
});

describe("Swimlanes", () => {
  it("shows Ready For Work, In progress and Ready for review, never Completed (UX-168, UX-169, UX-097)", () => {
    const lanes = lanesOf(as(green, { lanes: { ...green.lanes, completed: 12 }, total: 19, finished: 16 }));
    assert.deepEqual(
      lanes.map((lane) => [lane.name, lane.count, lane.share]),
      [
        ["Ready For Work", 2, "11%"],
        ["In progress", 1, "5%"],
        ["Ready for review", 4, "21%"],
      ],
    );
  });
  it("shows Needs Terry, red, only when it holds a ticket (UX-098)", () => {
    assert.deepEqual(
      lanesOf(red).map((lane) => [lane.name, lane.tone]),
      [
        ["Ready For Work", "stack2"],
        ["In progress", "dim"],
        ["Needs Terry", "bad"],
        ["Ready for review", "text"],
      ],
    );
  });
  it("paints the done lane the display's color on green and yellow, and the lightest neutral else (UX-099 to UX-101)", () => {
    const tone = (m: Milestone): string | undefined => lanesOf(m).find((l) => l.key === "ready_for_review")?.tone;
    assert.deepEqual([green, yellow, red, gray, done].map(tone), ["ok", "risk", "text", "text", "text"]);
  });
});

describe("RTR today", () => {
  it("is left out before the second sample (UX-243)", () => {
    assert.equal(chartOf(as(green, { spark: [] })), null);
    assert.equal(chartOf(as(green, { spark: [[now, 1.2]] })), null);
  });
  it("places samples by time, on a scale of at least 0.5 to 1.5 padded by 6% (UX-241)", () => {
    const chart = chartOf(as(green, { spark: [[now - 3600, 0.5], [now - 1800, 1.5], [now, 1]] }));
    assert.ok(chart);
    // 0.5 to 1.5 padded by 0.06 each way: 1.00 is halfway down, 1.5 at 0.06 / 1.12 from the top.
    assert.equal(chart.points, "0,94.64 50,5.36 100,50");
    assert.equal(chart.one, 50);
    assert.equal(chart.end, null, "The last value would run into 1.00.");
  });
  it("draws an RTR over 3 at 3, and labels it 3.00 (UX-242)", () => {
    const chart = chartOf(as(green, { spark: [[now - 60, 0.9], [now, 4.2]] }));
    assert.equal(chart?.end?.text, "3.00");
  });
  it("labels the last value only past 9% of the plot from 1.00 (UX-242)", () => {
    assert.equal(chartOf(as(green, { spark: [[now - 60, 0.9], [now, 1.11]] }))?.end?.text, "1.11");
    assert.equal(chartOf(as(green, { spark: [[now - 60, 0.9], [now, 1.09]] }))?.end, null);
  });
});

describe("the footer", () => {
  it("gives the last move, the last report and the agent (UX-091)", () => {
    assert.match(footOf(green), /^Last ticket move \d{1,2}:\d{2}[ap]m · reported \d{1,2}:\d{2}[ap]m by claude$/u);
  });
});

/** The milestone as the state body holds it, without its ask, whose verdict is the call of api.md 6.6 (UX-249). */
function serverCall(m: Milestone): Reason {
  return verdict({ ...m, done: false, needs_me: null }).reason;
}

/** A copy of a milestone that is red for its ask, with the fields api.md 6.6 reads after the ask. */
function redWith(
  fields: Pick<Milestone, "stale" | "stalled" | "mode" | "active_hours" | "cap_hours">,
  metrics: Pick<Milestone["metrics"], "call" | "too_early">,
): Milestone {
  return as(red, { ...fields, color: "red", reason: "needs_terry", needs_me: "Choose" }, metrics);
}

/** A golden fixture's newest report and what was found after it, now at its arrival (contract/fixtures/README.md). */
interface Fixture {
  readonly name: string;
  readonly cap_hours: number;
  readonly samples: readonly { readonly active_hours: number; readonly lanes: Lanes }[];
  readonly expected: {
    readonly stalled: boolean;
    readonly mode: Mode;
    readonly call: Call | null;
    readonly too_early: boolean;
    readonly reason: Reason;
  };
}

describe("a red display's call and the server's verdict without the ask (UX-249, localswim #0153)", () => {
  it("agree on every combination of the rows after the ask", () => {
    let count = 0;
    for (const stale of [false, true]) {
      for (const stalled of [false, true]) {
        for (const mode of MODES) {
          for (const active_hours of [1.99, 2, 2.01]) {
            for (const call of [null, ...CALLS] as (Call | null)[]) {
              for (const too_early of [false, true]) {
                const m = redWith({ stale, stalled, mode, active_hours, cap_hours: 2 }, { call, too_early });
                assert.equal(callReason(m), serverCall(m), JSON.stringify({ stale, stalled, mode, active_hours, call }));
                count += 1;
              }
            }
          }
        }
      }
    }
    assert.equal(count, 192);
  });
  it("agree on all 39 golden fixtures, and give each one not done and with no ask its own reason", () => {
    const folder = new URL("../../contract/fixtures/", import.meta.url);
    const names = readdirSync(folder).filter((name) => name.endsWith(".json"));
    assert.equal(names.length, 39);
    for (const name of names) {
      const fixture = JSON.parse(readFileSync(new URL(name, folder), "utf8")) as Fixture;
      const newest = fixture.samples.at(-1);
      assert.ok(newest !== undefined, name);
      const { stalled, mode, call, too_early, reason } = fixture.expected;
      const m = redWith(
        { stale: false, stalled, mode, active_hours: newest.active_hours, cap_hours: fixture.cap_hours },
        { call, too_early },
      );
      assert.equal(callReason(m), serverCall(m), name);
      if (reason !== "done" && reason !== "needs_terry") {
        assert.equal(callReason(m), reason, name);
      }
    }
  });
  it("agree on every milestone of the nine state examples, and give the rest the server's reason", () => {
    const folder = new URL("../../contract/schemas/examples/", import.meta.url);
    const names = readdirSync(folder).filter((name) => name.startsWith("state.") && name.endsWith(".json"));
    assert.equal(names.length, 9);
    for (const name of names) {
      const body = JSON.parse(readFileSync(new URL(name, folder), "utf8")) as StateBody;
      for (const m of body.milestones) {
        const label = `${name}: ${m.project} ${m.milestone}`;
        if (m.reason === "needs_terry") {
          assert.equal(callReason(m), serverCall(m), label);
        } else {
          assert.equal(callReason(m), m.reason, label);
          assert.equal(callReason(redWith(m, m.metrics)), serverCall(m), label);
        }
      }
    }
  });
});
