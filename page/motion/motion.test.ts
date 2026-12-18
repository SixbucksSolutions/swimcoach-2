// The overview's motion as the overview drives it, on a stand-in for the page (docs/design.md, section 2.15): the
// drawing again that takes a copy out starts no move and draws no copy, so it cannot loop. The stand-in draws only
// what the motion asks of OverviewDom, and the animations are counted, not run.
import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, it } from "node:test";
import type { Milestone } from "../../shared/contract.ts";
import type { OverviewModel, SlotGeometry, SlotItem } from "../overview/api.ts";
import type { Ghost, MotionGate, OverviewDom, OverviewFrame } from "./api.ts";
import { createOverviewMotion } from "./motion.ts";

const GAP = 10;

function geometry(slot: number): SlotGeometry {
  return { half: false, slot, top: (index) => index * (slot + GAP) };
}

function card(key: string): SlotItem {
  return { kind: "card", key, milestone: {} as Milestone };
}

function frame(keys: readonly string[], done = 0): OverviewFrame {
  const model: OverviewModel = {
    items: keys.map(card),
    done: { count: done, first: done > 0 ? "done" : null },
    empty: "none",
  };
  return { model, geometry: geometry(200) };
}

class FakeAnimation {
  playState: "running" | "finished" | "idle" = "running";
  currentTime = 0;
  readonly listeners = new Map<string, (() => void)[]>();
  readonly element: FakeElement;
  constructor(element: FakeElement) {
    this.element = element;
  }
  addEventListener(type: string, listener: () => void): void {
    this.listeners.set(type, [...(this.listeners.get(type) ?? []), listener]);
  }
  private fire(type: string): void {
    for (const listener of this.listeners.get(type) ?? []) {
      listener();
    }
  }
  finish(): void {
    this.playState = "finished";
    this.fire("finish");
  }
  cancel(): void {
    if (this.playState === "running") {
      this.playState = "idle";
      this.fire("cancel");
    }
  }
  getTiming(): { delay: number } {
    return { delay: 0 };
  }
}

/** Every animation started, in order. */
let started: FakeAnimation[] = [];

class FakeElement {
  top = 0;
  height = 0;
  scrollTop = 0;
  readonly style: Record<string, string> = {};
  readonly name: string;
  constructor(name: string) {
    this.name = name;
  }
  getBoundingClientRect(): DOMRect {
    const { top, height } = this;
    return { top, bottom: top + height, left: 0, right: 380, width: 380, height, x: 0, y: top } as DOMRect;
  }
  querySelector(): null {
    return null;
  }
  closest(): FakeElement {
    return section;
  }
  addEventListener(): void {}
  animate(): FakeAnimation {
    const anim = new FakeAnimation(this);
    started.push(anim);
    return anim;
  }
  getAnimations(): FakeAnimation[] {
    return started.filter((anim) => anim.playState === "running");
  }
}

let section = new FakeElement("section");

/** The overview as far as the motion sees it: it draws a frame with the copies the motion asks for. */
class Stand {
  readonly motion = createOverviewMotion();
  played: OverviewFrame | null = null;
  next: OverviewFrame;
  ghosts: readonly Ghost[] = [];
  redraws = 0;
  gate: MotionGate = { firstRender: false, reduced: false, hidden: false, onOverview: true };
  readonly pages = new FakeElement("pages");
  readonly cards = new FakeElement("cards");
  readonly dom: OverviewDom;

  constructor(first: OverviewFrame) {
    this.next = first;
    const self = this;
    this.dom = {
      pages: this.pages,
      warn: new FakeElement("warn"),
      cards: this.cards,
      doneBar: null,
      card: (key: string) => (self.drawnKeys().includes(key) ? self.element(key) : null),
      ghost: (key: string) => (self.ghosts.some((ghost) => ghost.key === key) ? self.element(`ghost:${key}`) : null),
      redraw: () => {
        self.redraws += 1;
        self.draw(self.next);
      },
    } as unknown as OverviewDom;
    this.draw(first, { ...this.gate, firstRender: true });
  }

  private readonly elements = new Map<string, FakeElement>();

  element(key: string): FakeElement {
    let found = this.elements.get(key);
    if (found === undefined) {
      found = new FakeElement(key);
      this.elements.set(key, found);
    }
    return found;
  }

  drawnKeys(): string[] {
    return this.next.model.items.map((item) => item.key);
  }

  /** One drawing, as the overview's onDraw and render() make it: measure, the copies, then play. */
  draw(next: OverviewFrame, gate: MotionGate = this.gate): void {
    this.motion.measure(this.dom);
    this.next = next;
    this.ghosts = this.motion.leaving(this.played, next);
    next.model.items.forEach((item, index) => {
      const element = this.element(item.key);
      element.top = next.geometry.top(index);
      element.height = next.geometry.slot;
    });
    this.motion.play(this.played, next, this.dom, gate);
    this.played = next;
  }
}

/** Lets the microtasks the motion queued run. */
async function settle(): Promise<void> {
  for (let turn = 0; turn < 5; turn += 1) {
    await Promise.resolve();
  }
}

const saved: Record<string, unknown> = {};

beforeEach(() => {
  started = [];
  section = new FakeElement("section");
  for (const name of ["HTMLElement", "window", "document", "getComputedStyle"]) {
    saved[name] = Reflect.get(globalThis, name);
  }
  Object.assign(globalThis, {
    HTMLElement: FakeElement,
    window: { innerWidth: 402, innerHeight: 874 },
    document: { documentElement: { clientWidth: 402 } },
    getComputedStyle: () => ({ fontSize: "0px", paddingTop: "0px", paddingBottom: "0px", marginTop: "0px" }),
  });
});

afterEach(() => {
  for (const [name, value] of Object.entries(saved)) {
    Reflect.set(globalThis, name, value);
  }
});

describe("Taking a copy out", () => {
  it("Draws again once the exit ends, and that drawing starts no move and draws no copy", async () => {
    const stand = new Stand(frame(["alpha", "bravo", "charlie"]));
    assert.equal(started.length, 0, "The first drawing moves nothing");

    stand.draw(frame(["alpha", "charlie"]));
    assert.deepEqual(
      stand.ghosts.map((ghost) => ghost.key),
      ["bravo"],
    );
    const exit = started.find((anim) => anim.element.name === "ghost:bravo");
    assert.ok(exit !== undefined, "The copy of bravo leaves");
    const moves = started.length;

    exit.finish();
    assert.equal(stand.redraws, 0, "Not drawn again inside the finish itself");
    await settle();
    assert.equal(stand.redraws, 1, "Drawn again once");
    assert.deepEqual(stand.ghosts, [], "The drawing again draws no copy");
    assert.equal(started.length, moves, "The drawing again starts no move");

    await settle();
    assert.equal(stand.redraws, 1, "And it does not draw again after that");
  });

  it("A drawing again of the same frame plays nothing", async () => {
    const stand = new Stand(frame(["alpha", "bravo"]));
    stand.dom.redraw();
    stand.dom.redraw();
    await settle();
    assert.equal(started.length, 0);
    assert.deepEqual(stand.ghosts, []);
    assert.equal(stand.redraws, 2, "Only the two asked for");
  });

  it("An exit that ends after the overview has gone is harmless", async () => {
    const stand = new Stand(frame(["alpha", "bravo", "charlie"]));
    stand.draw(frame(["alpha", "charlie"]));
    const exit = started.find((anim) => anim.element.name === "ghost:bravo");
    assert.ok(exit !== undefined);
    stand.gate = { ...stand.gate, onOverview: false };
    exit.finish();
    await settle();
    assert.equal(stand.redraws, 1);
    assert.deepEqual(stand.ghosts, [], "No copy is left");
    assert.ok(
      started.every((anim) => anim.playState !== "running"),
      "Nothing moves",
    );
  });

  it("While hidden, the copy is taken out at once and nothing loops", async () => {
    const stand = new Stand(frame(["alpha", "bravo", "charlie"]));
    stand.draw(frame(["alpha", "charlie"]));
    const exit = started.find((anim) => anim.element.name === "ghost:bravo");
    assert.ok(exit !== undefined);
    stand.gate = { ...stand.gate, hidden: true };
    stand.draw(frame(["alpha", "charlie"]));
    assert.equal(exit.playState, "idle", "The exit ends");
    exit.finish();
    await settle();
    assert.equal(stand.redraws, 1, "One drawing again takes the copy out");
    assert.deepEqual(stand.ghosts, []);
    await settle();
    assert.equal(stand.redraws, 1);
  });
});
