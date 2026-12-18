// Which displays the strip holds (UX-187, UX-188, UX-189, UX-124) and the countdown's words (UX-187).
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import type { Milestone, StateBody } from "../../shared/contract.ts";
import { milestoneKey } from "../../shared/contract.ts";
import { OVERVIEW } from "../frame/api.ts";
import type { DisplayEntry } from "./api.ts";
import { nextEntries, nextTickMs, secondsLeft, titleOf } from "./model.ts";

const EXAMPLES = new URL("../../contract/schemas/examples/", import.meta.url);
const AFTERNOON = JSON.parse(readFileSync(new URL("state.afternoon.json", EXAMPLES), "utf8")) as StateBody;
const BASE = AFTERNOON.milestones[0] as Milestone;

function named(project: string): Milestone {
  return { ...BASE, project, milestone: "T01" };
}

const A = named("alpha");
const B = named("bravo");
const C = named("charlie");
const keyOf = (m: Milestone): string => milestoneKey(m.project, m.milestone);

function bodyOf(...milestones: Milestone[]): StateBody {
  return { ...AFTERNOON, milestones };
}

/** The strip as keys, a departed display's marked with a trailing "!". */
function shape(entries: readonly DisplayEntry[]): string[] {
  return entries.map((entry) => {
    const name = entry.milestone === null ? "*" : entry.milestone.project;
    return entry.departed ? `${name}!` : name;
  });
}

const NONE: ReadonlySet<string> = new Set();
const FIRST = nextEntries([], bodyOf(A, B, C), OVERVIEW, NONE);

describe("nextEntries", () => {
  it("is the overview and the body's milestones in its order", () => {
    assert.deepEqual(shape(FIRST), ["*", "alpha", "bravo", "charlie"]);
    assert.equal(FIRST[2]?.key, keyOf(B));
  });

  it("keeps the display in view whose milestone left, departed, at its place, with its last milestone (UX-187)", () => {
    const next = nextEntries(FIRST, bodyOf(A, C), keyOf(B), NONE);
    assert.deepEqual(shape(next), ["*", "alpha", "bravo!", "charlie"]);
    assert.equal(next[2]?.milestone, B);
  });

  it("lets a display that was not in view go at once (UX-124)", () => {
    assert.deepEqual(shape(nextEntries(FIRST, bodyOf(A, C), keyOf(A), NONE)), ["*", "alpha", "charlie"]);
    assert.deepEqual(shape(nextEntries(FIRST, bodyOf(A, C), OVERVIEW, NONE)), ["*", "alpha", "charlie"]);
  });

  it("keeps a departed display while its countdown runs, wherever the viewer is (UX-188)", () => {
    const gone = nextEntries(FIRST, bodyOf(A, C), keyOf(B), NONE);
    const later = nextEntries(gone, bodyOf(A, C), keyOf(C), new Set([keyOf(B)]));
    assert.deepEqual(shape(later), ["*", "alpha", "bravo!", "charlie"]);
  });

  it("drops a departed display once its countdown is over, even with the viewer still on it (UX-188)", () => {
    const gone = nextEntries(FIRST, bodyOf(A, C), keyOf(B), NONE);
    assert.deepEqual(shape(nextEntries(gone, bodyOf(A, C), OVERVIEW, NONE)), ["*", "alpha", "charlie"]);
    assert.deepEqual(shape(nextEntries(gone, bodyOf(A, C), keyOf(B), NONE)), ["*", "alpha", "charlie"]);
  });

  it("makes a milestone that comes back live again, with its new body (UX-189)", () => {
    const gone = nextEntries(FIRST, bodyOf(A, C), keyOf(B), NONE);
    const back = { ...B, needs_me: null };
    const next = nextEntries(gone, bodyOf(A, back, C), keyOf(B), new Set([keyOf(B)]));
    assert.deepEqual(shape(next), ["*", "alpha", "bravo", "charlie"]);
    assert.equal(next[2]?.milestone, back);
  });

  it("puts a departed display at the end when the strip has shrunk below its place", () => {
    const gone = nextEntries(FIRST, bodyOf(), keyOf(C), NONE);
    assert.deepEqual(shape(gone), ["*", "charlie!"]);
  });
});

describe("the countdown", () => {
  it("shows 5 at its start, then each whole second down to 1", () => {
    assert.deepEqual(
      [5000, 4999, 4001, 4000, 3000, 2000, 1000, 1, 0, -5].map(secondsLeft),
      [5, 5, 5, 4, 3, 2, 1, 1, 1, 1],
    );
  });

  it("wakes when the number changes, and at the end", () => {
    assert.deepEqual([5000, 4500, 4001, 1000, 1, 0, -1].map(nextTickMs), [1000, 500, 1, 1000, 1, 0, 0]);
  });

  it("names the milestone by its title (api.md 6.2)", () => {
    assert.equal(titleOf({ key: keyOf(B), milestone: B, departed: true }), "bravo T01");
    assert.equal(titleOf({ key: OVERVIEW, milestone: null, departed: false }), "");
  });
});
