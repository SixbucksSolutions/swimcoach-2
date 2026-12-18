// The health box's states and the warning line's words, every time given (UX-012, UX-013, UX-138, UX-154,
// UX-203 to UX-207, UX-234, UX-236, UX-247, UX-257).
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import type { StateBody } from "../../shared/contract.ts";
import { agedFeed, type HealthInput, healthView, healthWord, LIVE_WINDOW_MS, SIGNIN_WORDS } from "./health.ts";

const EXAMPLES = new URL("../../contract/schemas/examples/", import.meta.url);
const MINUTE = 60;
const START_MS = 1_794_573_000_000;

function example(name: string): StateBody {
  return JSON.parse(readFileSync(new URL(`state.${name}.json`, EXAMPLES), "utf8")) as StateBody;
}

/** A body whose newest report is `minutes` old at its own now. */
function aged(name: string, minutes: number): StateBody {
  const body = example(name);
  return { ...body, last_report_at: body.now - minutes * MINUTE };
}

/** The input a good poll of `body` gives, `afterMs` later, as the frame looks at it. */
function after(body: StateBody | null, afterMs: number, more: Partial<HealthInput> = {}): HealthInput {
  const goodMs = body === null ? null : START_MS;
  const boardNow = (body?.now ?? START_MS / 1000) + afterMs / 1000;
  return { nowMs: START_MS + afterMs, startedMs: START_MS, goodMs, body, boardNow, signIn: false, ...more };
}

describe("healthView", () => {
  it("waits, with no warning line, before the first good poll", () => {
    assert.deepEqual(healthView(after(null, 0)), { health: "waiting", warn: "", gray: false });
    assert.deepEqual(healthView(after(null, LIVE_WINDOW_MS)), { health: "waiting", warn: "", gray: false });
  });

  it("is OFFLINE after 75 s with no good poll, with no board to call old (UX-247)", () => {
    assert.deepEqual(healthView(after(null, 76_000)), {
      health: "offline",
      warn: "Can't reach the board for 1m.",
      gray: true,
    });
  });

  it("is LIVE with a fresh board, an empty one and an all-done one, and never carries an age", () => {
    for (const name of ["afternoon", "empty", "alldone"]) {
      assert.deepEqual(healthView(after(example(name), 0)), { health: "live", warn: "", gray: false }, name);
    }
  });

  it("holds LIVE for 75 s after the last good poll, then reads OFFLINE (UX-234, UX-205)", () => {
    const body = example("afternoon");
    assert.equal(healthView(after(body, 70_000)).health, "live");
    assert.equal(healthView(after(body, LIVE_WINDOW_MS)).health, "live");
    assert.deepEqual(healthView(after(body, 80_000)), {
      health: "offline",
      warn: "Can't reach the board for 1m. Everything below is old.",
      gray: true,
    });
    assert.equal(
      healthView(after(body, 65 * 60_000 + 1000)).warn,
      "Can't reach the board for 1h 05m. Everything below is old.",
    );
  });

  it("is STALE once the newest report is over 25 minutes old, and says for how long (UX-012, UX-013)", () => {
    assert.equal(healthView(after(aged("afternoon", 24), 0)).health, "live");
    assert.deepEqual(healthView(after(aged("afternoon", 26), 0)), {
      health: "stale",
      warn: "No agent has reported for 26m. Everything below is old.",
      gray: true,
    });
    assert.equal(
      healthView(after(example("stale"), 0)).warn,
      "No agent has reported for 35m. Everything below is old.",
    );
  });

  it("ages the newest report on the page's clock between polls", () => {
    const body = aged("afternoon", 24);
    assert.equal(healthView(after(body, 50_000)).health, "live");
    assert.equal(healthView(after(body, 70_000)).health, "stale");
  });

  it("is never STALE when every project is done (UX-138)", () => {
    assert.equal(healthView(after(aged("alldone", 40), 0)).health, "live");
  });

  it("reads SIGN IN, over OFFLINE, until a good poll (UX-154)", () => {
    assert.deepEqual(healthView(after(example("afternoon"), 0, { signIn: true })), {
      health: "signin",
      warn: SIGNIN_WORDS,
      gray: true,
    });
    assert.equal(healthView(after(null, 200_000, { signIn: true })).health, "signin");
  });
});

describe("agedFeed", () => {
  it("follows api.md 6.7, first match wins", () => {
    assert.equal(agedFeed(example("empty"), example("empty").now), "no_data");
    assert.equal(agedFeed(aged("alldone", 90), example("alldone").now), "idle");
    assert.equal(agedFeed(example("stale"), example("stale").now), "stale");
    assert.equal(agedFeed(example("afternoon"), example("afternoon").now), "live");
  });

  it("is still LIVE at exactly 25 minutes, and STALE a second later (UX-234)", () => {
    const body = aged("afternoon", 25);
    assert.equal(body.thresholds.stale_minutes, 25);
    assert.equal(agedFeed(body, body.now), "live");
    assert.equal(agedFeed(body, body.now + 1), "stale");
  });
});

describe("healthWord", () => {
  it("is the state's word alone, and the ellipsis while waiting", () => {
    assert.deepEqual(
      (["waiting", "live", "stale", "offline", "signin"] as const).map(healthWord),
      ["…", "LIVE", "STALE", "OFFLINE", "SIGN IN"],
    );
  });
});
