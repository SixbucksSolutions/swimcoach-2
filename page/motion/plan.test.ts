// The overview's moves as data: which thing moves where, in which phase (docs/design.md, sections 2.15 and 4.4).
// Frames are made here by hand, so these tests run no other part's code.
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { Milestone } from "../../shared/contract.ts";
import type { OverviewModel, SlotGeometry, SlotItem } from "../overview/api.ts";
import type { OverviewFrame } from "./api.ts";
import {
  type DrawInput,
  type Exit,
  geometryChanged,
  glideOf,
  itemsChanged,
  type Move,
  type Painted,
  PHASE_MS,
  phases,
  planArea,
  planDraw,
  planRefit,
  px,
  type Resting,
} from "./plan.ts";

const GAP = 10;
// A Card's width on the phone, and what 1.0 moves by for it, measured on the running 1.0 (BEYOND_PX).
const WIDTH = 374;

function geometry(slot: number, half = false): SlotGeometry {
  return { half, slot, top: (index) => index * (slot + GAP) };
}

function card(key: string): SlotItem {
  return { kind: "card", key, milestone: {} as Milestone };
}

const KEYBOARD: SlotItem = { kind: "keyboard", key: "*keyboard*", names: ["echo"], first: "echo" };

function frame(items: readonly SlotItem[], slot: number, done = 0, half = false): OverviewFrame {
  const model: OverviewModel = { items, done: { count: done, first: done > 0 ? "done" : null }, empty: "none" };
  return { model, geometry: geometry(slot, half) };
}

/** Where each item of `from` is painted at rest. */
function atRest(from: OverviewFrame, font = 20): Map<string, Painted> {
  return new Map(
    from.model.items.map((item, index) => [
      item.key,
      { top: from.geometry.top(index), left: 0, height: from.geometry.slot, font },
    ]),
  );
}

function input(prev: OverviewFrame, next: OverviewFrame, patch: Partial<DrawInput> = {}): DrawInput {
  return {
    prev,
    next,
    painted: atRest(prev),
    restFont: new Map(next.model.items.map((item) => [item.key, 20])),
    exits: [],
    arrivalWidth: new Map(next.model.items.map((item) => [item.key, WIDTH])),
    barArrives: null,
    ...patch,
  };
}

function only(moves: readonly Move[], key: string, on: Move["on"] = "card"): Move {
  const found = moves.filter((move) => move.key === key && move.on === on);
  assert.equal(found.length, 1, `One move of ${key} on its ${on}.`);
  const [move] = found;
  assert.ok(move);
  return move;
}

function from(move: Move): string {
  return String(move.keyframes[0]?.transform);
}

describe("what changed", () => {
  it("a Card, GO TO KEYBOARD or the GO CODE REVIEW line coming or going is a change of items", () => {
    const two = frame([card("a"), card("b")], 100);
    assert.equal(itemsChanged(two, frame([card("a"), card("b")], 90)), false);
    assert.equal(itemsChanged(two, frame([card("b"), card("a")], 100)), true);
    assert.equal(itemsChanged(two, frame([KEYBOARD, card("a"), card("b")], 100)), true);
    assert.equal(itemsChanged(two, frame([card("a"), card("b")], 100, 1)), true);
  });

  it("a new count of done milestones alone changes nothing (UX-180)", () => {
    assert.equal(itemsChanged(frame([card("a")], 100, 1), frame([card("a")], 100, 2)), false);
  });

  it("the slots change with their size or their kind", () => {
    assert.equal(geometryChanged(geometry(100), geometry(100)), false);
    assert.equal(geometryChanged(geometry(100), geometry(90)), true);
    assert.equal(geometryChanged(geometry(100), geometry(100, true)), true);
  });
});

describe("a poll's motion (UX-181)", () => {
  it("skips a phase with nothing to do", () => {
    assert.deepEqual(phases(0, 0), { glide: 0, arrival: 0 });
    assert.deepEqual(phases(0, 2), { glide: 0, arrival: PHASE_MS });
    assert.deepEqual(phases(1, 0), { glide: PHASE_MS, arrival: PHASE_MS });
    assert.deepEqual(phases(1, 1), { glide: PHASE_MS, arrival: 2 * PHASE_MS });
  });

  it("a Card that joins slides in from the left after the cards below glide down (UX-177)", () => {
    const prev = frame([card("a"), card("b"), card("d")], 80, 0, true);
    const next = frame([card("a"), card("b"), card("c"), card("d")], 80, 0, true);
    const moves = planDraw(input(prev, next));
    assert.equal(
      moves.some((move) => move.key === "a" || move.key === "b"),
      false,
      "Cards above it do not move.",
    );
    const glide = only(moves, "d");
    assert.equal(from(glide), `translateY(${px(-90)})`);
    assert.deepEqual([glide.timing.easing, glide.timing.delay, glide.timing.fill], ["ease-in-out", 0, "backwards"]);
    const arrival = only(moves, "c");
    assert.equal(from(arrival), "translateX(-412px)", "1.0's: its width and 38 px.");
    assert.equal(arrival.keyframes[1]?.transform, "none");
    assert.deepEqual([arrival.timing.easing, arrival.timing.delay], ["ease-out", PHASE_MS]);
  });

  it("exits, then one glide that resizes across the 3/6 boundary, then arrivals", () => {
    const prev = frame([card("a"), card("b"), card("c"), card("d")], 80, 0, true);
    const next = frame([card("a"), card("d"), card("e")], 120);
    const exits: Exit[] = [
      { key: "b", kind: "card", top: 90, left: 14, width: WIDTH, height: 80 },
      { key: "c", kind: "card", top: 180, left: 14, width: WIDTH, height: 80 },
    ];
    const restFont = new Map([
      ["a", 24],
      ["d", 24],
      ["e", 24],
    ]);
    const moves = planDraw(input(prev, next, { exits, restFont }));
    for (const key of ["b", "c"]) {
      const exit = only(moves, key, "ghost");
      assert.deepEqual(exit.keyframes, [{ transform: "none" }, { transform: "translateX(412px)" }]);
      assert.deepEqual([exit.timing.easing, exit.timing.delay], ["ease-in", 0]);
    }
    const grow = only(moves, "d");
    assert.equal(grow.timing.delay, PHASE_MS);
    assert.equal(grow.keyframes[0]?.height, "80px");
    assert.equal(grow.keyframes[1]?.height, "var(--slot)");
    assert.equal(grow.keyframes[0]?.marginBottom, "calc(var(--slot) - 80px)");
    assert.equal(from(grow), `translateY(${px(270 - 130)})`, "From its old place: it glides up.");
    const font = only(moves, "d", "title");
    assert.deepEqual(font.keyframes, [{ fontSize: "20px" }, { fontSize: "24px" }]);
    assert.equal(font.timing.delay, PHASE_MS);
    const still = only(moves, "a");
    assert.equal(from(still), "translateY(0px)", "A glide that only resizes starts from translateY(0px).");
    assert.equal(only(moves, "e").timing.delay, 2 * PHASE_MS);
    assert.ok(moves.every((move) => move.timing.duration === PHASE_MS));
  });

  it("GO TO KEYBOARD takes the top slot: the cards above the gap glide down, those below stay (UX-250)", () => {
    const prev = frame(["a", "b", "c", "d", "e"].map(card), 80, 0, true);
    const next = frame([KEYBOARD, card("a"), card("b"), card("d"), card("e")], 80, 0, true);
    const moves = planDraw(input(prev, next, { exits: [{ key: "c", kind: "card", top: 180, left: 14, width: WIDTH, height: 80 }] }));
    assert.deepEqual(
      moves.filter((move) => move.role === "glide").map((move) => [move.key, from(move).startsWith("translateY(-")]),
      [
        ["a", true],
        ["b", true],
      ],
    );
    const drop = only(moves, "*keyboard*");
    assert.equal(from(drop), "translateY(-100%) translateY(-37px)", "From just above the card area, as 1.0 drops it.");
    assert.deepEqual([drop.timing.easing, drop.timing.delay], ["ease-out", 2 * PHASE_MS]);
  });

  it("GO TO KEYBOARD retracts up out of the card area by its height and 37 px, as 1.0's does (UX-179)", () => {
    const prev = frame([KEYBOARD, card("a")], 112.5);
    const next = frame([card("a")], 112.5);
    const exit: Exit = { key: "*keyboard*", kind: "keyboard", top: 0, left: 14, width: WIDTH, height: 112.5 };
    const moves = planDraw(input(prev, next, { exits: [exit] }));
    const leave = only(moves, "*keyboard*", "ghost");
    assert.equal(leave.keyframes[1]?.transform, "translateY(-149.5px)");
    assert.equal(leave.timing.easing, "ease-in");
  });

  it("the GO CODE REVIEW line rises from under the dots and sinks back under them, by its height and 38 px (UX-180)", () => {
    const two = [card("a"), card("b")];
    const rise = planDraw(input(frame(two, 120), frame(two, 110, 1), { barArrives: 38.1875 }));
    const up = only(rise, "donebar", "bar");
    assert.equal(from(up), "translateY(76.1875px)");
    assert.equal(up.timing.easing, "ease-out");
    assert.equal(up.timing.delay, PHASE_MS, "After the cards' glide to their smaller slots.");
    const sink = planDraw(
      input(frame(two, 110, 1), frame(two, 120), {
        exits: [{ key: "donebar", kind: "donebar", top: 800, left: 14, width: WIDTH, height: 38.1875 }],
      }),
    );
    const down = only(sink, "donebar", "barGhost");
    assert.equal(down.keyframes[1]?.transform, "translateY(76.1875px)");
    assert.equal(down.timing.easing, "ease-in");
  });

  it("a card painted where it rests does not move", () => {
    assert.deepEqual(glideOf("a", { top: 90.3, left: 0, height: 80.2, font: 20 }, 90, 80, 20, 0), []);
  });
});

describe("the slots' glide around the warning line (UX-235)", () => {
  it("each card glides from where it is painted, and the cards' heights glide together", () => {
    const cards: Resting[] = [0, 1, 2].map((index) => ({
      key: `k${String(index)}`,
      painted: { top: index * 110, left: 0, height: 100, font: 20 },
      waits: null,
      restFont: 20,
    }));
    const moves = planRefit(cards, geometry(90));
    assert.equal(moves.length, 3);
    for (const move of moves) {
      assert.deepEqual(move.keyframes, [
        { transform: "translateY(0px)", height: "100px" },
        { transform: "none", height: "var(--slot)" },
      ]);
      assert.deepEqual([move.timing.easing, move.timing.delay, move.timing.duration], ["ease-in-out", 0, PHASE_MS]);
    }
  });

  it("an arrival that still waits keeps its time, and its place until then", () => {
    const cards: Resting[] = [
      {
        key: "*keyboard*",
        painted: { top: -133, left: 0, height: 120, font: 24 },
        waits: { remaining: 450, keyboard: true },
        restFont: 24,
      },
      { key: "a", painted: { top: -100, left: 0, height: 100, font: 24 }, waits: null, restFont: 24 },
    ];
    const [drop, glide] = planRefit(cards, geometry(110));
    assert.ok(drop && glide);
    assert.deepEqual(drop.keyframes[0], {
      transform: "translateY(-133px)",
      height: "120px",
      marginBottom: "calc(var(--slot) - 120px)",
    });
    assert.deepEqual([drop.timing.easing, drop.timing.delay], ["ease-out", 450]);
    // Its room in the column is already the new slot's, so the card below starts from 120 px below the top.
    assert.equal(glide.keyframes[0]?.transform, "translateY(-220px)");
  });
});

describe("the card area's glide around the warning line (UX-235)", () => {
  it("as the line comes, #pages starts where it was and the section's padding keeps the slots' room", () => {
    const glide = planArea(-80, 14, 8, true);
    assert.deepEqual(glide.pages, [{ marginTop: "-80px" }, { marginTop: "0px" }]);
    assert.deepEqual(glide.section, [{ paddingBottom: "94px" }, { paddingBottom: "14px" }]);
    assert.equal(glide.inner, null);
    assert.deepEqual(glide.bar, [{ transform: "translateY(80px)" }, { transform: "none" }]);
    assert.deepEqual(glide.warn, [
      { clipPath: "inset(0px 0px 72px 0px)", offset: 0 },
      { clipPath: "inset(0px 0px 0px 0px)", offset: 0.9 },
      { clipPath: "inset(0px 0px 0px 0px)", offset: 1 },
    ]);
  });

  it("as the line goes, #pages keeps its height and the overview keeps its room below the cards", () => {
    const glide = planArea(80, 14, 8, false);
    assert.deepEqual(glide.pages, [
      { marginTop: "80px", marginBottom: "-80px" },
      { marginTop: "0px", marginBottom: "0px" },
    ]);
    assert.equal(glide.section, null);
    assert.deepEqual(glide.inner, [{ paddingBottom: "80px" }, { paddingBottom: "0px" }]);
    assert.deepEqual(glide.bar, [{ bottom: "80px" }, { bottom: "0px" }]);
    assert.equal(glide.warn, null);
  });

  it("as the line goes, the overview's room below the cards is rounded up to a whole px, as its section's height is", () => {
    const glide = planArea(79.875, 14, 8, false);
    assert.deepEqual(glide.pages, [
      { marginTop: "79.875px", marginBottom: "-79.875px" },
      { marginTop: "0px", marginBottom: "0px" },
    ]);
    assert.deepEqual(glide.inner, [{ paddingBottom: "80px" }, { paddingBottom: "0px" }]);
    assert.deepEqual(glide.bar, [{ bottom: "79.875px" }, { bottom: "0px" }]);
  });

  it("writes lengths to a millionth, whole for a 64th of a px, never as -0", () => {
    assert.equal(px(-0.0000001), "0px");
    assert.equal(px(118.828125), "118.828125px");
    assert.equal(px(0.1 + 0.2), "0.3px");
  });
});
