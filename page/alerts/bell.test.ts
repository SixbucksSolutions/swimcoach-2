// The bell's rules: its looks and labels (UX-191, UX-224), on at every load (UX-222), and its taps with the 1.5 s rule
// (UX-224).
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { BELL_LABEL, BELL_WAIT_MS, type BellState, bellLook, FIRST_BELL, soundCame, tapBell } from "./bell.ts";

describe("bellLook", () => {
  it("starts on, dimmed until sound is live (UX-222, UX-224)", () => {
    assert.equal(bellLook(FIRST_BELL, false), "waiting");
    assert.equal(bellLook(FIRST_BELL, true), "on");
    assert.equal(BELL_LABEL.waiting, "Alerts on, tap anywhere for sound");
  });

  it("is never dimmed when off (UX-224)", () => {
    const off: BellState = { on: false, askedAt: null, confirm: false };
    assert.equal(bellLook(off, false), "off");
    assert.equal(bellLook(off, true), "off");
    assert.equal(BELL_LABEL.off, "Alerts off");
  });
});

describe("tapBell", () => {
  it("asks for sound on the dimmed bell, and never turns Alerts off then (UX-224)", () => {
    const tapped = tapBell(FIRST_BELL, false, 1000);
    assert.deepEqual(tapped, { state: { on: true, askedAt: 1000, confirm: true }, ask: true });
  });

  it("turns Alerts off from the full-strength bell, and on again from the off bell", () => {
    const off = tapBell(FIRST_BELL, true, 0);
    assert.deepEqual(off, { state: { on: false, askedAt: null, confirm: false }, ask: false });
    const on = tapBell(off.state, true, 0);
    assert.deepEqual(on, { state: FIRST_BELL, ask: true });
  });

  it("only asks again inside 1.5 s of the first tap, and turns Alerts off after it (UX-224)", () => {
    const first = tapBell(FIRST_BELL, false, 0).state;
    const second = tapBell(first, false, BELL_WAIT_MS - 100);
    assert.equal(second.state.on, true);
    assert.equal(second.state.askedAt, 0, "The wait runs from the first tap.");
    const third = tapBell(second.state, false, BELL_WAIT_MS + 100);
    assert.deepEqual(third.state, { on: false, askedAt: null, confirm: false });
  });
});

describe("soundCame", () => {
  it("plays the confirming chime once, for a tap on the dimmed bell (UX-224)", () => {
    const asked = tapBell(FIRST_BELL, false, 0).state;
    const came = soundCame(asked);
    assert.equal(came.chime, true);
    assert.equal(soundCame(came.state).chime, false);
  });

  it("ends the wait, so a bell that dims again gets a fresh first tap (UX-224)", () => {
    const asked = tapBell(FIRST_BELL, false, 0).state;
    const live = soundCame(asked).state;
    assert.equal(live.askedAt, null);
    const later = tapBell(live, false, 10 * BELL_WAIT_MS);
    assert.equal(later.state.on, true, "A tap on the bell that dimmed again asks for sound.");
  });

  it("plays nothing for sound that a tap elsewhere brought (UX-223)", () => {
    assert.equal(soundCame(FIRST_BELL).chime, false);
  });
});
