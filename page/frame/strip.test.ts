// The strip's and the dots' hooks, from the displays a fake Departures returns (docs/design.md, section 2.16;
// UX-113, UX-114, UX-124, UX-260).
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import type { Milestone, StateBody } from "../../shared/contract.ts";
import { milestoneKey } from "../../shared/contract.ts";
import type { Departures, DisplayEntry } from "../departed/api.ts";
import { OVERVIEW } from "./api.ts";
import { arrowStep, displaysFor, dotViews, glideEnded, heldIndex, restIndex, sectionClass, titleOf } from "./strip.ts";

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

describe("glideEnded", () => {
  const WIDTH = 402;

  it("does not end a glide at a display it passes on the way to its target", () => {
    assert.equal(glideEnded(WIDTH, 3 * WIDTH, "scroll"), false);
    assert.equal(glideEnded(2 * WIDTH, 3 * WIDTH, "scroll"), false);
  });

  it("ends a glide within 1 px of its target", () => {
    assert.equal(glideEnded(3 * WIDTH, 3 * WIDTH, "scroll"), true);
    assert.equal(glideEnded(3 * WIDTH - 0.5, 3 * WIDTH, "scroll"), true);
    assert.equal(glideEnded(3 * WIDTH + 1, 3 * WIDTH, "scroll"), true);
    assert.equal(glideEnded(3 * WIDTH - 2, 3 * WIDTH, "scroll"), false);
  });

  it("ends a glide at scrollend anywhere, so a finger that stops it elsewhere settles it", () => {
    assert.equal(glideEnded(WIDTH, 3 * WIDTH, "scrollend"), true);
    assert.equal(glideEnded(517, 3 * WIDTH, "scrollend"), true);
  });

  it("ends a glide whose target is out of reach once it stops", () => {
    assert.equal(glideEnded(1440, 3 * WIDTH, "scroll"), false);
    assert.equal(glideEnded(1440, 3 * WIDTH, "scrollend"), true);
  });
});

describe("displaysFor", () => {
  it("draws no display before the first good poll, as 1.0 draws neither a display nor a dot (look.md)", () => {
    assert.deepEqual(displaysFor([], null, OVERVIEW, keepsViewed), []);
    assert.deepEqual(dotViews(displaysFor([], null, OVERVIEW, keepsViewed), 0), []);
  });

  it("draws the overview first and a display for each milestone from the first good poll on", () => {
    const after = displaysFor([], BODY, OVERVIEW, keepsViewed);
    assert.deepEqual(
      after.map((entry) => entry.key),
      [OVERVIEW, ...BODY.milestones.map((milestone) => milestoneKey(milestone.project, milestone.milestone))],
    );
    assert.deepEqual(heldIndex([], after, OVERVIEW), { was: -1, now: 0 });
  });

  it("hands the displays it had to Departures.next", () => {
    const [first] = BODY.milestones;
    assert.ok(first);
    const before = [OVERVIEW_ENTRY, entryOf(first)];
    const gone = { ...BODY, milestones: BODY.milestones.filter((milestone) => milestone !== first) };
    const after = displaysFor(before, gone, entryOf(first).key, keepsViewed);
    assert.deepEqual(after[1], entryOf(first, true));
  });
});

describe("restIndex", () => {
  const WIDTH = 402;

  it("is the nearest whole display under the scroll", () => {
    assert.equal(restIndex(0, WIDTH, 4), 0);
    assert.equal(restIndex(WIDTH, WIDTH, 4), 1);
    assert.equal(restIndex(1.4 * WIDTH, WIDTH, 4), 1);
    assert.equal(restIndex(1.5 * WIDTH, WIDTH, 4), 2);
  });

  it("stays between the first display and the last", () => {
    assert.equal(restIndex(-30, WIDTH, 4), 0);
    assert.equal(restIndex(9 * WIDTH, WIDTH, 4), 3);
    assert.equal(restIndex(WIDTH, WIDTH, 0), 0);
  });

  it("is the first display while the strip has no width", () => {
    assert.equal(restIndex(500, 0, 4), 0);
  });
});

describe("arrowStep", () => {
  it("steps right to the next display and left to the one before, and no other key steps", () => {
    assert.equal(arrowStep("ArrowRight"), 1);
    assert.equal(arrowStep("ArrowLeft"), -1);
    assert.equal(arrowStep("ArrowUp"), 0);
    assert.equal(arrowStep("Enter"), 0);
  });
});
