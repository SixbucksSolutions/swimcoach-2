// The breath's names, and the rewind a good poll makes (UX-211, UX-233).
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { BREATH_ANIMATIONS, isBreath, rewoundStart } from "./breath.ts";

describe("the breath's names", () => {
  it("are the two breaths of frame.css, and nothing else is one", () => {
    assert.deepEqual(BREATH_ANIMATIONS, ["dot-breath", "card-breath"]);
    assert.equal(isBreath("dot-breath"), true);
    assert.equal(isBreath("card-breath"), true);
    assert.equal(isBreath("none"), false);
    assert.equal(isBreath("dot-breath-2"), false);
  });
});

describe("rewoundStart", () => {
  it("takes a breath back by whole cycles to now", () => {
    assert.equal(rewoundStart(10_000, 0), 10_000);
    assert.equal(rewoundStart(10_500, 0), 10_000);
    assert.equal(rewoundStart(10_500, 1_000), 9_000);
    assert.equal(rewoundStart(10_500, 10_500), 10_500);
  });

  it("never goes past now when the start is later than now", () => {
    assert.equal(rewoundStart(1_000, 1_500), -500);
    assert.equal(rewoundStart(1_000, 2_000), 0);
  });
});
