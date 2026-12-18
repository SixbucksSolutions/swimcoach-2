// The overview's model, its slot geometry and the words on its Cards (docs/design.md, sections 2.11 and 4.4).
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import type { Milestone, StateBody } from "../../shared/contract.ts";
import { milestoneKey } from "../../shared/contract.ts";
import {
  blurbOf,
  DONE_ROOM,
  doneLine,
  emptyWords,
  figureOf,
  FULL_FLOOR,
  GAP,
  HALF_FLOOR,
  namesOf,
  overviewModel,
  rtrSize,
  slotGeometry,
  titleOf,
} from "./model.ts";

function example(name: string): StateBody {
  return JSON.parse(
    readFileSync(new URL(`../../contract/schemas/examples/state.${name}.json`, import.meta.url), "utf8"),
  ) as StateBody;
}

const AFTERNOON = example("afternoon");

function milestone(project: string, patch: Partial<Milestone> = {}): Milestone {
  const template = AFTERNOON.milestones.find((m) => m.project === "FGA");
  assert.ok(template);
  return { ...template, project, ...patch };
}

function bodyOf(milestones: readonly Milestone[]): StateBody {
  return { ...AFTERNOON, milestones };
}

const MIDDLE_DOT = String.fromCharCode(0xb7);

describe("overviewModel", () => {
  it("puts GO TO KEYBOARD first, then one Card for each milestone neither red nor done, in the server's order", () => {
    const model = overviewModel(AFTERNOON);
    const keys = model.items.map((item) => (item.kind === "keyboard" ? "keyboard" : titleOf(item.milestone)));
    assert.deepEqual(keys, ["keyboard", "auth-refresh M3", "docs-site T02", "FGA T04", "mobile-onboarding M12"]);
    const keyboard = model.items[0];
    assert.ok(keyboard?.kind === "keyboard");
    assert.equal(keyboard.key, "*keyboard*");
    assert.deepEqual(keyboard.names, ["search-index T03"]);
    assert.equal(keyboard.first, milestoneKey("search-index", "T03"));
    assert.deepEqual(model.done, { count: 1, first: milestoneKey("localswim V2", "T06") });
    assert.equal(model.empty, "none");
  });

  it("lists every red milestone's Title line in GO TO KEYBOARD, and opens the first (UX-048, UX-054)", () => {
    const model = overviewModel(example("keyboard"));
    const keyboard = model.items[0];
    assert.ok(keyboard?.kind === "keyboard");
    assert.deepEqual(keyboard.names, ["localswim V2 T06", "search-index T03"]);
    assert.equal(keyboard.first, milestoneKey("localswim V2", "T06"));
    assert.equal(model.items.length, 2);
  });

  it("reserves no slot for GO TO KEYBOARD with nothing red (UX-277)", () => {
    const model = overviewModel(example("allgreen"));
    assert.equal(model.items.length, 3);
    assert.ok(model.items.every((item) => item.kind === "card"));
    assert.deepEqual(model.done, { count: 0, first: null });
  });

  it("gives a done milestone no slot, even with a stale ask, and ranks it above red (UX-173, UX-174)", () => {
    const model = overviewModel(
      bodyOf([milestone("finished", { color: "done", reason: "done", needs_me: "A stale ask" }), milestone("open")]),
    );
    assert.equal(model.items.length, 1);
    assert.equal(model.done.count, 1);
    assert.equal(model.done.first, milestoneKey("finished", "T04"));
  });

  it("knows the two empty states (UX-176, UX-207)", () => {
    assert.equal(overviewModel(example("empty")).empty, "no_reports");
    const done = overviewModel(bodyOf([milestone("a", { color: "done" }), milestone("b", { color: "done" })]));
    assert.equal(done.empty, "nothing_running");
    assert.equal(done.items.length, 0);
    const red = overviewModel(bodyOf([milestone("a", { color: "red" }), milestone("b", { color: "done" })]));
    assert.equal(red.empty, "none");
  });
});

describe("slotGeometry", () => {
  const cards = (n: number): StateBody => bodyOf(Array.from({ length: n }, (_, i) => milestone(`p${String(i)}`)));

  it("draws the phone's 3/6 grid: thirds of the area, then sixths from the fourth slot on (UX-141, UX-143)", () => {
    const area = 763;
    for (const n of [1, 2, 3]) {
      const geometry = slotGeometry(overviewModel(cards(n)), area, "phone");
      assert.equal(geometry.half, false);
      assert.equal(geometry.slot, (area - 2 * GAP) / 3);
    }
    for (const n of [4, 6, 7]) {
      const geometry = slotGeometry(overviewModel(cards(n)), area, "phone");
      assert.equal(geometry.half, true);
      assert.equal(geometry.slot, (area - 5 * GAP) / 6);
    }
    assert.equal(slotGeometry(overviewModel(cards(4)), area, "laptop").half, true, "A laptop keeps the phone's grid.");
  });

  it("draws the iPad's 4/9 grid (UX-219)", () => {
    const area = 900;
    assert.equal(slotGeometry(overviewModel(cards(4)), area, "tablet").half, false);
    assert.equal(slotGeometry(overviewModel(cards(4)), area, "tablet").slot, (area - 3 * GAP) / 4);
    const nine = slotGeometry(overviewModel(cards(9)), area, "tablet");
    assert.equal(nine.half, true);
    assert.equal(nine.slot, (area - 8 * GAP) / 9);
  });

  it("counts GO TO KEYBOARD as a slot, and red milestones as one (UX-143)", () => {
    const reds = [milestone("r1", { color: "red" }), milestone("r2", { color: "red" })];
    assert.equal(slotGeometry(overviewModel(bodyOf([...reds, milestone("a"), milestone("b")])), 700, "phone").half, false);
    assert.equal(
      slotGeometry(overviewModel(bodyOf([...reds, milestone("a"), milestone("b"), milestone("c")])), 700, "phone").half,
      true,
    );
  });

  it("never shrinks a slot below its content minimum (UX-142, UX-170)", () => {
    assert.equal(slotGeometry(overviewModel(cards(7)), 389, "phone").slot, HALF_FLOOR);
    assert.equal(slotGeometry(overviewModel(cards(3)), 200, "phone").slot, FULL_FLOOR);
  });

  it("places each slot one slot and a gap below the last", () => {
    const geometry = slotGeometry(overviewModel(cards(3)), 763, "phone");
    assert.equal(geometry.top(0), 0);
    assert.equal(geometry.top(2), 2 * (geometry.slot + GAP));
  });

  it("leaves the GO CODE REVIEW line 38 px: the 10 px gap and a 28.2 px line, in whole px as 1.0 does (UX-175)", () => {
    assert.equal(DONE_ROOM, 38);
  });
});

describe("rtrSize", () => {
  it("is 52 px in a full slot and about 33.4 px in a half one, between 18 and 52 (UX-145)", () => {
    assert.equal(rtrSize((763 - 20) / 3), 52);
    assert.ok(Math.abs(rtrSize((763 - 50) / 6) - 33.4) < 0.1);
    assert.equal(rtrSize(40), 18);
  });
});

describe("the words on a Card", () => {
  const now = AFTERNOON.now;

  it("names each reason (UX-038, UX-040, UX-042, UX-225, UX-270)", () => {
    assert.equal(blurbOf(milestone("a", { color: "yellow", reason: "running_late" }), now), "Running late");
    assert.equal(blurbOf(milestone("a", { color: "yellow", reason: "toss_up" }), now), "Toss-up");
    assert.equal(blurbOf(milestone("a", { color: "gray", reason: "too_early" }), now), "Too early to call");
    assert.equal(blurbOf(milestone("a", { color: "green", reason: "on_time" }), now), null);
  });

  it("words a stall by the server's active minutes, whatever the clock says (UX-225)", () => {
    const stalled = milestone("a", { color: "yellow", reason: "stalled", active_minutes_since_move: 50.4 });
    assert.equal(blurbOf(stalled, now), "No move in 50m of work");
    assert.equal(blurbOf(stalled, now + 3600), "No move in 50m of work");
    assert.equal(blurbOf({ ...stalled, active_minutes_since_move: 725 }, now), "No move in 12h 05m of work");
  });

  it("says how long a silent agent has been silent, by the page's clock (UX-148)", () => {
    const silent = milestone("a", { color: "gray", reason: "silent", updated_at: now - 1920 });
    assert.equal(blurbOf(silent, now), "Agent silent for 32m");
    assert.equal(blurbOf({ ...silent, mode: "count_and_time" }, now), "Agent silent for 32m");
  });

  it("words a small block by its count and hours (UX-131, UX-282)", () => {
    const [under, over] = example("small-blocks").milestones;
    assert.ok(under && over);
    assert.equal(blurbOf(under, now), `0 of 1 done ${MIDDLE_DOT} 0.75 of 2.0 hrs`);
    assert.equal(blurbOf(over, now), `1 of 2 done ${MIDDLE_DOT} 2.6 of 2.0 hrs`);
    assert.equal(figureOf(under), null);
  });

  it("shows the RTR to two decimals, the hand only on yellow and green, and nothing without an RTR", () => {
    assert.deepEqual(figureOf(milestone("a")), { rtr: "1.25", bin: "sharp_up" });
    const gray = milestone("a", { color: "gray", reason: "too_early" });
    assert.deepEqual(figureOf(gray), { rtr: "1.25", bin: null });
    assert.equal(figureOf({ ...gray, metrics: { ...gray.metrics, rtr: null } }), null);
  });

  it("joins red names by a middle dot, counts the done, and words the empty states", () => {
    assert.equal(namesOf(["a T1", "b T2"]), `a T1 ${MIDDLE_DOT} b T2`);
    assert.equal(doneLine(2), `GO CODE REVIEW ${MIDDLE_DOT} 2`);
    assert.equal(emptyWords("no_reports"), "No reports yet today.");
    assert.equal(emptyWords("nothing_running"), "Nothing running.");
    assert.equal(emptyWords("none"), null);
  });
});
