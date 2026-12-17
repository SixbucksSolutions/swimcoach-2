// Throwaway stand-in for the swap proof (localswim #0119, E2.0-T01-S04).
//
// It is deployed over the test Worker `swimcoach-test` and then rolled back. It MUST NOT be
// deployed to the production Worker `swimcoach`, and no part of swimcoach 2.0 is built on it.
//
// What it shows:
// - It exports a Durable Object class named `Board`, and its config repeats 1.0's live `exports`
//   entry for it unchanged, so Cloudflare treats the deploy as a code change to the same class.
// - It uses one object of a name 1.0 never used (OBJECT_NAME). That object MUST start empty.
// - `GET /api/<date>/state` opens that object and answers with a fixed, recognizable empty
//   board, marked by the `Swimcoach-Swap-Proof` header and `now` = 1111111111.
// - `GET /__swap-proof` reports what the object held when this code first opened it: every
//   key and table, and whether any of them is not the platform's own (`empty`).

import { DurableObject } from "cloudflare:workers";

// A random suffix, made for this spike on 2026-12-17, so 1.0 cannot have used this name.
const OBJECT_NAME = "swap-proof-0119-8279b8d8-8e9a-4f1d-81e6-186fbc40fdb2";

// A `now` no real request can produce (2005-03-18), so this board is told apart at a glance.
const FIXED_NOW = 1111111111.0;

const MARKER_HEADER = "Swimcoach-Swap-Proof";
const MARKER_VALUE = "0119 stand-in";
const FIRST_LOOK_KEY = "swap-proof:first-look";
const VISITS_KEY = "swap-proof:visits";
const STATE_PATH = /^\/api\/\d{4}-\d{2}-\d{2}\/state$/;
// Tables the platform keeps in every SQLite-backed object. Locally, Miniflare adds
// `__miniflare_do_name`; Cloudflare's own are documented as `_cf_*`.
const PLATFORM_TABLE = /^(sqlite_|_cf_|__miniflare)/;

function emptyBoard() {
  return {
    now: FIXED_NOW,
    last_report_at: null,
    feed: "no_data",
    thresholds: {
      stale_minutes: 25,
      stall_minutes: 45,
      trend_minutes: 60,
      min_history_minutes: 45,
      min_block_used: 0.15,
      min_stories_for_rtr: 3,
    },
    milestones: [],
  };
}

function json(status, body) {
  return new Response(`${JSON.stringify(body, null, 2)}\n`, {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
      [MARKER_HEADER]: MARKER_VALUE,
    },
  });
}

function error(status, code, message, extra = {}) {
  return json(status, { ok: false, error: code, message, ...extra });
}

export class Board extends DurableObject {
  // What the object held the first time this code opened it, recorded once and then kept.
  // A key or table found here that is not this spike's own means the object was not new.
  async look() {
    const storage = this.ctx.storage;
    let firstLook = await storage.get(FIRST_LOOK_KEY);
    if (firstLook === undefined) {
      const keys = [...(await storage.list({ limit: 50 })).keys()];
      let tables = null;
      if (storage.sql) {
        tables = storage.sql
          .exec("SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name")
          .toArray()
          .map((row) => row.name);
      }
      firstLook = {
        at: Date.now() / 1000,
        sqlite_backed: storage.sql !== undefined,
        kv_keys: keys,
        sql_tables: tables,
        empty: keys.length === 0 && (tables ?? []).every((name) => PLATFORM_TABLE.test(name)),
      };
      await storage.put(FIRST_LOOK_KEY, firstLook);
    }
    const visits = ((await storage.get(VISITS_KEY)) ?? 0) + 1;
    await storage.put(VISITS_KEY, visits);
    return { object_name: OBJECT_NAME, first_look: firstLook, visits };
  }
}

export default {
  async fetch(request, env) {
    const { pathname } = new URL(request.url);
    const isState = STATE_PATH.test(pathname);
    if (!isState && pathname !== "/__swap-proof" && pathname !== "/healthz") {
      return error(404, "not_found", "The swap proof stand-in serves only the state route.");
    }
    if (request.method !== "GET") {
      return new Response(null, { status: 405, headers: { Allow: "GET", [MARKER_HEADER]: MARKER_VALUE } });
    }
    if (pathname === "/healthz") {
      return json(200, { ok: true });
    }

    const stub = env.BOARD.get(env.BOARD.idFromName(OBJECT_NAME));
    const seen = await stub.look();
    if (pathname === "/__swap-proof") {
      return json(200, { spike: "swimcoach-2 localswim #0119 swap proof", ...seen });
    }
    return json(200, emptyBoard());
  },
};
