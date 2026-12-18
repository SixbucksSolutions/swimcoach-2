// decideReport's own tests: every step of contract/api.md 4.4 and section 9's 409, and each edge, with no database.
import assert from "node:assert/strict";
import { describe, test } from "node:test";
import type { Lanes, Report } from "../../shared/contract.ts";
import { LANE_KEYS } from "../../shared/contract.ts";
import type { MilestoneRecord, SampleRecord } from "../records.ts";
import type { ReportDecision, ReportReads } from "./report-step.ts";
import { decideReport } from "./report-step.ts";

const T0 = 1_794_573_043.25;

/** api.md 4.4 step 5's 60 seconds, written here as a literal so the tests pin the module's. */
const DUPLICATE_SECONDS = 60;

const LANES: Lanes = { ready_for_work: 3, in_progress: 1, needs_terry: 0, ready_for_review: 1, completed: 2 };

const NOTHING: ReportReads = { previous: undefined, newest: undefined };

function report(changes: Partial<Report> = {}): Report {
  return {
    agent: "claude",
    project: "FGA",
    milestone: "M12",
    active_hours: 2,
    cap_hours: 8,
    lanes: LANES,
    ...changes,
  };
}

function lanes(changes: Partial<Lanes>): Lanes {
  return { ...LANES, ...changes };
}

/** A milestone first reported at T0 and last at T0 + 600, its hours 2, its lanes LANES. */
function previous(changes: Partial<MilestoneRecord> = {}): MilestoneRecord {
  return {
    project: "FGA",
    milestone: "M12",
    agent: "codex",
    active_hours: 2,
    cap_hours: 6,
    lanes: LANES,
    needs_me: "Look at the demo.",
    first_report_at: T0,
    updated_at: T0 + 600,
    last_move_at: T0 + 300,
    move_hours: 1.5,
    trend_from: T0 + 100,
    ...changes,
  };
}

/** The sample LANES and 2 hours make, received at `at`. */
function sample(at: number, changes: Partial<SampleRecord> = {}): SampleRecord {
  return { at, active_hours: 2, finished: 3, total: 7, needs_terry: 0, ...changes };
}

function stored(decision: ReportDecision): MilestoneRecord {
  assert.ok(decision.milestone !== null, "A stored report writes its milestone");
  assert.equal(decision.outcome.kind, "stored");
  return decision.milestone;
}

function sampleResult(decision: ReportDecision): string {
  assert.ok(decision.outcome.kind === "stored");
  return decision.outcome.sample;
}

describe("api.md 9: time does not run backward per milestone", () => {
  test("A report before the milestone's updated_at writes nothing and is refused", () => {
    const decision = decideReport(report({ active_hours: 9 }), T0 + 599.999, {
      previous: previous(),
      newest: sample(T0 + 600),
    });
    assert.deepEqual(decision, { milestone: null, sample: null, outcome: { kind: "clock_went_backward" } });
  });

  test("A report at the milestone's updated_at is taken", () => {
    const decision = decideReport(report(), T0 + 600, { previous: previous(), newest: undefined });
    assert.equal(stored(decision).updated_at, T0 + 600);
  });

  test("A milestone not tracked has no clock to run backward", () => {
    assert.equal(decideReport(report(), 0, NOTHING).outcome.kind, "stored");
  });
});

describe("api.md 4.4 step 1: a milestone not tracked is added", () => {
  test("Its times all start at T, its move from these hours, and the answer says added", () => {
    const decision = decideReport(report({ active_hours: 2.5 }), T0, NOTHING);
    const record = stored(decision);
    assert.equal(record.first_report_at, T0);
    assert.equal(record.last_move_at, T0);
    assert.equal(record.trend_from, T0);
    assert.equal(record.updated_at, T0);
    assert.equal(record.move_hours, 2.5);
    assert.deepEqual(decision.outcome, {
      kind: "stored",
      project: "FGA",
      milestone: "M12",
      received_at: T0,
      added: true,
      sample: "stored",
    });
  });

  test("A tracked milestone is not added, and keeps its first_report_at", () => {
    const decision = decideReport(report(), T0 + 900, { previous: previous(), newest: undefined });
    assert.ok(decision.outcome.kind === "stored" && !decision.outcome.added);
    assert.equal(stored(decision).first_report_at, T0);
  });
});

describe("api.md 4.4 step 2: the report replaces the snapshot", () => {
  test("Every field is the report's, updated_at is T, and the newest spelling wins", () => {
    const sent = report({
      agent: "claude",
      project: "fga",
      milestone: "m12",
      active_hours: 3,
      cap_hours: 10,
      needs_me: "Sign the release.",
    });
    const decision = decideReport(sent, T0 + 900, { previous: previous(), newest: undefined });
    const record = stored(decision);
    assert.equal(record.project, "fga");
    assert.equal(record.milestone, "m12");
    assert.equal(record.agent, "claude");
    assert.equal(record.active_hours, 3);
    assert.equal(record.cap_hours, 10);
    assert.deepEqual(record.lanes, LANES);
    assert.equal(record.needs_me, "Sign the release.");
    assert.equal(record.updated_at, T0 + 900);
    assert.ok(decision.outcome.kind === "stored");
    assert.equal(decision.outcome.project, "fga");
    assert.equal(decision.outcome.milestone, "m12");
    assert.equal(decision.outcome.received_at, T0 + 900);
  });

  test("A report that sends no needs_me clears the one stored", () => {
    const record = stored(decideReport(report(), T0 + 900, { previous: previous(), newest: undefined }));
    assert.equal(record.needs_me, null);
  });

  test("Hours that went down still win", () => {
    const record = stored(
      decideReport(report({ active_hours: 0.5 }), T0 + 900, { previous: previous(), newest: undefined }),
    );
    assert.equal(record.active_hours, 0.5);
  });

  test("The names are the report's as sent, never as read back, lone surrogates included", () => {
    // The store reads a lone surrogate back as three U+FFFD (board-store.ts, at the top).
    const sent = report({ project: `F${String.fromCharCode(0xd800)}A`, milestone: `M${String.fromCharCode(0xdc00)}` });
    const readBack = previous({ project: "F\uFFFD\uFFFD\uFFFDA", milestone: "M\uFFFD\uFFFD\uFFFD" });
    const decision = decideReport(sent, T0 + 900, { previous: readBack, newest: undefined });
    const record = stored(decision);
    assert.equal(record.project, sent.project);
    assert.equal(record.milestone, sent.milestone);
    assert.ok(decision.outcome.kind === "stored");
    assert.equal(decision.outcome.project, sent.project);
    assert.equal(decision.outcome.milestone, sent.milestone);
  });
});

describe("api.md 4.4 step 3: a change in any lane count is a move", () => {
  for (const lane of LANE_KEYS) {
    test(`A change in ${lane} sets last_move_at to T and keeps the report's hours`, () => {
      const moved = lanes({ [lane]: LANES[lane] + 1 });
      const record = stored(
        decideReport(report({ active_hours: 2.25, lanes: moved }), T0 + 900, { previous: previous(), newest: undefined }),
      );
      assert.equal(record.last_move_at, T0 + 900);
      assert.equal(record.move_hours, 2.25);
      assert.equal(record.trend_from, T0 + 100, "A move does not start active time again");
    });
  }

  test("A change in hours alone is not a move", () => {
    const record = stored(
      decideReport(report({ active_hours: 2.75 }), T0 + 900, { previous: previous(), newest: undefined }),
    );
    assert.equal(record.last_move_at, T0 + 300);
    assert.equal(record.move_hours, 1.5);
    assert.equal(record.trend_from, T0 + 100);
  });
});

describe("api.md 4.4 step 4: hours that go down start active time again", () => {
  test("The trend starts at T and the move is measured from this report, but last_move_at stays", () => {
    const record = stored(
      decideReport(report({ active_hours: 1 }), T0 + 900, { previous: previous(), newest: undefined }),
    );
    assert.equal(record.trend_from, T0 + 900);
    assert.equal(record.move_hours, 1);
    assert.equal(record.last_move_at, T0 + 300);
    assert.equal(record.first_report_at, T0);
  });

  test("Hours that stay the same keep trend_from", () => {
    const record = stored(decideReport(report(), T0 + 900, { previous: previous(), newest: undefined }));
    assert.equal(record.trend_from, T0 + 100);
  });

  test("A report that both moves a lane and lowers the hours is measured from itself", () => {
    const record = stored(
      decideReport(report({ active_hours: 1, lanes: lanes({ completed: 3 }) }), T0 + 900, {
        previous: previous(),
        newest: undefined,
      }),
    );
    assert.equal(record.last_move_at, T0 + 900);
    assert.equal(record.trend_from, T0 + 900);
    assert.equal(record.move_hours, 1);
  });
});

describe("api.md 4.4 step 5: a sample, unless there is none to take or it is a duplicate", () => {
  test("A sample is the report's (T, active_hours, finished, total, needs_terry)", () => {
    const decision = decideReport(report({ lanes: lanes({ needs_terry: 2 }) }), T0, NOTHING);
    assert.deepEqual(decision.sample, { at: T0, active_hours: 2, finished: 3, total: 9, needs_terry: 2 });
    assert.equal(sampleResult(decision), "stored");
  });

  const noSample: readonly [string, Report][] = [
    ["active_hours is 0", report({ active_hours: 0 })],
    [
      "every card is in needs_terry",
      report({
        lanes: { ready_for_work: 0, in_progress: 0, needs_terry: 4, ready_for_review: 0, completed: 0 },
      }),
    ],
    [
      "there are no cards",
      report({ lanes: { ready_for_work: 0, in_progress: 0, needs_terry: 0, ready_for_review: 0, completed: 0 } }),
    ],
  ];
  for (const [why, sent] of noSample) {
    test(`None is stored when ${why}, and the milestone still is`, () => {
      const decision = decideReport(sent, T0 + 900, { previous: previous(), newest: sample(T0 + 600) });
      assert.equal(decision.sample, null);
      assert.equal(sampleResult(decision), "none");
      assert.equal(stored(decision).updated_at, T0 + 900);
    });
  }

  test("A milestone with no sample yet stores one", () => {
    const decision = decideReport(report(), T0 + 900, { previous: previous(), newest: undefined });
    assert.equal(sampleResult(decision), "stored");
  });

  test("The same picture less than 60 seconds after the newest sample is a duplicate, and steps 2 to 4 still happen", () => {
    const at = T0 + 600 + DUPLICATE_SECONDS - 0.001;
    const decision = decideReport(report({ agent: "claude", cap_hours: 9 }), at, {
      previous: previous(),
      newest: sample(T0 + 600),
    });
    assert.equal(decision.sample, null);
    assert.equal(sampleResult(decision), "duplicate");
    const record = stored(decision);
    assert.equal(record.updated_at, at);
    assert.equal(record.cap_hours, 9);
    assert.equal(record.agent, "claude");
  });

  test("The same picture 60 seconds after the newest sample is stored", () => {
    const at = T0 + 600 + DUPLICATE_SECONDS;
    const decision = decideReport(report(), at, { previous: previous(), newest: sample(T0 + 600) });
    assert.deepEqual(decision.sample, sample(at));
    assert.equal(sampleResult(decision), "stored");
  });

  const differences: readonly [string, Partial<SampleRecord>][] = [
    ["active_hours", { active_hours: 1.75 }],
    ["finished", { finished: 2 }],
    ["total", { total: 8 }],
    ["needs_terry", { needs_terry: 1 }],
  ];
  for (const [field, changes] of differences) {
    test(`A newest sample with another ${field} is no duplicate`, () => {
      const decision = decideReport(report(), T0 + 610, { previous: previous(), newest: sample(T0 + 600, changes) });
      assert.equal(sampleResult(decision), "stored");
    });
  }

  test("A newest sample the trend no longer reads is no duplicate", () => {
    // Received before trend_from: a report whose hours went down came after it.
    const decision = decideReport(report(), T0 + 610, {
      previous: previous({ trend_from: T0 + 600.001 }),
      newest: sample(T0 + 600),
    });
    assert.equal(sampleResult(decision), "stored");
  });

  test("A newest sample at trend_from is still read, so it can be a duplicate", () => {
    const decision = decideReport(report(), T0 + 610, {
      previous: previous({ trend_from: T0 + 600 }),
      newest: sample(T0 + 600),
    });
    assert.equal(sampleResult(decision), "duplicate");
  });

  test("This report's own lowered hours end the trend's reading of the newest sample", () => {
    // The snapshot's hours were 3, a sample of 2 hours came before it, and this report sends 2: step 4 moves
    // trend_from to T, past the newest sample, so the same picture is stored again.
    const decision = decideReport(report(), T0 + 610, {
      previous: previous({ active_hours: 3 }),
      newest: sample(T0 + 600),
    });
    assert.equal(stored(decision).trend_from, T0 + 610);
    assert.equal(sampleResult(decision), "stored");
  });
});
