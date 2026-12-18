// The lists shared/contract.ts exports, against the enums of contract/schemas/, read from the schema files.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { AGENTS, CALLS, COLORS, FEEDS, LANE_KEYS, MODES, REASONS, TREND_BINS } from "./contract.ts";

type Json = { readonly [key: string]: unknown };

function schema(name: string): Json {
  return JSON.parse(readFileSync(new URL(`../contract/schemas/${name}`, import.meta.url), "utf8")) as Json;
}

const STATE = schema("state.schema.json");
const REPORT = schema("report.schema.json");

/** The value at a JSON Pointer in a schema. */
function at(document: Json, pointer: string): unknown {
  let here: unknown = document;
  for (const part of pointer.split("/").slice(1)) {
    assert.ok(typeof here === "object" && here !== null, `${pointer} reaches ${part}.`);
    here = (here as Json)[part];
  }
  return here;
}

/** The enum at a pointer, as a list of strings. */
function enumAt(document: Json, pointer: string): readonly string[] {
  const values = at(document, `${pointer}/enum`);
  assert.ok(Array.isArray(values) && values.every((value) => typeof value === "string"), `${pointer} is an enum.`);
  return values as string[];
}

function sorted(values: readonly string[]): string[] {
  return [...values].sort();
}

describe("the contract's lists, against contract/schemas/", () => {
  it("AGENTS is the report's agent, and a milestone's agent is the same one", () => {
    assert.deepEqual(sorted(AGENTS), sorted(enumAt(REPORT, "/$defs/agent")));
    assert.equal(at(STATE, "/$defs/milestone/properties/agent/$ref"), "report.schema.json#/$defs/agent");
  });

  it("FEEDS is the state's feed", () => {
    assert.deepEqual(sorted(FEEDS), sorted(enumAt(STATE, "/properties/feed")));
  });

  it("MODES, COLORS and REASONS are a milestone's mode, color and reason", () => {
    assert.deepEqual(sorted(MODES), sorted(enumAt(STATE, "/$defs/milestone/properties/mode")));
    assert.deepEqual(sorted(COLORS), sorted(enumAt(STATE, "/$defs/milestone/properties/color")));
    assert.deepEqual(sorted(REASONS), sorted(enumAt(STATE, "/$defs/milestone/properties/reason")));
  });

  it("TREND_BINS is the metrics' trend_bin in the schema's order, from the sharpest rise to the sharpest fall", () => {
    assert.deepEqual(TREND_BINS, enumAt(STATE, "/$defs/metrics/properties/trend_bin/oneOf/0"));
  });

  it("LANE_KEYS is the report's lanes, every one required, in the schema's order, the board's; a milestone's are the same", () => {
    const required = at(REPORT, "/$defs/lanes/required");
    const properties = at(REPORT, "/$defs/lanes/properties");
    assert.ok(typeof properties === "object" && properties !== null, "The lanes have properties.");
    assert.deepEqual(LANE_KEYS, required);
    assert.deepEqual(LANE_KEYS, Object.keys(properties));
    assert.equal(at(REPORT, "/$defs/lanes/additionalProperties"), false);
    assert.equal(at(STATE, "/$defs/milestone/properties/lanes/$ref"), "report.schema.json#/$defs/lanes");
  });

  it("CALLS is the metrics' call", () => {
    assert.deepEqual(sorted(CALLS), sorted(enumAt(STATE, "/$defs/metrics/properties/call/oneOf/0")));
  });
});
