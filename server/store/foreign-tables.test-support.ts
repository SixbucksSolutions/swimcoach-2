// Tables another class made in 2.0's storage, for the store's tests (docs/design.md section 2.5).
//
// RFC 2119 keywords; the capitals are load-bearing.
//
// For a moment after a deploy, another version's class can still run in 2.0's Durable Object and make tables of its
// own there (localswim #0137). These stand for them: they have the plain names the store once used, `milestones` and
// `samples`, other columns, a row each, and indexes under the names of the store's old ones. They are made up here
// and copy no other code's tables. The store MUST work beside them, and MUST NOT read, change or drop them.
import type { Sql, SqlRow } from "./api.ts";

const PLANT = [
  "CREATE TABLE milestones (key TEXT PRIMARY KEY NOT NULL, project TEXT NOT NULL, snapshot TEXT NOT NULL, updated_at REAL NOT NULL)",
  "CREATE TABLE samples (key TEXT NOT NULL, ts REAL NOT NULL, work REAL NOT NULL, done INTEGER NOT NULL, total INTEGER NOT NULL)",
  "CREATE INDEX samples_by_key ON samples (key, ts)",
  "CREATE INDEX samples_by_at ON samples (ts)",
  "INSERT INTO milestones (key, project, snapshot, updated_at) VALUES ('fga/m12', 'FGA', '{\"cards\":3}', 1794573000)",
  "INSERT INTO samples (key, ts, work, done, total) VALUES ('fga/m12', 1794573000, 1.5, 2, 8)",
] as const;

/** Makes the foreign tables and their rows, in one transaction, before the store is made. */
export function plantForeignTables(sql: Sql): void {
  sql.transaction(() => {
    for (const statement of PLANT) {
      sql.exec(statement);
    }
  });
}

export interface ForeignState {
  /** Every table and index in the storage but the store's own (`sc2_`) and the platform's (`_` and `sqlite_`). */
  readonly schema: SqlRow[];
  readonly milestones: SqlRow[];
  readonly samples: SqlRow[];
}

/** What the foreign tables hold, and how they are made, to compare before and after the store has run. */
export function foreignState(sql: Sql): ForeignState {
  return {
    schema: sql.exec(
      "SELECT type, name, tbl_name, sql FROM sqlite_master WHERE name NOT LIKE 'sc2\\_%' ESCAPE '\\' " +
        "AND name NOT LIKE '\\_%' ESCAPE '\\' AND name NOT LIKE 'sqlite\\_%' ESCAPE '\\' ORDER BY name",
    ),
    milestones: sql.exec("SELECT * FROM milestones ORDER BY key"),
    samples: sql.exec("SELECT * FROM samples ORDER BY key, ts"),
  };
}

/** The names of the store's own tables and indexes, as SQLite lists them. */
export function ownNames(sql: Sql): string[] {
  return sql
    .exec("SELECT name FROM sqlite_master WHERE name LIKE 'sc2\\_%' ESCAPE '\\' ORDER BY name")
    .map((row) => String(row["name"]));
}
