// The store's tables, version by version (docs/design.md section 2.5). RFC 2119 keywords; the capitals are
// load-bearing.
//
// The board's tables are at one version, kept in the one row of `sc2_schema`. `migrate` brings them to LATEST_VERSION
// when the store opens: it runs each later version's migration once, in order, and writes the new version, all in one
// transaction. At LATEST_VERSION it runs nothing.
//
// - A migration, once merged, MUST NOT change: a board that has run it never runs it again. A change to the tables is
//   a new migration at the end of MIGRATIONS, written as SQL of its own, never worked out from LANE_KEYS or from the
//   columns the store's queries name today.
// - Version 1 is the tables every 2.0 board had before versions existed (localswim #0137's `sc2_` tables), as their
//   own `CREATE ... IF NOT EXISTS` statements. So a board with those tables and no `sc2_schema` is a version-1 board:
//   version 1's migration leaves its tables and rows as they are, and only its version is written. A later migration
//   MAY assume the tables of the version before it, and need not say IF NOT EXISTS.
// - Every table and index a migration makes MUST have a name that starts with `sc2_`. No migration and nothing here
//   MAY read, change or drop any other; `sqlite_master` is read only for the name `sc2_schema`.
// - A board at a version newer than this build knows is never migrated down and never used: opening it throws, and
//   nothing is written.
// - For up to a minute after a deploy, the previous build still runs in the object beside this one (1.0's
//   docs/planning/2.0-questions.md, item 23): an instance it opened before the migration keeps running its own
//   queries on the migrated tables. So a migration SHOULD leave the previous build's queries working: it adds tables,
//   or columns with a default, and MUST NOT rename or drop a table or column in the same release that stops using it.
//   A rename or drop waits for a later release, once no build that reads the old name can run.
// - A rollback past a migration makes every open throw, so the board answers no request until the newer build is back.
//   Before a deploy that adds a migration, the rollback plan MUST say so.
import type { Sql } from "./api.ts";

/** MIGRATIONS[n - 1] takes the tables from version n - 1 to version n. */
export const MIGRATIONS: readonly (readonly string[])[] = [
  // Version 1: the tables of localswim #0137, as T02-S03's store made them.
  [
    `CREATE TABLE IF NOT EXISTS sc2_milestones (
    key TEXT PRIMARY KEY NOT NULL,
    project TEXT NOT NULL,
    milestone TEXT NOT NULL,
    agent TEXT NOT NULL,
    active_hours REAL NOT NULL,
    cap_hours REAL NOT NULL,
    ready_for_work INTEGER NOT NULL,
    in_progress INTEGER NOT NULL,
    needs_terry INTEGER NOT NULL,
    ready_for_review INTEGER NOT NULL,
    completed INTEGER NOT NULL,
    needs_me TEXT,
    first_report_at REAL NOT NULL,
    updated_at REAL NOT NULL,
    last_move_at REAL NOT NULL,
    move_hours REAL NOT NULL,
    trend_from REAL NOT NULL
  )`,
    `CREATE TABLE IF NOT EXISTS sc2_samples (
    id INTEGER PRIMARY KEY,
    key TEXT NOT NULL,
    at REAL NOT NULL,
    active_hours REAL NOT NULL,
    finished INTEGER NOT NULL,
    total INTEGER NOT NULL,
    needs_terry INTEGER NOT NULL
  )`,
    "CREATE INDEX IF NOT EXISTS sc2_samples_by_key ON sc2_samples (key, id)",
    "CREATE INDEX IF NOT EXISTS sc2_samples_by_at ON sc2_samples (at)",
  ],
];

/** The version this build's queries are written for. */
export const LATEST_VERSION = MIGRATIONS.length;

const SCHEMA_TABLE = "CREATE TABLE sc2_schema (version INTEGER NOT NULL)";

/** The board's version: 0 when it has no `sc2_schema`, which a new board and a version-1 board both lack. */
export function versionOf(sql: Sql): number {
  const found = sql.exec("SELECT count(*) AS n FROM sqlite_master WHERE type = 'table' AND name = 'sc2_schema'")[0];
  if (found?.n !== 1) {
    return 0;
  }
  const rows = sql.exec("SELECT version FROM sc2_schema");
  const version = rows[0]?.version;
  if (rows.length !== 1 || typeof version !== "number" || !Number.isInteger(version) || version < 1) {
    throw new Error("The board's sc2_schema does not hold one version.");
  }
  return version;
}

/**
 * Brings the board's tables to the last version of `migrations`, MIGRATIONS unless a test gives others, as one
 * transaction. Returns the version the board was at.
 */
export function migrate(sql: Sql, migrations: readonly (readonly string[])[] = MIGRATIONS): number {
  const latest = migrations.length;
  return sql.transaction(() => {
    const from = versionOf(sql);
    if (from > latest) {
      throw new Error(
        `The board's tables are at version ${String(from)}, and this build knows only up to ${String(latest)}.`,
      );
    }
    if (from === latest) {
      return from;
    }
    for (const statements of migrations.slice(from)) {
      for (const statement of statements) {
        sql.exec(statement);
      }
    }
    if (from === 0) {
      sql.exec(SCHEMA_TABLE);
      sql.exec("INSERT INTO sc2_schema (version) VALUES (?)", latest);
    } else {
      sql.exec("UPDATE sc2_schema SET version = ?", latest);
    }
    return from;
  });
}
