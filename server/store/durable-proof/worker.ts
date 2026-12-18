// A Worker made only for the store's own test, durable.test.ts: a Board Durable Object that holds a BoardStore over
// its own SQLite storage, as the api part's Board does, and a route that calls it. It is never deployed.
import { DurableObject } from "cloudflare:workers";
import type { Report, StateBody, StopRequest } from "../../../shared/contract.ts";
import type { TrackedMilestone } from "../../records.ts";
import type { ReportOutcome, StopOutcome } from "../api.ts";
import { BoardStore } from "../api.ts";
import type { ForeignState } from "../foreign-tables.test-support.ts";
import { foreignState, ownNames, plantForeignTables } from "../foreign-tables.test-support.ts";
import { versionOf } from "../migrations.ts";
import { durableSql } from "../sql-durable.ts";
import type { Env } from "../../worker/api.ts";
import { Board as WorkerBoard } from "../../worker/index.ts";
import type { StoreState } from "../version-1.test-support.ts";
import { plantVersionOne, storeState } from "../version-1.test-support.ts";

interface ProofEnv {
  readonly BOARD: DurableObjectNamespace<Board>;
  readonly REAL: DurableObjectNamespace<RealBoard>;
}

/** The one object of RealBoard the test uses. */
const REAL_OBJECT = "swimcoach-store-proof-real";

/**
 * The test's calls, one per request: the store's four methods, a transaction that fails part way, the foreign tables
 * of foreign-tables.test-support.ts, and the version-1 board of version-1.test-support.ts. `object` names the object,
 * "swimcoach-store-proof" when left out. Every call but `plant`, `plantV1`, `foreign` and `stored` opens the store
 * first.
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
  | { readonly method: "plantV1" }
  | { readonly method: "stored" }
  | { readonly method: "opened" }
  | { readonly method: "realState"; readonly now: number }
  | { readonly method: "realStored" }
);

/** What `stored` answers: the store's tables and rows, and the board's version. */
export interface Stored extends StoreState {
  readonly version: number;
}

/** The calls that find the store's tables as they are, without opening it. */
const UNOPENED: ReadonlySet<ProofCall["method"]> = new Set([
  "plant",
  "plantV1",
  "foreign",
  "stored",
  "realState",
  "realStored",
]);

/**
 * The api part's own Board, its constructor unchanged, in an object that already holds a version-1 board with rows
 * when that constructor first runs: so the store the real Board opens is the one that migrates it.
 */
export class RealBoard extends WorkerBoard {
  constructor(ctx: DurableObjectState, env: Env) {
    // Only before the real constructor's first run in this object: once the store has run, its tables are there.
    const sql = durableSql(ctx.storage);
    if (ownNames(sql).length === 0) {
      plantVersionOne(sql);
    }
    super(ctx, env);
  }

  /** The store's tables and rows, and the board's version, as the real Board left them. */
  stored(): Stored {
    const sql = durableSql(this.ctx.storage);
    return { ...storeState(sql), version: versionOf(sql) };
  }
}

export class Board extends DurableObject<ProofEnv> {
  #made: BoardStore | undefined;
  /** The board's version when this object's store opened. */
  #openedAt: number | undefined;

  /**
   * Opens the store inside blockConcurrencyWhile, as the api part's Board does in its constructor, at the first call
   * that needs it, so that `plant` and `plantV1` can make tables in a new object before the store first runs there.
   */
  async open(): Promise<void> {
    if (this.#made !== undefined) {
      return;
    }
    await this.ctx.blockConcurrencyWhile(async () => {
      const sql = durableSql(this.ctx.storage);
      this.#openedAt = versionOf(sql);
      this.#made = new BoardStore(sql);
    });
  }

  get #store(): BoardStore {
    if (this.#made === undefined) {
      throw new Error("The store is not open.");
    }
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

  /** Makes a version-1 board with its rows in this object, as a build before versions left it. */
  plantV1(): string {
    if (this.#made !== undefined) {
      return "The store has already run in this object.";
    }
    plantVersionOne(durableSql(this.ctx.storage));
    return "Planted";
  }

  /** The store's tables and rows, and the board's version, read without opening the store. */
  stored(): Stored {
    const sql = durableSql(this.ctx.storage);
    return { ...storeState(sql), version: versionOf(sql) };
  }

  /** The board's version when the store opened in this object: the latest means the open ran no migration. */
  opened(): number | null {
    return this.#openedAt ?? null;
  }

  /** What the foreign tables hold, and how they are made. */
  foreign(): ForeignState {
    return foreignState(durableSql(this.ctx.storage));
  }

  /** The store's own tables and indexes, made first if they are not yet. */
  own(): string[] {
    return ownNames(durableSql(this.ctx.storage));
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
    case "plant":
      return board.plant();
    case "foreign":
      return board.foreign();
    case "own":
      return board.own();
    case "plantV1":
      return board.plantV1();
    case "stored":
      return board.stored();
    case "opened":
      return board.opened();
    case "realState":
    case "realStored":
      throw new Error("RealBoard's calls go to env.REAL.");
  }
}

async function callReal(real: DurableObjectStub<RealBoard>, body: ProofCall): Promise<unknown> {
  if (body.method === "realState") {
    return (await real.state(body.now)) as unknown as StateBody;
  }
  return real.stored();
}

export default {
  async fetch(request: Request, env: ProofEnv): Promise<Response> {
    const body = (await request.json()) as ProofCall;
    if (body.method === "realState" || body.method === "realStored") {
      return Response.json(await callReal(env.REAL.get(env.REAL.idFromName(REAL_OBJECT)), body));
    }
    const board = env.BOARD.get(env.BOARD.idFromName(body.object ?? "swimcoach-store-proof"));
    if (!UNOPENED.has(body.method)) {
      await board.open();
    }
    return Response.json(await call(board, body));
  },
} satisfies ExportedHandler<ProofEnv>;
