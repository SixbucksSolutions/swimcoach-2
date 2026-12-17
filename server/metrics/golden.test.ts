// The 39 golden fixtures of contract/fixtures/, each replayed and compared within 1e-9 (fixtures/README.md, "Format").
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { computeMetrics, THRESHOLDS } from "./api.ts";
import type { Fixture } from "./replay.test-support.ts";
import { fixtureReports, replay } from "./replay.test-support.ts";
import { milestoneOf } from "./state.ts";

const FIXTURES = join(import.meta.dirname, "../../contract/fixtures");
const TOLERANCE = 1e-9;

/** Numbers within 1e-9; null, strings and booleans exactly; objects key by key, with no key missing or added. */
function assertClose(actual: unknown, expected: unknown, path: string): void {
  if (typeof expected === "number") {
    assert.equal(typeof actual, "number", `${path}: expected a number, got ${JSON.stringify(actual)}`);
    assert.ok(
      Math.abs((actual as number) - expected) <= TOLERANCE,
      `${path}: ${String(actual)} is not within ${String(TOLERANCE)} of ${String(expected)}`,
    );
    return;
  }
  if (expected !== null && typeof expected === "object") {
    assert.ok(actual !== null && typeof actual === "object", `${path}: expected an object, got ${String(actual)}`);
    const actualKeys = Object.keys(actual as object).sort();
    assert.deepEqual(actualKeys, Object.keys(expected).sort(), `${path}: keys`);
    for (const [key, value] of Object.entries(expected)) {
      assertClose((actual as Record<string, unknown>)[key], value, `${path}.${key}`);
    }
    return;
  }
  assert.equal(actual, expected, path);
}

const files = readdirSync(FIXTURES)
  .filter((name) => name.endsWith(".json"))
  .sort();

test("there are 39 golden fixtures", () => {
  assert.equal(files.length, 39);
});

for (const file of files) {
  const fixture = JSON.parse(readFileSync(join(FIXTURES, file), "utf8")) as Fixture;
  test(`golden fixture ${fixture.name}`, () => {
    const reports = fixtureReports(fixture);
    const tracked = replay(reports);
    const at = (reports.at(-1) as { readonly at: number }).at;
    // stalled, color and reason are measured with now at the newest report's arrival (fixtures/README.md).
    const milestone = milestoneOf(tracked, at, THRESHOLDS);
    const metrics = computeMetrics(tracked, THRESHOLDS);
    assert.deepEqual(metrics, milestone.metrics);
    const actual: Record<string, unknown> = {
      rtr: metrics.rtr,
      trend_bin: metrics.trend_bin,
      projection_hours: metrics.projection_hours,
      chance_on_time: metrics.chance_on_time,
      call: metrics.call,
      too_early: metrics.too_early,
      work: metrics.work,
      clock: metrics.clock,
      finished: milestone.finished,
      total: milestone.total,
      trend: metrics.trend,
      stalled: milestone.stalled,
      mode: milestone.mode,
      color: milestone.color,
      reason: milestone.reason,
    };
    const expected = fixture.expected;
    assert.deepEqual(Object.keys(actual).sort(), Object.keys(expected).sort(), "expected keys");
    for (const key of Object.keys(expected)) {
      assertClose(actual[key], expected[key], `${fixture.name}.${key}`);
    }
  });
}

test("every value of paused equals allgreen's", () => {
  const read = (name: string): Fixture =>
    JSON.parse(readFileSync(join(FIXTURES, `${name}.json`), "utf8")) as Fixture;
  const paused = computeMetrics(replay(fixtureReports(read("paused"))), THRESHOLDS);
  const allgreen = computeMetrics(replay(fixtureReports(read("allgreen"))), THRESHOLDS);
  assertClose(paused, allgreen, "paused");
});
