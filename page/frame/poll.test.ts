// The poll and the reveal (UX-232, UX-247, UX-256, UX-154, UX-236, UX-244).
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import type { StateBody } from "../../shared/contract.ts";
import {
  afterRefusal,
  boardSeconds,
  DRAW_RETRY_MS,
  heldFirst,
  POLL_MS,
  POLL_TIMEOUT_MS,
  pollResult,
  REVEAL_CAP_MS,
  readyToReveal,
  TICK_MS,
} from "./poll.ts";

const BODY = JSON.parse(
  readFileSync(new URL("../../contract/schemas/examples/state.afternoon.json", import.meta.url), "utf8"),
) as StateBody;

describe("the poll's times", () => {
  it("polls every 5 s, gives up at 8 s, looks at the box every second, reveals by 3 s and retries a held draw at 300 ms", () => {
    assert.deepEqual([POLL_MS, POLL_TIMEOUT_MS, TICK_MS, REVEAL_CAP_MS, DRAW_RETRY_MS], [5000, 8000, 1000, 3000, 300]);
  });
});

describe("pollResult", () => {
  it("draws a body the page can read", () => {
    assert.deepEqual(pollResult("body", BODY), { kind: "good", body: BODY });
  });

  it("fails a 200 whose body the page cannot read (UX-244)", () => {
    assert.deepEqual(pollResult("body", null), { kind: "failed" });
  });

  it("passes a sign-in, a retired date and a failure on, whatever was read", () => {
    assert.deepEqual(pollResult("signin", null), { kind: "signin" });
    assert.deepEqual(pollResult("retired", null), { kind: "retired" });
    assert.deepEqual(pollResult("failed", null), { kind: "failed" });
    assert.deepEqual(pollResult("failed", BODY), { kind: "failed" });
  });
});

describe("afterRefusal", () => {
  it("reloads when the page may", () => {
    assert.equal(afterRefusal("signin", true), "reload");
    assert.equal(afterRefusal("retired", true), "reload");
  });

  it("shows SIGN IN for a sign-in, and fails a retired date, when the page has had its reload", () => {
    assert.equal(afterRefusal("signin", false), "signin");
    assert.equal(afterRefusal("retired", false), "failed");
  });
});

describe("heldFirst", () => {
  it("holds a first poll's draw as a first, even when a later poll replaces it", () => {
    assert.equal(heldFirst(null, true), true);
    assert.equal(heldFirst(true, false), true);
    assert.equal(heldFirst(false, true), true);
  });

  it("holds a later poll's draw as a later one", () => {
    assert.equal(heldFirst(null, false), false);
    assert.equal(heldFirst(false, false), false);
  });
});

describe("readyToReveal", () => {
  it("reveals once the DOM, the first poll and the font are all ready, and not before", () => {
    const all = { domReady: true, fontReady: true, firstPollEnded: true };
    assert.equal(readyToReveal(all), true);
    assert.equal(readyToReveal({ ...all, domReady: false }), false);
    assert.equal(readyToReveal({ ...all, fontReady: false }), false);
    assert.equal(readyToReveal({ ...all, firstPollEnded: false }), false);
  });
});

describe("boardSeconds", () => {
  it("is the device's clock before the first good body", () => {
    assert.equal(boardSeconds(null, 0, 1_765_000_000_500), 1_765_000_000.5);
  });

  it("is the body's now, aged by the time since it was read", () => {
    assert.equal(boardSeconds(BODY, 10_000, 10_000), BODY.now);
    assert.equal(boardSeconds(BODY, 10_000, 17_500), BODY.now + 7.5);
  });
});
