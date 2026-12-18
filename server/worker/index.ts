// The Worker's entry (docs/design.md section 2.6): fetch builds Deps once per isolate and calls handle, and Board is
// the Durable Object that holds the board. RFC 2119 keywords; the capitals are load-bearing.
//
// Board MUST be declared as wrangler.jsonc declares it, through `exports` with SQLite storage; the store makes its
// own tables. 2.0 uses one object of it, BOARD_OBJECT.
import { DurableObject } from "cloudflare:workers";
import type { Report, StateBody, StopRequest } from "../../shared/contract.ts";
import { createAccessCheck } from "../access/api.ts";
import { buildState } from "../metrics/api.ts";
import type { ReportOutcome, StopOutcome } from "../store/api.ts";
import { BoardStore } from "../store/api.ts";
import { durableSql } from "../store/sql-durable.ts";
import type { BoardPort, Deps, Env } from "./api.ts";
import { BOARD_OBJECT, handle } from "./api.ts";
import { testClockOn } from "./handle.ts";

/** The time between two clean-ups of old samples (concept.md 6.4, api.md 10). */
const DAY_MS = 24 * 60 * 60 * 1000;

function realNow(): number {
  return Date.now() / 1000;
}

export class Board extends DurableObject<Env> {
  #store!: BoardStore;

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    void ctx.blockConcurrencyWhile(async () => {
      // The store migrates the board's tables as it opens, before any request reaches the object (design.md 2.5).
      this.#store = new BoardStore(durableSql(ctx.storage));
      if ((await ctx.storage.getAlarm()) === null) {
        await ctx.storage.setAlarm(Date.now() + DAY_MS);
      }
    });
  }

  report(report: Report, at: number): ReportOutcome {
    return this.#store.report(report, at);
  }

  stop(request: StopRequest): StopOutcome {
    return this.#store.stop(request);
  }

  state(now: number): StateBody {
    return buildState(this.#store.read(), now);
  }

  /** Deletes the samples over 14 days old, on the real clock, and comes back a day later (api.md 10). */
  override async alarm(): Promise<void> {
    this.#store.prune(realNow());
    await this.ctx.storage.setAlarm(Date.now() + DAY_MS);
  }
}

/** The board as the pipeline sees it: the one object's RPC methods. */
function boardPort(env: Env): BoardPort {
  const namespace = env.BOARD as unknown as DurableObjectNamespace<Board>;
  const stub = (): DurableObjectStub<Board> => namespace.get(namespace.idFromName(BOARD_OBJECT));
  return {
    async report(report: Report, at: number): Promise<ReportOutcome> {
      return (await stub().report(report, at)) as ReportOutcome;
    },
    async stop(request: StopRequest): Promise<StopOutcome> {
      return (await stub().stop(request)) as StopOutcome;
    },
    async state(now: number): Promise<StateBody> {
      // RPC's types widen the spark's [time, RTR] pairs to number arrays; the values are the object's own.
      return (await stub().state(now)) as unknown as StateBody;
    },
  };
}

function depsOf(env: Env): Deps {
  return {
    access: createAccessCheck(
      { teamDomain: env.ACCESS_TEAM_DOMAIN, aud: env.ACCESS_AUD },
      (url: string) => fetch(url),
    ),
    board: boardPort(env),
    assets: (request: Request) => env.ASSETS.fetch(request),
    testClock: testClockOn(env.SWIMCOACH_TEST_CLOCK),
    now: realNow,
  };
}

/** Built at the isolate's first request, and kept: the access check holds the team's keys between requests. */
let deps: Deps | undefined;

export default {
  fetch(request: Request, env: Env): Promise<Response> {
    deps ??= depsOf(env);
    return handle(request, deps);
  },
} satisfies ExportedHandler<Env>;
