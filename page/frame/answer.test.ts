// Reading a poll's answer (UX-244, UX-154, UX-236), against the contract's own state examples.
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { answerKind, readBody } from "./answer.ts";

type Json = Record<string, unknown>;

const EXAMPLES = new URL("../../contract/schemas/examples/", import.meta.url);

function example(name: string): Json {
  return JSON.parse(readFileSync(new URL(`state.${name}.json`, EXAMPLES), "utf8")) as Json;
}

/** The afternoon example with its first milestone, or that milestone's metrics, changed. */
function spoiled(change: (milestone: Json, metrics: Json) => void): Json {
  const body = example("afternoon");
  const [first] = body.milestones as Json[];
  assert.ok(first);
  change(first, first.metrics as Json);
  return JSON.parse(JSON.stringify(body)) as Json;
}

describe("answerKind", () => {
  it("reads a 200 as a body", () => {
    assert.equal(answerKind({ status: 200, type: "basic", redirected: false }), "body");
  });
  it("reads Access's refusals as a sign-in: a redirect, 401 and 403", () => {
    assert.equal(answerKind({ status: 0, type: "opaqueredirect", redirected: false }), "signin");
    assert.equal(answerKind({ status: 302, type: "basic", redirected: false }), "signin");
    assert.equal(answerKind({ status: 200, type: "basic", redirected: true }), "signin");
    assert.equal(answerKind({ status: 401, type: "basic", redirected: false }), "signin");
    assert.equal(answerKind({ status: 403, type: "basic", redirected: false }), "signin");
  });
  it("reads a 404 as a retired API date, and only a 404", () => {
    assert.equal(answerKind({ status: 404, type: "basic", redirected: false }), "retired");
  });
  it("reads every other answer as a failed poll", () => {
    for (const status of [204, 400, 405, 410, 500, 502, 503]) {
      assert.equal(answerKind({ status, type: "basic", redirected: false }), "failed", String(status));
    }
  });
});

describe("readBody", () => {
  it("reads every state example of the contract", () => {
    const names = readdirSync(EXAMPLES)
      .filter((file) => file.startsWith("state.") && file.endsWith(".json"))
      .map((file) => file.slice("state.".length, -".json".length));
    assert.ok(names.length > 5, "The examples are there.");
    for (const name of names) {
      assert.notEqual(readBody(example(name)), null, name);
    }
  });

  it("refuses a body that is not an object", () => {
    for (const value of [null, [], "state", 1, undefined]) {
      assert.equal(readBody(value), null, String(value));
    }
  });

  it("refuses a body whose top level cannot be read", () => {
    const changes: [string, (body: Json) => void][] = [
      ["no now", (body) => Reflect.deleteProperty(body, "now")],
      ["an unknown feed", (body) => Object.assign(body, { feed: "offline" })],
      ["a threshold that is not a number", (body) => Object.assign(body.thresholds as Json, { stale_minutes: "25" })],
      ["milestones that are not a list", (body) => Object.assign(body, { milestones: {} })],
    ];
    for (const [what, change] of changes) {
      const body = example("afternoon");
      change(body);
      assert.equal(readBody(body), null, what);
    }
  });

  it("refuses the whole poll for one milestone it cannot read (UX-244)", () => {
    const changes: [string, (milestone: Json, metrics: Json) => void][] = [
      ["a missing field", (milestone) => Object.assign(milestone, { total: undefined })],
      ["a wrong type", (milestone) => Object.assign(milestone, { finished: "3" })],
      ["an ask with no words", (milestone) => Object.assign(milestone, { reason: "needs_terry", needs_me: null })],
      ["an empty ask", (milestone) => Object.assign(milestone, { needs_me: "" })],
      ["an unknown color", (milestone) => Object.assign(milestone, { color: "blue" })],
      ["an unknown mode", (milestone) => Object.assign(milestone, { mode: "guess" })],
      ["an unknown reason", (milestone) => Object.assign(milestone, { reason: "tired" })],
      ["an unknown agent", (milestone) => Object.assign(milestone, { agent: "hal" })],
      ["an unknown call", (_milestone, metrics) => Object.assign(metrics, { call: "maybe" })],
      ["an unknown trend bin", (_milestone, metrics) => Object.assign(metrics, { trend_bin: "sideways" })],
      ["a lane that is not a number", (milestone) => Object.assign(milestone.lanes as Json, { completed: null })],
      ["a spark point of one number", (milestone) => Object.assign(milestone, { spark: [[1]] })],
      ["a trend that is not an object", (_milestone, metrics) => Object.assign(metrics, { trend: 3 })],
    ];
    for (const [what, change] of changes) {
      assert.equal(readBody(spoiled(change)), null, what);
    }
  });

  it("reads a field it does not know as nothing", () => {
    const body = spoiled((milestone) => Object.assign(milestone, { extra: "ignored" }));
    assert.notEqual(readBody(Object.assign(body, { more: 1 })), null);
  });
});
