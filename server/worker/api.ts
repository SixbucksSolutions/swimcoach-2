// server/worker/api.ts — face of `api`, the Worker (docs/design.md 2.6). DurableObjectNamespace and Fetcher are the
// Workers types' globals in server/.
import type { Report, StateBody, StopRequest } from "../../shared/contract.ts";
import type { AccessCheck } from "../access/api.ts";
import type { ReportOutcome, StopOutcome } from "../store/api.ts";
import { handleRequest } from "./handle.ts";

/** The Worker's bindings and settings. The production configuration MUST NOT define SWIMCOACH_TEST_CLOCK. */
export interface Env {
  readonly BOARD: DurableObjectNamespace;
  readonly ASSETS: Fetcher;
  readonly ACCESS_TEAM_DOMAIN?: string;
  readonly ACCESS_AUD?: string;
  readonly SWIMCOACH_TEST_CLOCK?: string;
}

/**
 * The one object of the Board class that 2.0 uses: a name of 2.0's own, so it starts empty and 1.0's stays as it was
 * (plan section 4).
 */
export const BOARD_OBJECT = "swimcoach-2.0-board";

/** What the request pipeline asks of the board. The Durable Object's methods, and a fake in tests. */
export interface BoardPort {
  report(report: Report, at: number): Promise<ReportOutcome>;
  stop(request: StopRequest): Promise<StopOutcome>;
  state(now: number): Promise<StateBody>;
}

export interface Deps {
  readonly access: AccessCheck;
  readonly board: BoardPort;
  /** Answers a GET of a page file from the built page. */
  readonly assets: (request: Request) => Promise<Response>;
  /** True only when SWIMCOACH_TEST_CLOCK is exactly TEST_CLOCK_ON of shared/contract.ts. */
  readonly testClock: boolean;
  /** The real clock, in epoch seconds. */
  readonly now: () => number;
}

/**
 * Every request, in the order of api.md 4.2. Never throws: anything unexpected is 500 internal, with nothing changed.
 */
export const handle: (request: Request, deps: Deps) => Promise<Response> = handleRequest;
