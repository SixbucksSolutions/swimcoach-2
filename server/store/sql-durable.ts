// The store's Sql over a Durable Object's SQLite storage (docs/design.md section 2.5).
//
// The object's class is declared with `"storage": "sqlite"` through `exports`, and needs no Wrangler migration: the
// store makes its own tables when they are missing, and migrates them itself (migrations.ts).
import type { Sql, SqlRow, SqlValue } from "./api.ts";

/** The little of DurableObjectStorage the adapter uses. */
export type DurableSqlStorage = Pick<DurableObjectStorage, "sql" | "transactionSync">;

export function durableSql(storage: DurableSqlStorage): Sql {
  return {
    exec(query: string, ...bindings: SqlValue[]): SqlRow[] {
      return storage.sql.exec<Record<string, SqlValue>>(query, ...bindings).toArray();
    },
    transaction<T>(body: () => T): T {
      return storage.transactionSync(body);
    },
  };
}
