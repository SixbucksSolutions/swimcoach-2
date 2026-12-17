// biome-ignore-all lint/suspicious/noMisplacedAssertion: the cases' run() bodies assert, and the harness registers each run() as a node:test test.
// Timed-tier cases for the order of api.md 6.6 where two causes hold at once and the winner needs time to
// pass or an ask, which a golden fixture cannot carry. Each case names the verdict it expects, as the
// table gives it. They sit in the full tier: a red card chimes and jumps Terry's phone.
import assert from "node:assert/strict";
import { loadFixture } from "../fixtures.ts";
import type { Case, Fixture, Harness } from "../types.ts";
import {
  baseTime,
  expectConsistent,
  expectReported,
  lanesOf,
  type MilestoneState,
  mustFind,
  reportBody,
  stateOf,
} from "./helpers.ts";

/** One minute past the 25 after which an agent is silent (api.md 6.8). */
const SILENCE = 26 * 60;
const ASK = "Confirm the demo on the phone";

interface Cause {
  readonly id: string;
  readonly fixture: string;
  readonly color: string;
  readonly reason: string;
  /** The fields that say the cause holds, whatever the verdict is, and what they MUST be. */
  readonly seen: (entry: MilestoneState) => unknown;
  readonly want: unknown;
}

/**
 * Five of the seven causes below `silent` in api.md 6.6's table, each the card's verdict until time passes or
 * an ask comes. API-124 has silence over the other two, too_early and under_budget. `small-over-cap` also has
 * a running_late call, which MUST NOT count in a small block.
 */
const CAUSES: readonly Cause[] = [
  {
    id: "API-180",
    fixture: "afternoon",
    color: "yellow",
    reason: "running_late",
    seen: (entry) => entry.metrics.call,
    want: "running_late",
  },
  {
    id: "API-181",
    fixture: "small-over-cap",
    color: "yellow",
    reason: "over_budget",
    seen: (entry) => [entry.mode, entry.active_hours > entry.cap_hours],
    want: ["count_and_time", true],
  },
  {
    id: "API-182",
    fixture: "stalled",
    color: "yellow",
    reason: "stalled",
    seen: (entry) => [entry.stalled, entry.metrics.call],
    want: [true, "on_time"],
  },
  {
    id: "API-183",
    fixture: "chance-over-30",
    color: "yellow",
    reason: "toss_up",
    seen: (entry) => entry.metrics.call,
    want: "toss_up",
  },
  {
    id: "API-184",
    fixture: "allgreen",
    color: "green",
    reason: "on_time",
    seen: (entry) => entry.metrics.call,
    want: "on_time",
  },
];

/** The fixture's newest report sent again, with changes. */
function again(
  fixture: Fixture,
  project: string,
  milestone: string,
  changes: Record<string, unknown>,
): Record<string, unknown> {
  const newest = fixture.samples.at(-1);
  assert.ok(newest, "a fixture holds at least one sample");
  const { active_hours, lanes } = newest;
  const { cap_hours } = fixture;
  return reportBody(project, milestone, { active_hours, cap_hours, lanes, ...changes });
}

function outrankedCase({ id, fixture: name, color, reason, seen, want }: Cause): Case {
  return {
    id,
    title: `A silent agent outranks ${reason}, and an ask outranks both`,
    tier: "timed",
    cites:
      "api.md 6.6: needs_terry (row 2), then silent (row 3), then every other cause; 6.4: an ask",
    async run(h: Harness) {
      const fixture = loadFixture(name);
      const project = h.project();
      const milestone = `outranked ${reason}`;
      /** Reads the card: the cause MUST still hold, whatever the card shows. */
      async function expectCard(at: number, stale: boolean, verdict: [string, string]) {
        const entry = mustFind(await stateOf(h, at), project, milestone, milestone);
        const label = `${verdict[1]} over ${reason}`;
        assert.deepEqual(seen(entry), want, `${label}: the cause holds`);
        assert.equal(entry.stale, stale, `${label}: stale`);
        assert.deepEqual([entry.color, entry.reason], verdict, label);
        expectConsistent(entry, label);
      }
      try {
        const last = await h.replay(fixture, project, milestone, baseTime());
        await expectCard(last, false, [color, reason]);
        await expectCard(last + SILENCE, true, ["gray", "silent"]);
        const asked = last + SILENCE;
        const body = again(fixture, project, milestone, { needs_me: ASK });
        expectReported(h, await h.report(body, asked), "the ask");
        await expectCard(asked, false, ["red", "needs_terry"]);
        await expectCard(asked + SILENCE, true, ["red", "needs_terry"]);
      } finally {
        await h.stop(project, milestone);
      }
    },
  };
}

export const verdictCases: Case[] = [
  ...CAUSES.map(outrankedCase),
  {
    id: "API-185",
    title: "A finished small block is done, past its cap, with an ask, and however long ago",
    tier: "timed",
    cites:
      "api.md 6.6: done (row 1) outranks needs_terry and over_budget; 6.2: done is never stale",
    async run(h) {
      const fixture = loadFixture("small-over-cap");
      const project = h.project();
      const milestone = "done over budget";
      const finished = { lanes: lanesOf({ ready_for_review: 2 }) };
      async function expectDone(at: number, ask: string | null) {
        const entry = mustFind(await stateOf(h, at), project, milestone, milestone);
        assert.ok(entry.active_hours > entry.cap_hours, "it is past its cap");
        assert.equal(entry.needs_me, ask, "needs_me");
        assert.deepEqual([entry.color, entry.reason, entry.stale], ["done", "done", false]);
        expectConsistent(entry, milestone);
      }
      try {
        const last = await h.replay(fixture, project, milestone, baseTime());
        const body = again(fixture, project, milestone, finished);
        expectReported(h, await h.report(body, last), "finished");
        await expectDone(last, null);
        expectReported(h, await h.report({ ...body, needs_me: ASK }, last), "finished, asking");
        await expectDone(last, ASK);
        await expectDone(last + SILENCE, ASK);
      } finally {
        await h.stop(project, milestone);
      }
    },
  },
];
