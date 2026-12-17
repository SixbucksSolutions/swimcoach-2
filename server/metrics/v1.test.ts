// What the running 1.0 returned for series of reports, sent through its HTTP API alone (v1-answers.json says by whom).
// Each series is replayed into 2.0's records, and every field of the milestone is compared with 1.0's at each read.
// They pin rules the golden fixtures avoid: whole seconds, the floors, the edges of the gates, stale and mode.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import type { Lanes, Milestone } from "../../shared/contract.ts";
import { THRESHOLDS } from "./api.ts";
import { replay } from "./replay.test-support.ts";
import { milestoneOf } from "./state.ts";

interface Series {
  readonly name: string;
  readonly cap: number;
  readonly base: number;
  readonly steps: readonly (readonly [number, number, Lanes])[];
  readonly samples: readonly string[];
  readonly reads: readonly { readonly now: number; readonly milestone: Milestone }[];
}

const answers = JSON.parse(readFileSync(join(import.meta.dirname, "v1-answers.json"), "utf8")) as {
  readonly series: readonly Series[];
};

/** Numbers within 1e-9; null, strings and booleans exactly; arrays and objects entry by entry, with no key missing. */
function assertSame(actual: unknown, expected: unknown, path: string): void {
  if (typeof expected === "number") {
    assert.equal(typeof actual, "number", `${path}: expected ${String(expected)}, got ${JSON.stringify(actual)}`);
    assert.ok(
      Math.abs((actual as number) - expected) <= 1e-9,
      `${path}: 1.0 ${String(expected)}, 2.0 ${String(actual)}`,
    );
    return;
  }
  if (expected !== null && typeof expected === "object") {
    assert.ok(actual !== null && typeof actual === "object", `${path}: expected an object, got ${String(actual)}`);
    assert.deepEqual(Object.keys(actual as object), Object.keys(expected), `${path}: keys`);
    for (const [key, value] of Object.entries(expected)) {
      assertSame((actual as Record<string, unknown>)[key], value, `${path}.${key}`);
    }
    return;
  }
  assert.equal(actual, expected, path);
}

test("1.0's answers are all here", () => {
  assert.equal(answers.series.length, 18);
});

for (const series of answers.series) {
  test(`1.0's answer for ${series.name}`, () => {
    const first = series.reads[0]?.milestone as Milestone;
    const tracked = replay(
      series.steps.map(([after, active_hours, lanes]) => ({
        at: series.base + after,
        active_hours,
        cap_hours: series.cap,
        lanes,
      })),
      first.project,
      first.milestone,
    );
    // The replay stores a sample exactly where 1.0 said it stored one.
    assert.equal(tracked.samples.length, series.samples.filter((sample) => sample === "stored").length);
    for (const read of series.reads) {
      assertSame(milestoneOf(tracked, read.now, THRESHOLDS), read.milestone, `${series.name} at ${String(read.now)}`);
    }
  });
}
