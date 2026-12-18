// server/store/api.ts — face of `store`, the board's storage (docs/design.md 2.5). The little of SQLite it needs, and
// the store, whose report and stop each say what they did.
import type { Report, SampleResult, StopRequest } from "../../shared/contract.ts";
import type { TrackedMilestone } from "../records.ts";

export type SqlValue = string | number | null;
export type SqlRow = { readonly [column: string]: SqlValue };

/** The little of SQLite the store needs. The Durable Object's storage and node:sqlite each get an adapter. */
export interface Sql {
  exec(query: string, ...bindings: SqlValue[]): SqlRow[];
  /** Runs `body` as one transaction: all of it or none of it. */
  transaction<T>(body: () => T): T;
}

export type ReportOutcome =
  | {
      readonly kind: "stored";
      readonly project: string;
      readonly milestone: string;
      readonly received_at: number;
      readonly added: boolean;
      readonly sample: SampleResult;
    }
  | { readonly kind: "clock_went_backward" };

export type StopOutcome =
  | { readonly kind: "stopped"; readonly project: string; readonly milestone: string }
  | { readonly kind: "not_tracked" };

/** The board's storage, its body in board-store.ts. */
export { BoardStore } from "./board-store.ts";
