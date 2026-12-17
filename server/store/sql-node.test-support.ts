// The store's Sql over node:sqlite, for the part's tests (docs/design.md section 2.5).
//
// RFC 2119 keywords; the capitals are load-bearing.
//
// It stores text the way a Durable Object's SQLite does, so that the tests see what the running service does. A
// Durable Object writes a string as its code units in UTF-8, a lone surrogate as its own three bytes, compares those
// bytes exactly, and reads them back as UTF-8 with each bad byte as U+FFFD. node:sqlite writes a lone surrogate as one
// U+FFFD instead. So this adapter MUST bind every string as those bytes and read every byte array back as text; the
// store binds no other byte arrays. durable.test.ts pins the Durable Object's side.
//
// It names no type of node:sqlite, so that it type-checks in the server's project, which has the Workers types and
// not Node's. A test passes it a DatabaseSync.
import type { Sql, SqlRow, SqlValue } from "./api.ts";

/** What node:sqlite takes as a binding and gives back as a value. */
type NodeValue = string | number | bigint | null | Uint8Array;

/** The little of node:sqlite's DatabaseSync the adapter uses. */
export interface NodeDatabase {
  exec(sql: string): void;
  prepare(sql: string): { all(...bindings: NodeValue[]): unknown[] };
}

/** A string's UTF-16 code units as UTF-8, a lone surrogate written as if it were a code point (WTF-8). */
export function durableBytes(text: string): Uint8Array {
  const bytes: number[] = [];
  for (let index = 0; index < text.length; index += 1) {
    let point = text.charCodeAt(index);
    const next = text.charCodeAt(index + 1);
    if (point >= 0xd800 && point <= 0xdbff && next >= 0xdc00 && next <= 0xdfff) {
      point = 0x10000 + ((point - 0xd800) << 10) + (next - 0xdc00);
      index += 1;
    }
    if (point < 0x80) {
      bytes.push(point);
    } else if (point < 0x800) {
      bytes.push(0xc0 | (point >> 6), 0x80 | (point & 0x3f));
    } else if (point < 0x10000) {
      bytes.push(0xe0 | (point >> 12), 0x80 | ((point >> 6) & 0x3f), 0x80 | (point & 0x3f));
    } else {
      bytes.push(
        0xf0 | (point >> 18),
        0x80 | ((point >> 12) & 0x3f),
        0x80 | ((point >> 6) & 0x3f),
        0x80 | (point & 0x3f),
      );
    }
  }
  return Uint8Array.from(bytes);
}

const decoder = new TextDecoder("utf-8");

function bind(value: SqlValue): NodeValue {
  return typeof value === "string" ? durableBytes(value) : value;
}

function read(row: unknown): SqlRow {
  const out: Record<string, SqlValue> = {};
  for (const [column, value] of Object.entries(row as Record<string, unknown>)) {
    if (value instanceof Uint8Array) {
      out[column] = decoder.decode(value);
    } else if (typeof value === "string" || typeof value === "number" || value === null) {
      out[column] = value;
    } else {
      throw new Error(`The column ${column} holds a value the store does not use.`);
    }
  }
  return out;
}

export function nodeSql(database: NodeDatabase): Sql {
  let depth = 0;
  return {
    exec(query: string, ...bindings: SqlValue[]): SqlRow[] {
      return database
        .prepare(query)
        .all(...bindings.map(bind))
        .map(read);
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
