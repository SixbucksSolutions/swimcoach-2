// The store's own tests: every step of contract/api.md 4.3, 4.4, 5 and 10, and section 9's 409, over node:sqlite.
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { describe, test } from "node:test";
import type { Lanes, Report } from "../../shared/contract.ts";
import type { TrackedMilestone } from "../records.ts";
import type { Sql, SqlValue } from "./api.ts";
import { BoardStore } from "./api.ts";
import { foreignState, ownNames, plantForeignTables } from "./foreign-tables.test-support.ts";
import { durableBytes, nodeSql } from "./sql-node.test-support.ts";

const T0 = 1_794_573_043.25;

/** api.md 4.4 step 5's 60 seconds and api.md 10's 14 days, written here as literals so the tests pin the store's. */
const DUPLICATE_SECONDS = 60;
const RETENTION_SECONDS = 14 * 86_400;

const LANES: Lanes = { ready_for_work: 3, in_progress: 1, needs_terry: 0, ready_for_review: 1, completed: 2 };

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

function fresh(): { readonly store: BoardStore; readonly database: DatabaseSync; readonly sql: Sql } {
  const database = new DatabaseSync(":memory:");
  const sql = nodeSql(database);
  return { store: new BoardStore(sql), database, sql };
}

function only(store: BoardStore): TrackedMilestone {
  const board = store.read();
  assert.equal(board.length, 1);
  const [tracked] = board;
  assert.ok(tracked !== undefined);
  return tracked;
}

describe("api.md 4.3: which milestone a report belongs to", () => {
  test("The pair is compared ASCII case-insensitively, and the newest spelling is the display spelling", () => {
    const { store } = fresh();
    const first = store.report(report({ project: "FGA", milestone: "M12" }), T0);
    assert.deepEqual(first, {
      kind: "stored",
      project: "FGA",
      milestone: "M12",
      received_at: T0,
      added: true,
      sample: "stored",
    });
    const second = store.report(report({ project: "fga", milestone: "m12", active_hours: 3 }), T0 + 100);
    assert.equal(second.kind, "stored");
    assert.ok(second.kind === "stored");
    assert.equal(second.added, false);
    assert.equal(second.project, "fga");
    assert.equal(second.milestone, "m12");
    const tracked = only(store);
    assert.equal(tracked.record.project, "fga");
    assert.equal(tracked.record.milestone, "m12");
    assert.equal(tracked.samples.length, 2);
  });

  test("Every character but A to Z compares exactly: no Unicode folding or normalization", () => {
    const { store } = fresh();
    store.report(report({ project: "Été" }), T0);
    store.report(report({ project: "été" }), T0);
    store.report(report({ project: "été" }), T0);
    store.report(report({ project: "STRASSE" }), T0);
    store.report(report({ project: "straße" }), T0);
    store.report(report({ project: "ＦＧＡ" }), T0);
    store.report(report({ project: "fga" }), T0);
    assert.deepEqual(
      store
        .read()
        .map((tracked) => tracked.record.project)
        .sort(),
      ["STRASSE", "été", "fga", "straße", "Été", "été", "ＦＧＡ"].sort(),
    );
  });

  test("The project and the milestone are kept apart in the key", () => {
    const { store } = fresh();
    store.report(report({ project: "ab", milestone: "c" }), T0);
    const other = store.report(report({ project: "a", milestone: "bc" }), T0);
    assert.ok(other.kind === "stored" && other.added);
    assert.equal(store.read().length, 2);
  });

  test("Every name without a lone surrogate is stored exactly", () => {
    const { store } = fresh();
    const names = ["x\uFFFDy", "🏊 swim", "a/b", "M\u00A0 12", "\u{10FFFF}"];
    for (const project of names) {
      const outcome = store.report(report({ project, needs_me: `Look at ${project}` }), T0);
      assert.ok(outcome.kind === "stored" && outcome.added, project);
      assert.equal(outcome.project, project);
    }
    assert.deepEqual(
      store
        .read()
        .map((tracked) => [tracked.record.project, tracked.record.needs_me])
        .sort(),
      names.map((name) => [name, `Look at ${name}`]).sort(),
    );
  });
});

// A lone surrogate in a name: 1.0's behavior, as its local service showed it on 2026-12-17 (board-store.ts, at the
// top). S is a name with one, and T the same name with three U+FFFD in its place, which is how S reads back.
describe("A lone surrogate in a name, as 1.0 does it", () => {
  const S = "p x\uD800y";
  const T = "p x\uFFFD\uFFFD\uFFFDy";

  test("The report's response echoes the name as sent; the board reads it back with three U+FFFD", () => {
    const { store } = fresh();
    const outcome = store.report(report({ project: S, needs_me: "Ask \uDC00 now" }), T0);
    assert.ok(outcome.kind === "stored" && outcome.added);
    assert.equal(outcome.project, S);
    const { record } = only(store);
    assert.equal(record.project, T);
    assert.equal(record.needs_me, "Ask \uFFFD\uFFFD\uFFFD now");
  });

  test("It is its own milestone, apart from U+FFFD and from T, and still matched ASCII case-insensitively", () => {
    const { store } = fresh();
    store.report(report({ project: S }), T0);
    const one = store.report(report({ project: "p x\uFFFDy" }), T0);
    const three = store.report(report({ project: T }), T0);
    const upper = store.report(report({ project: "P X\uD800Y", active_hours: 3 }), T0 + 1);
    assert.ok(one.kind === "stored" && one.added);
    assert.ok(three.kind === "stored" && three.added);
    assert.ok(upper.kind === "stored" && !upper.added && upper.project === "P X\uD800Y");
    assert.equal(store.read().length, 3);
  });

  test("Its samples are stored, and a duplicate is found among them", () => {
    const { store } = fresh();
    store.report(report({ project: S }), T0);
    const again = store.report(report({ project: S }), T0 + 1);
    assert.ok(again.kind === "stored" && again.sample === "duplicate");
  });

  test("The board reads T's samples for it: none while T is not tracked", () => {
    const { store } = fresh();
    store.report(report({ project: S, active_hours: 1 }), T0);
    store.report(report({ project: S, active_hours: 2 }), T0 + 100);
    assert.deepEqual(only(store).samples, []);
    store.report(report({ project: T, active_hours: 3 }), T0 + 200);
    const board = store.read();
    assert.equal(board.length, 2);
    for (const tracked of board) {
      assert.deepEqual(
        tracked.samples.map((sample) => sample.active_hours),
        [3],
      );
    }
  });

  test("A stop removes its own samples, not T's, and echoes the name as read back", () => {
    const { store } = fresh();
    store.report(report({ project: T, active_hours: 3 }), T0);
    store.report(report({ project: S }), T0);
    assert.deepEqual(store.stop({ project: S, milestone: "M12" }), { kind: "stopped", project: T, milestone: "M12" });
    assert.deepEqual(
      only(store).samples.map((sample) => sample.active_hours),
      [3],
    );
    const again = store.report(report({ project: S }), T0 + 1);
    assert.ok(again.kind === "stored" && again.added && again.sample === "stored", "No sample of S was left");
  });

  test("The node adapter writes text as a Durable Object does", () => {
    const hex = (text: string) => Buffer.from(durableBytes(text)).toString("hex");
    assert.equal(hex("x\uD800y"), "78eda08079");
    assert.equal(hex("\uDC00"), "edb080");
    assert.equal(hex("x\uFFFDy"), "78efbfbd79");
    assert.equal(hex("🏊"), "f09f8f8a");
    assert.equal(hex("a\u0000b"), "610062");
  });
});

describe("api.md 4.4: what a report does", () => {
  test("Step 1: a new milestone is added at T, its move and trend from T", () => {
    const { store } = fresh();
    const outcome = store.report(report({ active_hours: 1.5 }), T0);
    assert.ok(outcome.kind === "stored" && outcome.added);
    assert.deepEqual(only(store).record, {
      project: "FGA",
      milestone: "M12",
      agent: "claude",
      active_hours: 1.5,
      cap_hours: 8,
      lanes: LANES,
      needs_me: null,
      first_report_at: T0,
      updated_at: T0,
      last_move_at: T0,
      move_hours: 1.5,
      trend_from: T0,
    });
  });

  test("Step 2: the newest report replaces the snapshot, even when the hours went down", () => {
    const { store } = fresh();
    store.report(report({ needs_me: "Approve the demo", cap_hours: 8, agent: "claude" }), T0);
    store.report(
      report({ agent: "codex", active_hours: 0.25, cap_hours: 12.5, lanes: lanes({ completed: 9 }) }),
      T0 + 30.5,
    );
    const { record } = only(store);
    assert.equal(record.agent, "codex");
    assert.equal(record.active_hours, 0.25);
    assert.equal(record.cap_hours, 12.5);
    assert.deepEqual(record.lanes, lanes({ completed: 9 }));
    assert.equal(record.needs_me, null, "A report that sends no needs_me clears the last one");
    assert.equal(record.first_report_at, T0);
    assert.equal(record.updated_at, T0 + 30.5);
  });

  test("Step 3: a change in any lane count is a move, kept with its hours", () => {
    for (const key of ["ready_for_work", "in_progress", "needs_terry", "ready_for_review", "completed"] as const) {
      const { store } = fresh();
      store.report(report({ active_hours: 1 }), T0);
      store.report(report({ active_hours: 2, lanes: lanes({ [key]: LANES[key] + 1 }) }), T0 + 600);
      const { record } = only(store);
      assert.equal(record.last_move_at, T0 + 600, key);
      assert.equal(record.move_hours, 2, key);
      assert.equal(record.trend_from, T0, key);
    }
  });

  test("Step 3: a change in hours alone is not a move", () => {
    const { store } = fresh();
    store.report(report({ active_hours: 1 }), T0);
    store.report(report({ active_hours: 3, cap_hours: 10, needs_me: "Look" }), T0 + 600);
    const { record } = only(store);
    assert.equal(record.last_move_at, T0);
    assert.equal(record.move_hours, 1);
    assert.equal(record.updated_at, T0 + 600);
  });

  test("Step 4: hours that go down start active time again, and keep the older samples", () => {
    const { store } = fresh();
    store.report(report({ active_hours: 1 }), T0);
    store.report(report({ active_hours: 3, lanes: lanes({ completed: 3 }) }), T0 + 600);
    const outcome = store.report(report({ active_hours: 0.5, lanes: lanes({ completed: 3 }) }), T0 + 1200);
    assert.ok(outcome.kind === "stored" && outcome.sample === "stored");
    const { record, samples } = only(store);
    assert.equal(record.trend_from, T0 + 1200);
    assert.equal(record.move_hours, 0.5);
    assert.equal(record.last_move_at, T0 + 600, "last_move_at does not change");
    assert.deepEqual(
      samples.map((sample) => [sample.at, sample.active_hours]),
      [
        [T0, 1],
        [T0 + 600, 3],
        [T0 + 1200, 0.5],
      ],
    );
  });

  test("Step 4: equal hours do not start active time again", () => {
    const { store } = fresh();
    store.report(report({ active_hours: 2 }), T0);
    store.report(report({ active_hours: 2 }), T0 + 600);
    assert.equal(only(store).record.trend_from, T0);
  });

  test("Steps 3 and 4 together: the move is at T and active time runs from this report", () => {
    const { store } = fresh();
    store.report(report({ active_hours: 4 }), T0);
    store.report(report({ active_hours: 1, lanes: lanes({ in_progress: 0 }) }), T0 + 600);
    const { record } = only(store);
    assert.equal(record.last_move_at, T0 + 600);
    assert.equal(record.trend_from, T0 + 600);
    assert.equal(record.move_hours, 1);
  });

  test("Step 5: a sample is stored as the report gave it", () => {
    const { store } = fresh();
    const picture = lanes({ ready_for_work: 2, in_progress: 1, needs_terry: 2, ready_for_review: 3, completed: 4 });
    const outcome = store.report(report({ active_hours: 2.75, cap_hours: 4, lanes: picture }), T0);
    assert.ok(outcome.kind === "stored" && outcome.sample === "stored");
    assert.deepEqual(only(store).samples, [{ at: T0, active_hours: 2.75, finished: 7, total: 12, needs_terry: 2 }]);
  });

  test("Step 5: no sample when the hours are 0, there are no cards, or every card waits on Terry", () => {
    const cases: readonly (readonly [string, Partial<Report>])[] = [
      ["hours 0", { active_hours: 0 }],
      [
        "no cards",
        { lanes: { ready_for_work: 0, in_progress: 0, needs_terry: 0, ready_for_review: 0, completed: 0 } },
      ],
      [
        "every card in needs_terry",
        { lanes: { ready_for_work: 0, in_progress: 0, needs_terry: 4, ready_for_review: 0, completed: 0 } },
      ],
    ];
    for (const [name, changes] of cases) {
      const { store } = fresh();
      const added = store.report(report(changes), T0);
      assert.ok(added.kind === "stored" && added.added && added.sample === "none", name);
      const { record, samples } = only(store);
      assert.equal(samples.length, 0, name);
      assert.equal(record.updated_at, T0, name);
    }
  });

  test("Step 5: one card not waiting on Terry is enough for a sample", () => {
    const { store } = fresh();
    const outcome = store.report(
      report({ lanes: { ready_for_work: 1, in_progress: 0, needs_terry: 4, ready_for_review: 0, completed: 0 } }),
      T0,
    );
    assert.ok(outcome.kind === "stored" && outcome.sample === "stored");
  });

  test("Step 5: a 'none' leaves the samples before it for the trend", () => {
    const { store } = fresh();
    store.report(report(), T0);
    store.report(report({ lanes: lanes({ ready_for_work: 0, in_progress: 0, ready_for_review: 0, completed: 0 }) }), T0 + 10);
    const { record, samples } = only(store);
    assert.equal(samples.length, 1);
    assert.equal(record.trend_from, T0);
  });

  test("Step 5: the same picture less than 60 seconds after the newest sample is a duplicate", () => {
    const { store } = fresh();
    store.report(report({ agent: "claude" }), T0);
    const outcome = store.report(
      report({ agent: "codex", project: "fga", cap_hours: 99, needs_me: "Look" }),
      T0 + DUPLICATE_SECONDS - 0.001,
    );
    assert.deepEqual(outcome, {
      kind: "stored",
      project: "fga",
      milestone: "M12",
      received_at: T0 + DUPLICATE_SECONDS - 0.001,
      added: false,
      sample: "duplicate",
    });
    const { record, samples } = only(store);
    assert.equal(samples.length, 1);
    assert.equal(record.updated_at, T0 + DUPLICATE_SECONDS - 0.001, "Step 2 happens for a duplicate too");
    assert.equal(record.agent, "codex");
    assert.equal(record.cap_hours, 99);
    assert.equal(record.needs_me, "Look");
  });

  test("Step 5: a duplicate is measured from the newest stored sample, not the newest report", () => {
    const { store } = fresh();
    store.report(report(), T0);
    assert.ok(store.report(report(), T0 + 40).kind === "stored");
    const late = store.report(report(), T0 + 70);
    assert.ok(late.kind === "stored" && late.sample === "stored", "70 s after the newest stored sample");
    assert.equal(only(store).samples.length, 2);
  });

  test("Step 5: 60 seconds or more after the newest sample is not a duplicate", () => {
    const { store } = fresh();
    store.report(report(), T0);
    const outcome = store.report(report(), T0 + DUPLICATE_SECONDS);
    assert.ok(outcome.kind === "stored" && outcome.sample === "stored");
    assert.equal(only(store).samples.length, 2);
  });

  test("Step 5: a duplicate is compared with the newest sample, not an older one", () => {
    const { store } = fresh();
    store.report(report({ active_hours: 1 }), T0);
    store.report(report({ active_hours: 2 }), T0 + 100);
    const outcome = store.report(report({ active_hours: 2 }), T0 + 110);
    assert.ok(outcome.kind === "stored" && outcome.sample === "duplicate");
  });

  test("Step 5: a duplicate is compared with this milestone's newest sample, not another's", () => {
    const { store } = fresh();
    store.report(report({ milestone: "M12", active_hours: 2 }), T0);
    store.report(report({ milestone: "M13", active_hours: 3 }), T0 + 1);
    const outcome = store.report(report({ milestone: "M12", active_hours: 2 }), T0 + 2);
    assert.ok(outcome.kind === "stored" && outcome.sample === "duplicate");
  });

  test("Step 5: hours that go down in this very report put the newest sample out of the trend's reach", () => {
    const { store } = fresh();
    store.report(report({ active_hours: 2 }), T0);
    const waiting = store.report(
      report({
        active_hours: 3,
        lanes: { ready_for_work: 0, in_progress: 0, needs_terry: 7, ready_for_review: 0, completed: 0 },
      }),
      T0 + 10,
    );
    assert.ok(waiting.kind === "stored" && waiting.sample === "none");
    assert.equal(only(store).record.trend_from, T0);
    const outcome = store.report(report({ active_hours: 2 }), T0 + 20);
    assert.ok(outcome.kind === "stored" && outcome.sample === "stored");
    assert.equal(only(store).record.trend_from, T0 + 20);
  });

  test("Step 5: any difference in hours, finished, total or needs_terry is not a duplicate", () => {
    const changes: readonly (readonly [string, Partial<Report>])[] = [
      ["active_hours", { active_hours: 2.0001 }],
      ["finished", { lanes: lanes({ in_progress: 0, completed: 3 }) }],
      ["total", { lanes: lanes({ ready_for_work: 4 }) }],
      ["needs_terry", { lanes: lanes({ ready_for_work: 2, needs_terry: 1 }) }],
    ];
    for (const [name, change] of changes) {
      const { store } = fresh();
      store.report(report(), T0);
      const outcome = store.report(report(change), T0 + 1);
      assert.ok(outcome.kind === "stored" && outcome.sample === "stored", name);
    }
  });

  test("Step 5: a lane move that keeps finished, total and needs_terry is still a duplicate", () => {
    const { store } = fresh();
    store.report(report(), T0);
    const outcome = store.report(report({ lanes: lanes({ ready_for_work: 2, in_progress: 2 }) }), T0 + 5);
    assert.ok(outcome.kind === "stored" && outcome.sample === "duplicate");
    assert.equal(only(store).record.last_move_at, T0 + 5, "Step 3 happens for a duplicate too");
  });

  test("Step 5: a sample the trend no longer reads is never the original of a duplicate", () => {
    const { store } = fresh();
    store.report(report({ active_hours: 2 }), T0);
    const restart = store.report(report({ active_hours: 0 }), T0 + 10);
    assert.ok(restart.kind === "stored" && restart.sample === "none");
    assert.equal(only(store).record.trend_from, T0 + 10);
    const outcome = store.report(report({ active_hours: 2 }), T0 + 20);
    assert.ok(outcome.kind === "stored" && outcome.sample === "stored");
    assert.equal(only(store).samples.length, 2);
  });

  test("Step 5: a 'none' between two equal pictures does not stop the second being a duplicate", () => {
    const { store } = fresh();
    store.report(report(), T0);
    store.report(report({ lanes: lanes({ ready_for_work: 0, in_progress: 0, ready_for_review: 0, completed: 0 }) }), T0 + 10);
    const outcome = store.report(report(), T0 + 20);
    assert.ok(outcome.kind === "stored" && outcome.sample === "duplicate");
  });

  test("Step 5: duplicates are per milestone", () => {
    const { store } = fresh();
    store.report(report({ milestone: "M12" }), T0);
    const outcome = store.report(report({ milestone: "M13" }), T0 + 1);
    assert.ok(outcome.kind === "stored" && outcome.sample === "stored" && outcome.added);
  });

  test("Two reports at the same T are both taken", () => {
    const { store } = fresh();
    store.report(report({ active_hours: 1 }), T0);
    const outcome = store.report(report({ active_hours: 1.5 }), T0);
    assert.ok(outcome.kind === "stored" && outcome.sample === "stored");
    assert.deepEqual(
      only(store).samples.map((sample) => sample.active_hours),
      [1, 1.5],
    );
  });

  test("The whole step is atomic: a failure part way stores nothing", () => {
    const database = new DatabaseSync(":memory:");
    const inner = nodeSql(database);
    let failSamples = false;
    const sql: Sql = {
      exec(query: string, ...bindings: SqlValue[]) {
        if (failSamples && query.startsWith("INSERT INTO sc2_samples")) {
          throw new Error("Disk full");
        }
        return inner.exec(query, ...bindings);
      },
      transaction: (body) => inner.transaction(body),
    };
    const store = new BoardStore(sql);
    store.report(report({ active_hours: 1 }), T0);
    const before = store.read();
    failSamples = true;
    assert.throws(() => store.report(report({ active_hours: 2, lanes: lanes({ completed: 5 }) }), T0 + 600), /Disk full/u);
    assert.throws(() => store.report(report({ project: "New" }), T0 + 600), /Disk full/u);
    assert.deepEqual(store.read(), before);
  });
});

describe("api.md 9: time does not run backward per milestone", () => {
  test("A report before the milestone's updated_at is refused and changes nothing", () => {
    const { store } = fresh();
    store.report(report({ active_hours: 1 }), T0);
    store.report(report({ active_hours: 2 }), T0 + 600);
    const before = store.read();
    const outcome = store.report(report({ active_hours: 9, lanes: lanes({ completed: 9 }) }), T0 + 599.999);
    assert.deepEqual(outcome, { kind: "clock_went_backward" });
    assert.deepEqual(store.read(), before);
  });

  test("A report at the milestone's updated_at is taken", () => {
    const { store } = fresh();
    store.report(report(), T0);
    assert.equal(store.report(report({ active_hours: 3 }), T0).kind, "stored");
  });

  test("Each milestone keeps its own clock", () => {
    const { store } = fresh();
    store.report(report({ milestone: "M12" }), T0 + 600);
    const other = store.report(report({ milestone: "M13" }), T0);
    assert.ok(other.kind === "stored" && other.added);
  });

  test("A stopped milestone's clock goes with it", () => {
    const { store } = fresh();
    store.report(report(), T0 + 600);
    store.stop({ project: "FGA", milestone: "M12" });
    const again = store.report(report(), T0);
    assert.ok(again.kind === "stored" && again.added);
  });
});

describe("api.md 5: stop", () => {
  test("A stop deletes the milestone and its samples, and echoes the stored spelling", () => {
    const { store } = fresh();
    store.report(report({ project: "localswim V2", milestone: "T06" }), T0);
    store.report(report({ project: "localswim V2", milestone: "T06", active_hours: 3 }), T0 + 600);
    store.report(report({ project: "FGA", milestone: "M12" }), T0);
    const outcome = store.stop({ project: "LOCALSWIM v2", milestone: "t06" });
    assert.deepEqual(outcome, { kind: "stopped", project: "localswim V2", milestone: "T06" });
    const board = store.read();
    assert.deepEqual(
      board.map((tracked) => [tracked.record.project, tracked.samples.length]),
      [["FGA", 1]],
    );
  });

  test("A stop of a milestone that is not tracked changes nothing", () => {
    const { store } = fresh();
    store.report(report(), T0);
    const before = store.read();
    assert.deepEqual(store.stop({ project: "FGA", milestone: "M13" }), { kind: "not_tracked" });
    assert.deepEqual(store.stop({ project: "FGA ", milestone: "M12" }), { kind: "not_tracked" });
    assert.deepEqual(store.read(), before);
  });

  test("After a stop, a report adds the milestone again from scratch", () => {
    const { store } = fresh();
    store.report(report({ active_hours: 1 }), T0);
    store.report(report({ active_hours: 2, lanes: lanes({ completed: 4 }) }), T0 + 600);
    store.stop({ project: "fga", milestone: "m12" });
    const outcome = store.report(report({ active_hours: 2, lanes: lanes({ completed: 4 }) }), T0 + 620);
    assert.ok(outcome.kind === "stored" && outcome.added && outcome.sample === "stored");
    const { record, samples } = only(store);
    assert.equal(record.first_report_at, T0 + 620);
    assert.equal(record.last_move_at, T0 + 620);
    assert.equal(record.trend_from, T0 + 620);
    assert.equal(samples.length, 1);
  });
});

describe("api.md 10: retention", () => {
  test("Samples older than 14 days are deleted, and the count returned", () => {
    const { store } = fresh();
    const day = 24 * 60 * 60;
    for (let index = 0; index < 5; index += 1) {
      store.report(report({ active_hours: 1 + index }), T0 + index * day);
    }
    const now = T0 + 2 * day + RETENTION_SECONDS;
    assert.equal(store.prune(now), 2);
    assert.deepEqual(
      only(store).samples.map((sample) => sample.at),
      [T0 + 2 * day, T0 + 3 * day, T0 + 4 * day],
      "A sample exactly 14 days old stays",
    );
    assert.equal(store.prune(now), 0);
    assert.equal(store.prune(now + 0.001), 1);
  });

  test("A milestone is never removed by the clean-up, even with no samples left", () => {
    const { store } = fresh();
    store.report(report(), T0);
    store.report(report({ project: "Quiet", active_hours: 0 }), T0);
    assert.equal(store.prune(T0 + 100 * RETENTION_SECONDS), 1);
    const board = store.read();
    assert.equal(board.length, 2);
    for (const tracked of board) {
      assert.deepEqual(tracked.samples, []);
    }
  });

  test("After a clean-up, new samples still come after the ones kept", () => {
    const { store } = fresh();
    store.report(report({ active_hours: 1 }), T0);
    store.report(report({ active_hours: 2 }), T0 + RETENTION_SECONDS);
    store.prune(T0 + RETENTION_SECONDS + 1);
    store.report(report({ active_hours: 3 }), T0 + RETENTION_SECONDS + 600);
    assert.deepEqual(
      only(store).samples.map((sample) => sample.active_hours),
      [2, 3],
    );
  });
});

describe("The board's storage itself", () => {
  test("read gives each milestone its own samples, oldest first", () => {
    const { store } = fresh();
    store.report(report({ milestone: "A", active_hours: 1 }), T0);
    store.report(report({ milestone: "B", active_hours: 5 }), T0 + 1);
    store.report(report({ milestone: "A", active_hours: 2 }), T0 + 100);
    store.report(report({ milestone: "B", active_hours: 6 }), T0 + 101);
    store.report(report({ milestone: "A", active_hours: 3 }), T0 + 200);
    const byName = new Map(store.read().map((tracked) => [tracked.record.milestone, tracked.samples]));
    assert.deepEqual(
      byName.get("A")?.map((sample) => sample.active_hours),
      [1, 2, 3],
    );
    assert.deepEqual(
      byName.get("B")?.map((sample) => sample.active_hours),
      [5, 6],
    );
  });

  test("An empty board reads as no milestones", () => {
    const { store } = fresh();
    assert.deepEqual(store.read(), []);
    assert.equal(store.prune(T0), 0);
  });

  test("A second store over the same database finds the board as it was", () => {
    const { store, sql } = fresh();
    store.report(report({ needs_me: "Approve T06" }), T0);
    const before = store.read();
    const again = new BoardStore(sql);
    assert.deepEqual(again.read(), before);
  });

  test("Numbers come back exactly as they were given", () => {
    const { store } = fresh();
    const hours = 0.1 + 0.2;
    store.report(report({ active_hours: hours, cap_hours: 167.99999999999997 }), 1_794_573_043.123456);
    const { record, samples } = only(store);
    assert.equal(record.active_hours, hours);
    assert.equal(record.cap_hours, 167.99999999999997);
    assert.equal(record.updated_at, 1_794_573_043.123456);
    assert.equal(samples[0]?.at, 1_794_573_043.123456);
  });
});

describe("Tables another class made in the same storage (localswim #0137)", () => {
  test("The store's own tables and indexes are named sc2_, and nothing else", () => {
    const { sql } = fresh();
    assert.deepEqual(ownNames(sql), ["sc2_milestones", "sc2_samples", "sc2_samples_by_at", "sc2_samples_by_key", "sc2_schema"]);
    const others = sql.exec(
      "SELECT name FROM sqlite_master WHERE name NOT LIKE 'sc2\\_%' ESCAPE '\\' AND name NOT LIKE 'sqlite\\_%' ESCAPE '\\'",
    );
    assert.deepEqual(others, []);
  });

  test("Beside foreign milestones and samples tables, the store works and never reads, changes or drops them", () => {
    const database = new DatabaseSync(":memory:");
    const sql = nodeSql(database);
    plantForeignTables(sql);
    const before = foreignState(sql);
    assert.equal(before.milestones.length, 1);
    assert.equal(before.samples.length, 1);

    const store = new BoardStore(sql);
    assert.deepEqual(store.read(), [], "The foreign milestone is not on 2.0's board");
    store.report(report({ active_hours: 1 }), T0);
    const duplicate = store.report(report({ active_hours: 1 }), T0 + 30);
    assert.equal(duplicate.kind === "stored" && duplicate.sample, "duplicate");
    store.report(report({ milestone: "M13" }), T0 + 60);
    assert.deepEqual(store.stop({ project: "FGA", milestone: "M13" }), {
      kind: "stopped",
      project: "FGA",
      milestone: "M13",
    });
    store.report(report({ active_hours: 3 }), T0 + 15 * 86_400);
    assert.equal(store.prune(T0 + 15 * 86_400), 1);
    const tracked = only(store);
    assert.equal(tracked.record.milestone, "M12");
    assert.deepEqual(
      tracked.samples.map((sample) => [sample.at, sample.active_hours]),
      [[T0 + 15 * 86_400, 3]],
    );

    const again = new BoardStore(sql);
    assert.deepEqual(again.read(), store.read(), "A store made again over the same storage finds 2.0's board");
    assert.deepEqual(foreignState(sql), before, "The foreign tables, their indexes and their rows are as they were");
    assert.deepEqual(ownNames(sql), ["sc2_milestones", "sc2_samples", "sc2_samples_by_at", "sc2_samples_by_key", "sc2_schema"]);
  });
});
