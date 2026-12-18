// A Worker made only for the store's own test, durable.test.ts: a Board Durable Object that holds a BoardStore over
// its own SQLite storage, as the api part's Board does, and a route that calls it. It is never deployed.
import { DurableObject } from "cloudflare:workers";
import type { Report, StopRequest } from "../../../shared/contract.ts";
import type { TrackedMilestone } from "../../records.ts";
import type { ReportOutcome, StopOutcome } from "../api.ts";
import { BoardStore } from "../api.ts";
import type { ForeignState } from "../foreign-tables.test-support.ts";
import { foreignState, ownNames, plantForeignTables } from "../foreign-tables.test-support.ts";
import { durableSql } from "../sql-durable.ts";

interface ProofEnv {
  readonly BOARD: DurableObjectNamespace<Board>;
}

/**
 * The test's calls, one per request: the store's four methods, a transaction that fails part way, and the foreign
 * tables of foreign-tables.test-support.ts. `object` names the object, "swimcoach-store-proof" when left out.
 */
export type ProofCall = { readonly object?: string } & (
  | { readonly method: "report"; readonly report: Report; readonly at: number }
  | { readonly method: "stop"; readonly request: StopRequest }
  | { readonly method: "read" }
  | { readonly method: "prune"; readonly now: number }
  | { readonly method: "failPartWay" }
  | { readonly method: "tables" }
  | { readonly method: "plant" }
  | { readonly method: "foreign" }
  | { readonly method: "own" }
);

export class Board extends DurableObject<ProofEnv> {
  #made: BoardStore | undefined;

  /**
   * Made at the first call that needs it, not in the constructor as the api part's Board makes it, so that `plant` can
   * put the foreign tables in a new object before the store first runs there.
   */
  get #store(): BoardStore {
    this.#made ??= new BoardStore(durableSql(this.ctx.storage));
    return this.#made;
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
    void this.#store;
    const sql = durableSql(this.ctx.storage);
    try {
      sql.transaction(() => {
        sql.exec(
          "INSERT INTO sc2_samples (key, at, active_hours, finished, total, needs_terry) VALUES (?, ?, ?, ?, ?, ?)",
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

  /** Makes the foreign tables in this object. The store MUST NOT have run here yet. */
  plant(): string {
    if (this.#made !== undefined) {
      return "The store has already run in this object.";
    }
    plantForeignTables(durableSql(this.ctx.storage));
    return "Planted";
  }

  /** What the foreign tables hold, and how they are made. */
  foreign(): ForeignState {
    return foreignState(durableSql(this.ctx.storage));
  }

  /** The store's own tables and indexes, made first if they are not yet. */
  own(): string[] {
    void this.#store;
    return ownNames(durableSql(this.ctx.storage));
  }

  /** The names of the object's own tables, those the store made. */
  tables(): string[] {
    void this.#store;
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
    case "plant":
      return board.plant();
    case "foreign":
      return board.foreign();
    case "own":
      return board.own();
  }
}

export default {
  async fetch(request: Request, env: ProofEnv): Promise<Response> {
    const body = (await request.json()) as ProofCall;
    const board = env.BOARD.get(env.BOARD.idFromName(body.object ?? "swimcoach-store-proof"));
    return Response.json(await call(board, body));
  },
} satisfies ExportedHandler<ProofEnv>;
