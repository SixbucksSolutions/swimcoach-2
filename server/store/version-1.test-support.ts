// A board as every 2.0 build before versions left it, for the store's migration tests (docs/design.md section 2.5).
//
// The tables are written out here as main's store made them at d335e32, not taken from migrations.ts, so that a change
// to version 1's migration shows up as a board that no longer opens unchanged. The board has no `sc2_schema`, holds two
// milestones and three samples, and was written with no store running.
import type { Sql, SqlRow, SqlValue } from "./api.ts";

const TABLES = [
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
] as const;

/** The time of the board's first report. */
export const V1_T0 = 1_794_573_043.25;

const FGA = `fga${String.fromCharCode(0)}m12`;
const WREN = `wren${String.fromCharCode(0)}t01`;

/** Each row as a statement and its values, so that the key's NUL is bound, never written into the SQL. */
const ROWS: readonly (readonly [string, ...SqlValue[]])[] = [
  [
    "INSERT INTO sc2_milestones VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
    ...[FGA, "FGA", "M12", "claude", 2.5, 8, 3, 1, 1, 1, 2, "Approve the demo"],
    ...[V1_T0, V1_T0 + 1800, V1_T0 + 900, 1.75, V1_T0],
  ],
  [
    "INSERT INTO sc2_milestones VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
    ...[WREN, "Wren", "T01", "codex", 1, 4, 0, 0, 0, 2, 3, null],
    ...[V1_T0, V1_T0 + 600, V1_T0 + 600, 1, V1_T0],
  ],
  ["INSERT INTO sc2_samples VALUES (?, ?, ?, ?, ?, ?, ?)", 1, FGA, V1_T0, 1.5, 2, 8, 1],
  ["INSERT INTO sc2_samples VALUES (?, ?, ?, ?, ?, ?, ?)", 2, FGA, V1_T0 + 1800, 2.5, 3, 8, 1],
  ["INSERT INTO sc2_samples VALUES (?, ?, ?, ?, ?, ?, ?)", 3, WREN, V1_T0 + 600, 1, 5, 5, 0],
];

/** Makes a version-1 board with its rows, in one transaction, with no store. */
export function plantVersionOne(sql: Sql): void {
  sql.transaction(() => {
    for (const statement of TABLES) {
      sql.exec(statement);
    }
    for (const [statement, ...values] of ROWS) {
      sql.exec(statement, ...values);
    }
  });
}

export interface StoreState {
  /** How each of the store's tables and indexes is made, as SQLite keeps it. */
  readonly schema: SqlRow[];
  readonly milestones: SqlRow[];
  readonly samples: SqlRow[];
}

/** Everything in the store's two tables, and how they are made, to compare before and after a migration. */
export function storeState(sql: Sql): StoreState {
  return {
    schema: sql.exec(
      "SELECT type, name, tbl_name, sql FROM sqlite_master WHERE name IN " +
        "('sc2_milestones', 'sc2_samples', 'sc2_samples_by_key', 'sc2_samples_by_at') ORDER BY name",
    ),
    milestones: sql.exec("SELECT * FROM sc2_milestones ORDER BY key"),
    samples: sql.exec("SELECT * FROM sc2_samples ORDER BY id"),
  };
}
