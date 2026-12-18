// The shared words of page/kit/words.ts (UX-194, UX-259, UX-260, UX-261, UX-282).
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { binWords, fmtCap, fmtDuration, fmtHours, fmtMinutes, fmtTime } from "./words.ts";

/** Epoch seconds of a local time on 2026-11-14. */
function at(hour: number, minute: number): number {
  return new Date(2026, 10, 14, hour, minute, 30).getTime() / 1000;
}

describe("fmtTime", () => {
  it("reads H:mm with lowercase am or pm, no space, 12-hour", () => {
    assert.equal(fmtTime(at(1, 32)), "1:32am");
    assert.equal(fmtTime(at(12, 47)), "12:47pm");
    assert.equal(fmtTime(at(0, 5)), "12:05am");
    assert.equal(fmtTime(at(13, 0)), "1:00pm");
    assert.equal(fmtTime(at(15, 7)), "3:07pm");
  });
  it("reads midnight and noon as 12:00am and 12:00pm, never 0:00", () => {
    assert.equal(fmtTime(at(0, 0)), "12:00am");
    assert.equal(fmtTime(at(12, 0)), "12:00pm");
  });
});

describe("fmtDuration", () => {
  it("reads minutes under an hour", () => {
    assert.equal(fmtDuration(7 * 60), "7m");
    assert.equal(fmtDuration(35 * 60), "35m");
  });
  it("reads hours and two digits of minutes from an hour on", () => {
    assert.equal(fmtDuration(65 * 60), "1h 05m");
    assert.equal(fmtDuration(12 * 3600 + 5 * 60), "12h 05m");
  });
  it("rounds the whole duration once, to the nearest minute", () => {
    assert.equal(fmtDuration(59 * 60 + 40), "1h 00m");
    assert.equal(fmtDuration(89), "1m");
    assert.equal(fmtDuration(90), "2m");
    assert.equal(fmtDuration(76), "1m");
  });
  it("never reads below 1m", () => {
    assert.equal(fmtDuration(0), "1m");
    assert.equal(fmtDuration(20), "1m");
  });
});

describe("fmtMinutes", () => {
  it("stays plain minutes past an hour", () => {
    assert.equal(fmtMinutes(75), "75m");
    assert.equal(fmtMinutes(45), "45m");
    assert.equal(fmtMinutes(60), "60m");
  });
});

describe("fmtHours", () => {
  it("keeps up to two decimals and drops trailing zeros", () => {
    assert.equal(fmtHours(1.83), "1.83");
    assert.equal(fmtHours(2.5), "2.5");
    assert.equal(fmtHours(4), "4");
    assert.equal(fmtHours(1.8333), "1.83");
    assert.equal(fmtHours(0), "0");
  });
});

describe("fmtCap", () => {
  it("reads as the used hours, but whole hours keep .0", () => {
    assert.equal(fmtCap(2.25), "2.25");
    assert.equal(fmtCap(2.5), "2.5");
    assert.equal(fmtCap(4), "4.0");
    assert.equal(fmtCap(3.999), "4.0");
  });
  it("never reads as none", () => {
    assert.equal(fmtCap(0.004), "0.01");
    assert.equal(fmtCap(0.01), "0.01");
  });
});

describe("binWords", () => {
  it("names each bin as a screen reader hears it", () => {
    assert.deepEqual(
      (["sharp_up", "up", "flat", "down", "sharp_down"] as const).map(binWords),
      ["Sharp up", "Up", "Flat", "Down", "Sharp down"],
    );
  });
});
