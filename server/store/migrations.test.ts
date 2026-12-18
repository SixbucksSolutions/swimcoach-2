// The store's versions and migrations (docs/design.md section 2.5), over node:sqlite.
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { describe, test } from "node:test";
import type { Report } from "../../shared/contract.ts";
import type { Sql, SqlValue } from "./api.ts";
import { BoardStore } from "./api.ts";
import { foreignState, ownNames, plantForeignTables } from "./foreign-tables.test-support.ts";
import { LATEST_VERSION, MIGRATIONS, migrate, versionOf } from "./migrations.ts";
import { nodeSql } from "./sql-node.test-support.ts";
import { plantVersionOne, storeState, V1_T0 } from "./version-1.test-support.ts";

/** Every statement the store runs, in order, beside the database it runs them on. */
function spied(): { readonly sql: Sql; readonly ran: string[] } {
  const inner = nodeSql(new DatabaseSync(":memory:"));
  const ran: string[] = [];
  return {
    ran,
    sql: {
      exec(query: string, ...bindings: SqlValue[]) {
        ran.push(query);
        return inner.exec(query, ...bindings);
      },
      transaction: (body) => inner.transaction(body),
    },
  };
}

/** Whether a statement only reads. */
function reads(query: string): boolean {
  return /^SELECT /u.test(query);
}

const OWN = ["sc2_milestones", "sc2_samples", "sc2_samples_by_at", "sc2_samples_by_key", "sc2_schema"];

/** Two later versions made up for the test: the second reads the column the first adds, so they run only in order. */
const LATER: readonly (readonly string[])[] = [
  ...MIGRATIONS,
  ["ALTER TABLE sc2_milestones ADD COLUMN sc2_test_count INTEGER NOT NULL DEFAULT 0"],
  ["UPDATE sc2_milestones SET sc2_test_count = completed + 10"],
];

const REPORT: Report = {
  agent: "codex",
  project: "FGA",
  milestone: "M12",
  active_hours: 3,
  cap_hours: 8,
  lanes: { ready_for_work: 2, in_progress: 1, needs_terry: 1, ready_for_review: 2, completed: 2 },
};

describe("The store's versions", () => {
  test("This build's version is 1, today's sc2_ tables", () => {
    assert.equal(LATEST_VERSION, 1);
  });

  test("A new board is made at the latest version, and sc2_schema is the one name the version adds", () => {
    const { sql } = spied();
    assert.equal(versionOf(sql), 0);
    new BoardStore(sql);
    assert.equal(versionOf(sql), LATEST_VERSION);
    assert.deepEqual(ownNames(sql), OWN);
    assert.deepEqual(sql.exec("SELECT version FROM sc2_schema"), [{ version: 1 }]);
  });

  test("A version-1 board with rows and no sc2_schema opens unchanged, and is never rebuilt", () => {
    const { sql, ran } = spied();
    plantVersionOne(sql);
    const before = storeState(sql);
    assert.equal(before.milestones.length, 2);
    assert.equal(before.samples.length, 3);
    ran.length = 0;

    const store = new BoardStore(sql);
    assert.deepEqual(storeState(sql), before, "The tables, their indexes and their rows are as they were");
    assert.equal(versionOf(sql), 1);
    assert.deepEqual(ownNames(sql), OWN);
    assert.ok(
      ran.every((query) => !/^\s*(?:DROP|DELETE|ALTER|UPDATE|INSERT INTO sc2_(?!schema))/u.test(query)),
      ran.join("\n"),
    );

    const board = store.read().sort((a, b) => a.record.project.localeCompare(b.record.project));
    assert.deepEqual(
      board.map((tracked) => [tracked.record.project, tracked.record.lanes, tracked.samples.length]),
      [
        ["FGA", { ready_for_work: 3, in_progress: 1, needs_terry: 1, ready_for_review: 1, completed: 2 }, 2],
        ["Wren", { ready_for_work: 0, in_progress: 0, needs_terry: 0, ready_for_review: 2, completed: 3 }, 1],
      ],
    );
    assert.equal(board[0]?.record.needs_me, "Approve the demo");
    assert.equal(board[0]?.record.move_hours, 1.75);
    assert.deepEqual(board[0]?.samples[1], { at: V1_T0 + 1800, active_hours: 2.5, finished: 3, total: 8, needs_terry: 1 });

    const outcome = store.report(REPORT, V1_T0 + 3600);
    assert.deepEqual(outcome, {
      kind: "stored",
      project: "FGA",
      milestone: "M12",
      received_at: V1_T0 + 3600,
      added: false,
      sample: "stored",
    });
    assert.equal(store.read().find((tracked) => tracked.record.project === "FGA")?.samples.length, 3);
  });

  test("A second open at the latest version runs nothing: it only reads", () => {
    const { sql, ran } = spied();
    new BoardStore(sql).report(REPORT, V1_T0);
    const before = storeState(sql);
    ran.length = 0;
    new BoardStore(sql);
    assert.ok(ran.length > 0 && ran.every(reads), ran.join("\n"));
    assert.deepEqual(storeState(sql), before);
  });

  test("Later versions run once each, in order, and keep the board's rows", () => {
    const { sql, ran } = spied();
    plantVersionOne(sql);
    new BoardStore(sql);
    const before = storeState(sql);
    ran.length = 0;

    assert.equal(migrate(sql, LATER), 1);
    assert.equal(versionOf(sql), 3);
    for (const statement of [LATER[1]?.[0], LATER[2]?.[0]]) {
      assert.equal(ran.filter((query) => query === statement).length, 1, statement);
    }
    assert.ok(ran.indexOf(LATER[1]?.[0] ?? "") < ran.indexOf(LATER[2]?.[0] ?? ""));
    assert.deepEqual(
      sql.exec("SELECT project, completed, sc2_test_count FROM sc2_milestones ORDER BY key"),
      [
        { project: "FGA", completed: 2, sc2_test_count: 12 },
        { project: "Wren", completed: 3, sc2_test_count: 13 },
      ],
    );
    assert.deepEqual(storeState(sql).samples, before.samples);

    ran.length = 0;
    assert.equal(migrate(sql, LATER), 3);
    assert.ok(ran.every(reads), ran.join("\n"));
  });

  test("A board with no sc2_schema is taken through every version from 1", () => {
    const { sql } = spied();
    plantVersionOne(sql);
    assert.equal(migrate(sql, LATER), 0);
    assert.equal(versionOf(sql), 3);
    assert.equal(sql.exec("SELECT count(*) AS n FROM sc2_milestones")[0]?.n, 2);
  });

  test("A migration that fails part way changes nothing, the version included", () => {
    const { sql } = spied();
    plantVersionOne(sql);
    new BoardStore(sql);
    const before = storeState(sql);
    const failing = [...MIGRATIONS, ["ALTER TABLE sc2_milestones ADD COLUMN sc2_half INTEGER", "INSERT INTO sc2_none VALUES (1)"]];
    assert.throws(() => migrate(sql, failing), /sc2_none/u);
    assert.equal(versionOf(sql), 1);
    assert.deepEqual(storeState(sql), before);
  });

  test("A board newer than this build is never opened, migrated down or written", () => {
    const { sql, ran } = spied();
    plantVersionOne(sql);
    migrate(sql, LATER);
    const before = storeState(sql);
    ran.length = 0;
    assert.throws(() => new BoardStore(sql), /at version 3, and this build knows only up to 1/u);
    assert.ok(ran.every(reads), ran.join("\n"));
    assert.deepEqual(storeState(sql), before);
    assert.equal(versionOf(sql), 3);
  });

  test("An sc2_schema that does not hold one version is refused", () => {
    const { sql } = spied();
    new BoardStore(sql);
    sql.exec("INSERT INTO sc2_schema (version) VALUES (2)");
    assert.throws(() => new BoardStore(sql), /does not hold one version/u);
  });

  test("Beside another class's tables, the migration never reads, changes or drops them", () => {
    const { sql, ran } = spied();
    plantForeignTables(sql);
    plantVersionOne(sql);
    const before = foreignState(sql);
    ran.length = 0;
    migrate(sql, LATER);
    const migrated = [...ran];
    assert.deepEqual(foreignState(sql), before);
    assert.ok(
      migrated.every((query) => !/\b(?:milestones|samples|samples_by_key|samples_by_at)\b/u.test(query)),
      migrated.join("\n"),
    );
  });
});
