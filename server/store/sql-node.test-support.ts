// The store's Sql over node:sqlite, for the part's tests (docs/design.md section 2.5).
//
// It names no type of node:sqlite, so that it type-checks in the server's project, which has the Workers types and
// not Node's. A test passes it a DatabaseSync.
import type { Sql, SqlRow, SqlValue } from "./api.ts";

/** The little of node:sqlite's DatabaseSync the adapter uses. */
export interface NodeDatabase {
  exec(sql: string): void;
  prepare(sql: string): { all(...bindings: SqlValue[]): unknown[] };
}

export function nodeSql(database: NodeDatabase): Sql {
  let depth = 0;
  return {
    exec(query: string, ...bindings: SqlValue[]): SqlRow[] {
      return database.prepare(query).all(...bindings) as SqlRow[];
    },
    transaction<T>(body: () => T): T {
      if (depth > 0) {
        throw new Error("A transaction is already open.");
      }
      depth += 1;
      database.exec("BEGIN");
      try {
        const result = body();
        database.exec("COMMIT");
        return result;
      } catch (error) {
        database.exec("ROLLBACK");
        throw error;
      } finally {
        depth -= 1;
      }
    },
  };
}
