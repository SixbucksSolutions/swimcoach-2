// shared/verdict.ts's own tests (localswim #0153): every row of api.md 6.6's table, every combination of what the table
// reads, the two copies it replaced, letter for letter, and every golden fixture and state example.
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, test } from "node:test";
import type { Call, Color, Lanes, Reason, StateBody } from "./contract.ts";
import { CALLS, MODES, needsMeSentence, REASONS } from "./contract.ts";
import { finishedOf, totalOf } from "./lanes.ts";
import { type AfterAsk, type VerdictInputs, verdict } from "./verdict.ts";

/** api.md 6.6 as it is written: its order, its color, its reason, and its two columns as tests. */
interface Row {
  readonly color: Color;
  readonly reason: Reason;
  readonly ratio: ((i: VerdictInputs) => boolean) | null;
  readonly countAndTime: ((i: VerdictInputs) => boolean) | null;
}

const TABLE: readonly Row[] = [
  { color: "done", reason: "done", ratio: (i) => i.done, countAndTime: (i) => i.done },
  { color: "red", reason: "needs_terry", ratio: (i) => i.needs_me !== null, countAndTime: (i) => i.needs_me !== null },
  { color: "gray", reason: "silent", ratio: (i) => i.stale, countAndTime: (i) => i.stale },
  { color: "yellow", reason: "running_late", ratio: (i) => i.metrics.call === "running_late", countAndTime: null },
  { color: "yellow", reason: "over_budget", ratio: null, countAndTime: (i) => i.active_hours > i.cap_hours },
  { color: "yellow", reason: "stalled", ratio: (i) => i.stalled, countAndTime: null },
  { color: "yellow", reason: "toss_up", ratio: (i) => i.metrics.call === "toss_up", countAndTime: null },
  { color: "gray", reason: "too_early", ratio: (i) => i.metrics.too_early, countAndTime: null },
  { color: "green", reason: "on_time", ratio: () => true, countAndTime: null },
  { color: "green", reason: "under_budget", ratio: null, countAndTime: () => true },
];

/** The first row of TABLE that the inputs match, in their mode's column. */
function byTable(inputs: VerdictInputs): { readonly color: Color; readonly reason: Reason } {
  for (const row of TABLE) {
    const matches = inputs.mode === "ratio" ? row.ratio : row.countAndTime;
    if (matches?.(inputs)) {
      return { color: row.color, reason: row.reason };
    }
  }
  throw new Error("No row of api.md 6.6 matches.");
}

/** The two copies of the table this module replaced, letter for letter but for their names. */
const BEFORE = {
  /** `verdict` of server/metrics/state.ts at main 535064f. */
  server(inputs: VerdictInputs): { readonly color: Color; readonly reason: Reason } {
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
  },
  /** `redCall` of page/project/model.ts at main 535064f, which read a milestone of the state body. */
  page(m: VerdictInputs): Exclude<Reason, "needs_terry"> {
    const ratio = m.mode === "ratio";
    if (m.stale) {
      return "silent";
    }
    if (ratio && m.metrics.call === "running_late") {
      return "running_late";
    }
    if (!ratio && m.active_hours > m.cap_hours) {
      return "over_budget";
    }
    if (ratio && m.stalled) {
      return "stalled";
    }
    if (ratio && m.metrics.call === "toss_up") {
      return "toss_up";
    }
    if (ratio && m.metrics.too_early) {
      return "too_early";
    }
    if (ratio) {
      return "on_time";
    }
    return "under_budget";
  },
};

const BOOLEANS = [false, true] as const;
/** Under the cap, at it, and over it: `over_budget` is strictly over (api.md 6.6). */
const HOURS = [1.99, 2, 2.01] as const;
const CAP = 2;

/** Every combination of what the table reads: 2 x 2 x 2 x 2 x 2 x 3 x 4 x 2 = 768. */
function everyInput(): VerdictInputs[] {
  const all: VerdictInputs[] = [];
  for (const done of BOOLEANS) {
    for (const needs_me of [null, "Choose a name"]) {
      for (const stale of BOOLEANS) {
        for (const stalled of BOOLEANS) {
          for (const mode of MODES) {
            for (const active_hours of HOURS) {
              for (const call of [null, ...CALLS] as (Call | null)[]) {
                for (const too_early of BOOLEANS) {
                  all.push({
                    done,
                    needs_me,
                    stale,
                    stalled,
                    mode,
                    active_hours,
                    cap_hours: CAP,
                    metrics: { call, too_early },
                  });
                }
              }
            }
          }
        }
      }
    }
  }
  return all;
}

const INPUTS = everyInput();

/** The inputs with no ask and not done, whose verdict is the call a red display's hero gives. */
function withoutAsk(inputs: VerdictInputs): VerdictInputs & { readonly done: false; readonly needs_me: null } {
  return { ...inputs, done: false, needs_me: null };
}

describe("verdict walks api.md 6.6's table", () => {
  test("over 768 combinations", () => {
    assert.equal(INPUTS.length, 768);
  });

  test("and gives every combination the first row it matches", () => {
    for (const inputs of INPUTS) {
      assert.deepEqual(verdict(inputs), byTable(inputs), JSON.stringify(inputs));
    }
  });

  test("and reaches every row, each reason in its one color", () => {
    const reached = new Map<Reason, Color>();
    for (const inputs of INPUTS) {
      const found = verdict(inputs);
      reached.set(found.reason, found.color);
    }
    assert.deepEqual([...reached.keys()].sort(), [...REASONS].sort());
    for (const row of TABLE) {
      assert.equal(reached.get(row.reason), row.color, row.reason);
    }
  });

  test("and gives each row's reason from one example of it, in the table's order", () => {
    const base: VerdictInputs = {
      done: false,
      needs_me: null,
      stale: false,
      stalled: false,
      mode: "ratio",
      active_hours: 1,
      cap_hours: 2,
      metrics: { call: "on_time", too_early: false },
    };
    const small: VerdictInputs = { ...base, mode: "count_and_time" };
    const rows: [VerdictInputs, AfterAsk | "done" | "needs_terry"][] = [
      [{ ...base, done: true, needs_me: "Choose", stale: true }, "done"],
      [{ ...base, needs_me: "Choose", stale: true }, "needs_terry"],
      [{ ...base, stale: true, metrics: { call: "running_late", too_early: false } }, "silent"],
      [{ ...base, stalled: true, metrics: { call: "running_late", too_early: false } }, "running_late"],
      [{ ...small, active_hours: 3, stalled: true }, "over_budget"],
      [{ ...base, stalled: true, metrics: { call: "toss_up", too_early: true } }, "stalled"],
      [{ ...base, metrics: { call: "toss_up", too_early: true } }, "toss_up"],
      [{ ...base, metrics: { call: null, too_early: true } }, "too_early"],
      [base, "on_time"],
      [{ ...small, stalled: true, metrics: { call: "running_late", too_early: true } }, "under_budget"],
    ];
    assert.deepEqual(
      rows.map(([, reason]) => reason),
      TABLE.map((row) => row.reason),
    );
    for (const [inputs, reason] of rows) {
      assert.equal(verdict(inputs).reason, reason);
    }
  });
});

describe("verdict gives what the two copies it replaced gave", () => {
  test("the server's, on every combination", () => {
    for (const inputs of INPUTS) {
      assert.deepEqual(verdict(inputs), BEFORE.server(inputs), JSON.stringify(inputs));
    }
  });

  test("the page's red call, on every combination without its ask", () => {
    for (const inputs of INPUTS) {
      assert.equal(verdict(withoutAsk(inputs)).reason, BEFORE.page(inputs), JSON.stringify(inputs));
    }
  });
});

/** A golden fixture's newest report and what the prototype found after it (contract/fixtures/README.md). */
interface Fixture {
  readonly name: string;
  readonly cap_hours: number;
  readonly samples: readonly { readonly active_hours: number; readonly lanes: Lanes }[];
  readonly expected: {
    readonly stalled: boolean;
    readonly mode: VerdictInputs["mode"];
    readonly call: Call | null;
    readonly too_early: boolean;
    readonly color: Color;
    readonly reason: Reason;
  };
}

const FIXTURES = join(import.meta.dirname, "../contract/fixtures");
const fixtures = readdirSync(FIXTURES)
  .filter((name) => name.endsWith(".json"))
  .sort()
  .map((name) => JSON.parse(readFileSync(join(FIXTURES, name), "utf8")) as Fixture);

/**
 * What the table reads of a golden fixture, measured as its README says: now at the newest report's arrival, so it is
 * never stale, and its ask the server's sentence for its Needs Terry lane.
 */
function fixtureInputs(fixture: Fixture): VerdictInputs {
  const newest = fixture.samples.at(-1);
  assert.ok(newest !== undefined, fixture.name);
  const total = totalOf(newest.lanes);
  const expected = fixture.expected;
  return {
    done: total > 0 && finishedOf(newest.lanes) === total,
    needs_me: needsMeSentence(newest.lanes.needs_terry),
    stale: false,
    stalled: expected.stalled,
    mode: expected.mode,
    active_hours: newest.active_hours,
    cap_hours: fixture.cap_hours,
    metrics: { call: expected.call, too_early: expected.too_early },
  };
}

describe("verdict gives the golden fixtures and the state examples their own color and reason", () => {
  test("all 39 golden fixtures", () => {
    assert.equal(fixtures.length, 39);
    for (const fixture of fixtures) {
      const expected = fixture.expected;
      assert.deepEqual(verdict(fixtureInputs(fixture)), { color: expected.color, reason: expected.reason }, fixture.name);
    }
  });

  test("every milestone of the nine state examples", () => {
    const examples = join(import.meta.dirname, "../contract/schemas/examples");
    const names = readdirSync(examples).filter((name) => name.startsWith("state.") && name.endsWith(".json"));
    assert.equal(names.length, 9);
    for (const name of names) {
      const body = JSON.parse(readFileSync(join(examples, name), "utf8")) as StateBody;
      for (const m of body.milestones) {
        const done = m.total > 0 && m.finished === m.total;
        const label = `${name}: ${m.project} ${m.milestone}`;
        assert.deepEqual(verdict({ ...m, done }), { color: m.color, reason: m.reason }, label);
      }
    }
  });
});
