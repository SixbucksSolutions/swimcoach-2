// The health box's fades and the displays' gray (UX-274, UX-185).
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { CLEAR, FADE_MS, fadeIn, fadeTiming, GRAY, healthStep, warnFadesOut } from "./fade.ts";
import type { HealthView } from "./health.ts";

const WAITING: HealthView = { health: "waiting", warn: "", gray: false };
const LIVE: HealthView = { health: "live", warn: "", gray: false };
const STALE: HealthView = { health: "stale", warn: "No agent has reported for 31m. Everything below is old.", gray: true };
const OFFLINE: HealthView = { health: "offline", warn: "Can't reach the board for 1m.", gray: true };
const SHOWN = { revealed: true, reducedMotion: false, hidden: false };

describe("healthStep", () => {
  it("leaves the box as it is when the state is the one shown", () => {
    assert.equal(healthStep(LIVE, LIVE, SHOWN), "same");
    assert.equal(healthStep({ ...STALE, warn: "Other words." }, STALE, SHOWN), "same");
  });

  it("fades a new state on a page that is shown", () => {
    assert.equal(healthStep(LIVE, WAITING, SHOWN), "fade");
    assert.equal(healthStep(STALE, LIVE, SHOWN), "fade");
  });

  it("writes a new state at once before the reveal, under reduced motion and in a hidden tab", () => {
    assert.equal(healthStep(LIVE, WAITING, { ...SHOWN, revealed: false }), "write");
    assert.equal(healthStep(LIVE, WAITING, { ...SHOWN, reducedMotion: true }), "write");
    assert.equal(healthStep(LIVE, WAITING, { ...SHOWN, hidden: true }), "write");
  });
});

describe("the fades", () => {
  it("take 300 ms, easing in on the way out and out on the way in", () => {
    assert.equal(FADE_MS, 300);
    assert.deepEqual(fadeTiming("out"), { duration: 300, easing: "ease-in", delay: 0 });
    assert.deepEqual(fadeTiming("in"), { duration: 300, easing: "ease-out", delay: 0 });
  });

  it("fade the warning line out only when it shows words", () => {
    assert.equal(warnFadesOut(LIVE), false);
    assert.equal(warnFadesOut(STALE), true);
  });

  it("fade the warning line in when the newest state has words", () => {
    assert.equal(fadeIn(LIVE, STALE).warn, true);
    assert.equal(fadeIn(STALE, LIVE).warn, false);
  });

  it("fade the displays' gray only when it changes, from the old look to the new", () => {
    assert.deepEqual(fadeIn(LIVE, STALE).gray, [CLEAR, GRAY]);
    assert.deepEqual(fadeIn(OFFLINE, LIVE).gray, [GRAY, CLEAR]);
    assert.equal(fadeIn(STALE, OFFLINE).gray, null);
    assert.equal(fadeIn(WAITING, LIVE).gray, null);
  });
});
