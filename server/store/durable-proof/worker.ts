// A Worker made only for the store's own test, durable.test.ts: a Board Durable Object that holds a BoardStore over
// its own SQLite storage, as the api part's Board does, and a route that calls it. It is never deployed.
import { DurableObject } from "cloudflare:workers";
import type { Report, StopRequest } from "../../../shared/contract.ts";
import type { TrackedMilestone } from "../../records.ts";
import type { ReportOutcome, StopOutcome } from "../api.ts";
import { BoardStore } from "../api.ts";
import { durableSql } from "../sql-durable.ts";

interface ProofEnv {
  readonly BOARD: DurableObjectNamespace<Board>;
}

/** The test's calls, one per request: the store's four methods, and a transaction that fails part way. */
export type ProofCall =
  | { readonly method: "report"; readonly report: Report; readonly at: number }
  | { readonly method: "stop"; readonly request: StopRequest }
  | { readonly method: "read" }
  | { readonly method: "prune"; readonly now: number }
  | { readonly method: "failPartWay" }
  | { readonly method: "tables" };

export class Board extends DurableObject<ProofEnv> {
  readonly #store: BoardStore;

  constructor(ctx: DurableObjectState, env: ProofEnv) {
    super(ctx, env);
    this.#store = new BoardStore(durableSql(ctx.storage));
  }

  report(report: Report, at: number): ReportOutcome {
    return this.#store.report(report, at);
  }

  stop(request: StopRequest): StopOutcome {
    return this.#store.stop(request);
  }

  read(): TrackedMilestone[] {
    return this.#store.read();
  }

  prune(now: number): number {
    return this.#store.prune(now);
  }

  /** Writes a sample row inside the adapter's transaction, then throws: the row MUST NOT stay. */
  failPartWay(): string {
    const sql = durableSql(this.ctx.storage);
    try {
      sql.transaction(() => {
        sql.exec(
          "INSERT INTO samples (key, at, active_hours, finished, total, needs_terry) VALUES (?, ?, ?, ?, ?, ?)",
          "\"half\"",
          1,
          1,
          1,
          1,
          0,
        );
        throw new Error("Part way");
      });
    } catch (error) {
      return error instanceof Error ? error.message : "Unknown";
    }
    return "No error";
  }

  /** The names of the object's own tables, those the store made. */
  tables(): string[] {
    return this.ctx.storage.sql
      .exec<{ name: string }>(
        "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE '\\_cf\\_%' ESCAPE '\\' ORDER BY name",
      )
      .toArray()
      .map((row) => row.name);
  }
}

async function call(board: DurableObjectStub<Board>, body: ProofCall): Promise<unknown> {
  switch (body.method) {
    case "report":
      return board.report(body.report, body.at);
    case "stop":
      return board.stop(body.request);
    case "read":
      return board.read();
    case "prune":
      return board.prune(body.now);
    case "failPartWay":
      return board.failPartWay();
    case "tables":
      return board.tables();
  }
}

export default {
  async fetch(request: Request, env: ProofEnv): Promise<Response> {
    const board = env.BOARD.get(env.BOARD.idFromName("swimcoach-store-proof"));
    const body = (await request.json()) as ProofCall;
    return Response.json(await call(board, body));
  },
} satisfies ExportedHandler<ProofEnv>;
