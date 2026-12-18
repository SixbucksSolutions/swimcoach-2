// LIMITS held to the numbers report.schema.json states, so that the rules' messages and the command's help cannot
// drift from the contract (localswim #0145).
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { LANE_KEYS } from "./contract.ts";
import { LIMITS } from "./report-rules.ts";

interface Bound {
  readonly maxLength?: number;
  readonly maximum?: number;
  readonly $ref?: string;
}

const schema = JSON.parse(
  readFileSync(new URL("../contract/schemas/report.schema.json", import.meta.url), "utf8"),
) as {
  readonly properties: { readonly active_hours: Bound; readonly cap_hours: Bound };
  readonly $defs: {
    readonly project: Bound;
    readonly milestone: Bound;
    readonly needsMe: Bound;
    readonly laneCount: Bound;
    readonly lanes: { readonly properties: Readonly<Record<string, Bound>> };
  };
};

test("Every limit is the number report.schema.json states", () => {
  assert.equal(LIMITS.project, schema.$defs.project.maxLength);
  assert.equal(LIMITS.milestone, schema.$defs.milestone.maxLength);
  assert.equal(LIMITS.needs_me, schema.$defs.needsMe.maxLength);
  assert.equal(LIMITS.hours, schema.properties.active_hours.maximum);
  assert.equal(LIMITS.hours, schema.properties.cap_hours.maximum);
  assert.equal(LIMITS.lane, schema.$defs.laneCount.maximum);
});

test("Every lane of the schema is a laneCount, so LIMITS.lane is each lane's limit", () => {
  assert.deepEqual(Object.keys(schema.$defs.lanes.properties), [...LANE_KEYS]);
  for (const key of LANE_KEYS) {
    assert.equal(schema.$defs.lanes.properties[key]?.$ref, "#/$defs/laneCount", key);
  }
});
