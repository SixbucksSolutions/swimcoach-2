// The bell's rules: its looks and labels (UX-191, UX-224), on at every load (UX-222), and its taps with the 1.5 s rule
// (UX-224).
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  BELL_LABEL,
  BELL_WAIT_MS,
  type BellState,
  bellLook,
  FIRST_BELL,
  soundCame,
  tapBell,
  tapElsewhere,
} from "./bell.ts";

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
    assert.deepEqual(on, { state: FIRST_BELL, ask: true }, "With sound live, no wait starts.");
  });

  it("starts the 1.5 s from the tap that turns the bell on when no sound comes (UX-224)", () => {
    const off: BellState = { on: false, askedAt: null, confirm: false };
    const on = tapBell(off, false, 5000);
    assert.deepEqual(on, { state: { on: true, askedAt: 5000, confirm: false }, ask: true });
    const soon = tapBell(on.state, false, 5000 + BELL_WAIT_MS - 100);
    assert.equal(soon.state.on, true, "A tap inside 1.5 s only asks again.");
    assert.equal(soon.state.askedAt, 5000);
    const after = tapBell(on.state, false, 5000 + BELL_WAIT_MS + 100);
    assert.equal(after.state.on, false, "One tap after 1.5 s turns Alerts off.");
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

  it("drops the confirming chime of a bell tap that got no sound at the next tap elsewhere (UX-223)", () => {
    const asked = tapBell(FIRST_BELL, false, 0).state;
    assert.equal(asked.confirm, true);
    const elsewhere = tapElsewhere(asked);
    assert.deepEqual(elsewhere, { on: true, askedAt: 0, confirm: false }, "The bell's wait is kept.");
    assert.equal(soundCame(elsewhere).chime, false, "Sound that the other tap brought plays nothing.");
  });

  it("leaves a state with nothing pending as it is", () => {
    assert.equal(tapElsewhere(FIRST_BELL), FIRST_BELL);
  });
});
