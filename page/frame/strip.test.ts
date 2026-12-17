// The strip's and the dots' hooks, from the displays a fake Departures returns (docs/design.md, section 2.16;
// UX-113, UX-114, UX-124, UX-260).
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import type { Milestone, StateBody } from "../../shared/contract.ts";
import { milestoneKey } from "../../shared/contract.ts";
import type { Departures, DisplayEntry } from "../departed/api.ts";
import { OVERVIEW } from "./api.ts";
import { dotViews, heldIndex, sectionClass, titleOf } from "./strip.ts";

const BODY = JSON.parse(
  readFileSync(new URL("../../contract/schemas/examples/state.afternoon.json", import.meta.url), "utf8"),
) as StateBody;

function entryOf(milestone: Milestone, departed = false): DisplayEntry {
  return { key: milestoneKey(milestone.project, milestone.milestone), milestone, departed };
}

const OVERVIEW_ENTRY: DisplayEntry = { key: OVERVIEW, milestone: null, departed: false };

/** A Departures that keeps the display in view when its milestone leaves, as T04-S02's will. */
const keepsViewed: Departures["next"] = (prev, body, viewing) => {
  const next = [OVERVIEW_ENTRY, ...body.milestones.map((milestone) => entryOf(milestone))];
  const kept = prev.find((entry) => entry.key === viewing && entry.milestone !== null);
  if (kept?.milestone && !next.some((entry) => entry.key === kept.key)) {
    const at = prev.indexOf(kept);
    next.splice(Math.min(at, next.length), 0, entryOf(kept.milestone, true));
  }
  return next;
};

describe("dotViews", () => {
  const first = BODY.milestones[0];
  const second = BODY.milestones[1];
  assert.ok(first && second);

  it("gives the overview a square dot named All projects, and each milestone its title", () => {
    const dots = dotViews([OVERVIEW_ENTRY, entryOf(first), entryOf(second)], 0);
    assert.deepEqual(
      dots.map((dot) => [dot.className, dot.label]),
      [
        ["all on", "All projects"],
        [undefined, titleOf(entryOf(first))],
        [undefined, titleOf(entryOf(second))],
      ],
    );
  });

  it("lights only the display in view", () => {
    const dots = dotViews([OVERVIEW_ENTRY, entryOf(first), entryOf(second)], 2);
    assert.deepEqual(
      dots.map((dot) => dot.className),
      ["all", undefined, "on"],
    );
  });

  it("dims a departed display's dot and names it Off the board, from a fake Departures", () => {
    const before = [OVERVIEW_ENTRY, entryOf(first), entryOf(second)];
    const gone = { ...BODY, milestones: BODY.milestones.filter((milestone) => milestone !== first) };
    const after = keepsViewed(before, gone, entryOf(first).key);
    const dots = dotViews(after, 1);
    assert.deepEqual(
      dots.map((dot) => [dot.className, dot.label]).slice(0, 3),
      [
        ["all", "All projects"],
        ["on gone", "Off the board"],
        [undefined, titleOf(entryOf(second))],
      ],
    );
    assert.deepEqual(
      after.slice(0, 3).map(sectionClass),
      ["page", "page departed", "page"],
    );
  });
});

describe("titleOf", () => {
  it("is the project, a space and the milestone, and nothing for the overview", () => {
    const [first] = BODY.milestones;
    assert.ok(first);
    assert.equal(titleOf(entryOf(first)), `${first.project} ${first.milestone}`);
    assert.equal(titleOf(OVERVIEW_ENTRY), "");
  });
});

describe("heldIndex", () => {
  const [a, b, c] = BODY.milestones.map((milestone) => entryOf(milestone));
  assert.ok(a && b && c);

  it("keeps the viewer on their display when one before it leaves or arrives (UX-124)", () => {
    assert.deepEqual(heldIndex([OVERVIEW_ENTRY, a, b, c], [OVERVIEW_ENTRY, b, c], c.key), { was: 3, now: 2 });
    assert.deepEqual(heldIndex([OVERVIEW_ENTRY, b, c], [OVERVIEW_ENTRY, a, b, c], c.key), { was: 2, now: 3 });
  });

  it("leaves a viewer whose display is gone at the same place, or the last there is", () => {
    assert.deepEqual(heldIndex([OVERVIEW_ENTRY, a, b, c], [OVERVIEW_ENTRY, a, c], b.key), { was: 2, now: 2 });
    assert.deepEqual(heldIndex([OVERVIEW_ENTRY, a, b, c], [OVERVIEW_ENTRY, a], c.key), { was: 3, now: 1 });
  });

  it("keeps the overview first", () => {
    assert.deepEqual(heldIndex([OVERVIEW_ENTRY], [OVERVIEW_ENTRY, a, b], OVERVIEW), { was: 0, now: 0 });
  });
});
