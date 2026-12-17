// Reads the overview frame by frame while the warning line comes or goes (localswim swimcoach #0088;
// UX-235). The moves run on the browser's own time, so reading them by the wall clock would race a busy
// host. Instead a script installed before the page's own looks at the page in the same task as the line
// changes, just before and just after, then pauses every move and steps it by hand. It wraps
// Element.prototype.animate and reads the rendered page; it never reads the page's code.
import assert from "node:assert/strict";
import type { UiContext } from "../types.ts";
import { pause } from "./overview-kit.ts";

const WAIT_STEP_MS = 25;
const WAIT_STEPS = 200;
/** How far each step moves every paused animation on, and how many steps outlast any draw's motion. */
const STEP_MS = 5;
const STEPS = 190;

const WATCH = `
(() => {
  const g = { at: null, armed: false, held: [], moves: [], before: null, after: null };
  window.__glide = g;
  const q = (s) => document.querySelector(s);
  const num = (v) => Number.parseFloat(v);
  const own = () => document.getAnimations().filter(
    (a) => !(a instanceof CSSAnimation) && !(a instanceof CSSTransition) && a.effect.target.id !== 'health');
  const endOf = (a) => a.effect.getComputedTiming().endTime;
  const part = (el, name, title) => {
    const r = el.getBoundingClientRect();
    return { name, top: r.top, left: r.left, height: r.height, font: title ? num(getComputedStyle(title).fontSize) : 0 };
  };
  // What is painted: every Card (GO TO KEYBOARD too), every leaving one, the GO CODE REVIEW line, the
  // card area's edges, and the bottom of the part of the warning line that shows.
  g.look = () => {
    const pages = q('#pages').getBoundingClientRect();
    const warn = q('#warn');
    let line = null;
    if (warn.textContent !== '') {
      const cut = /^inset\\(([^)]*)\\)/.exec(getComputedStyle(warn).clipPath);
      const sides = cut ? cut[1].split(' round ')[0].split(' ').map(num) : [0];
      const r = warn.getBoundingClientRect();
      const bottom = r.bottom - (sides[2] ?? sides[0]);
      line = bottom > r.top ? { top: r.top, bottom } : null;
    }
    const cards = [];
    const leaving = [];
    for (const el of document.querySelectorAll('#pages .pc')) {
      const title = el.querySelector('.nm b');
      const ghost = el.closest('.ghost') !== null;
      const gone = ghost && !el.getAnimations().some((a) => own().includes(a) && a.currentTime < endOf(a));
      if (!gone) { (ghost ? leaving : cards).push(part(el, title.textContent, title)); }
    }
    const bar = q('.donebar:not(.ghost)');
    return { areaTop: pages.top, areaBottom: pages.bottom, line, cards, leaving, bar: bar ? part(bar, 'GO CODE REVIEW', null) : null };
  };
  const seek = (a, t) => { if (t >= endOf(a)) { a.finish(); } else { a.currentTime = t; } };
  g.step = (ms) => {
    g.held = g.held.filter((a) => a.playState !== 'finished' && a.playState !== 'idle');
    for (const a of g.held) { seek(a, a.currentTime + ms); }
    return g.look();
  };
  g.release = () => { for (const a of own()) { a.finish(); } };
  g.arm = (at) => { Object.assign(g, { at, armed: true, held: [], moves: [], before: null, after: null }); };
  const real = Element.prototype.animate;
  Element.prototype.animate = function (frames, options) {
    const a = real.call(this, frames, options);
    const fades = frames[0].opacity !== undefined;
    if (!fades) { g.moves.push(this.id || this.className || this.tagName); }
    if (g.armed && this.id === 'health' && frames[0].opacity === 1) {
      // Registered before the page's own listener, so this looks just before the new state is written.
      a.addEventListener('finish', () => { g.before = g.look(); });
    } else if (g.armed && g.at !== null && g.before === null && !fades) {
      // A draw's own motion: held, and moved to the wanted moment once the draw is done.
      a.pause();
      queueMicrotask(() => seek(a, g.at));
    }
    return a;
  };
  document.addEventListener('DOMContentLoaded', () => {
    new MutationObserver(() => {
      if (g.armed && g.before !== null && g.after === null) {
        g.held = own();
        for (const a of g.held) { a.pause(); }
        g.after = g.look();
      }
    }).observe(q('#warn'), { childList: true, characterData: true, subtree: true });
  });
})();
`;

/** One thing on the overview, as painted: its box in CSS px and its Title line's font size. */
interface Part {
  readonly name: string;
  readonly top: number;
  readonly left: number;
  readonly height: number;
  readonly font: number;
}

/** The overview at one instant. */
interface Frame {
  /** The edges that cut the cards off. */
  readonly areaTop: number;
  readonly areaBottom: number;
  /** The part of the warning line that shows, or null when none does. */
  readonly line: { readonly top: number; readonly bottom: number } | null;
  readonly cards: readonly Part[];
  readonly leaving: readonly Part[];
  readonly bar: Part | null;
}

/** The line's change: the instant before it, the instant after it, and every step until all is still. */
interface Glide {
  readonly before: Frame;
  readonly after: Frame;
  readonly frames: readonly Frame[];
}

/** Installs the watcher; call it before the page opens. */
async function watchGlides(ctx: UiContext): Promise<void> {
  await ctx.page.addInitScript(WATCH);
}

/**
 * Makes the next change of the warning line one to step through. With `at`, the motion of a draw that
 * comes with it stands at that many ms when the line changes, whatever the host's speed.
 */
async function arm(ctx: UiContext, at: number | null = null): Promise<void> {
  await ctx.page.evaluate(`window.__glide.arm(${at})`);
}

/** Waits in real time until the armed change has happened and the page is paused at it. */
async function untilHeld(ctx: UiContext): Promise<void> {
  for (let step = 0; step < WAIT_STEPS; step += 1) {
    // biome-ignore lint/performance/noAwaitInLoops: each step looks, then waits in real time
    if (await ctx.page.evaluate<boolean>("window.__glide.after !== null")) {
      return;
    }
    await pause(WAIT_STEP_MS);
  }
  throw new Error("The warning line did not change.");
}

/** Moves every paused animation on by `ms` and reads the page there. */
function stepOn(ctx: UiContext, ms: number): Promise<Frame> {
  return ctx.page.evaluate<Frame>(`window.__glide.step(${ms})`);
}

/** Steps through the armed change to its end. */
async function glideOf(ctx: UiContext): Promise<Glide> {
  await untilHeld(ctx);
  return await ctx.page.evaluate<Glide>(
    `(() => { const g = window.__glide; const { before, after } = g;
      return { before, after, frames: Array.from({ length: ${STEPS} }, () => g.step(${STEP_MS})) }; })()`,
  );
}

/** Ends every move at once. */
async function release(ctx: UiContext): Promise<void> {
  await ctx.page.evaluate("window.__glide.release()");
}

/** What the page has asked to move since it was last armed (or opened), fades left out. */
function movesOf(ctx: UiContext): Promise<string[]> {
  return ctx.page.evaluate<string[]>("window.__glide.moves");
}

// ---- what a glide MUST look like ----

const PARTS = ["top", "left", "height", "font"] as const;
/** How far two looks at one instant MAY differ, in px. */
const SAME_PX = 0.6;
/**
 * The most of a path one step MAY cover. A 5 ms step of a 0.3 s ease covers 3% of it, and up to three
 * times that when the change found the ease part way and only the rest of its path is seen.
 */
const STEP_SHARE = 0.12;
/** What one step MAY add to that, in px: the browser rounds sizes and the scroll to whole pixels. */
const ROUNDING_PX = 1;

function everyPart(f: Frame): Part[] {
  const all = [...f.cards, ...f.leaving];
  if (f.bar !== null) {
    all.push(f.bar);
  }
  return all;
}

/** Asserts that nothing moved in the instant the line changed: no card, no leaving card, no edge. */
function noSnap(g: Glide): void {
  const after = new Map(everyPart(g.after).map((p) => [p.name, p]));
  for (const was of everyPart(g.before)) {
    const is = after.get(was.name);
    assert.ok(is, `${was.name} is still there as the line changes.`);
    for (const key of PARTS) {
      assert.ok(
        Math.abs(is[key] - was[key]) <= SAME_PX,
        `${was.name} keeps its ${key} as the line changes: ${was[key]}, then ${is[key]}.`,
      );
    }
  }
  assert.ok(
    Math.abs(g.after.areaTop - g.before.areaTop) <= SAME_PX,
    `The card area's top edge stays as the line changes: ${g.before.areaTop}, then ${g.after.areaTop}.`,
  );
}

/** Asserts that each card's place and size run on from frame to frame, with no jump. */
function smooth(g: Glide): void {
  const frames = [g.after, ...g.frames];
  for (const { name } of g.after.cards) {
    const path = frames.map((f) => f.cards.find((c) => c.name === name));
    for (const key of PARTS) {
      const values = path.map((p) => p?.[key] ?? Number.NaN);
      const most = STEP_SHARE * (Math.max(...values) - Math.min(...values)) + ROUNDING_PX;
      values.slice(1).forEach((value, i) => {
        const by = Math.abs(value - (values[i] ?? Number.NaN));
        assert.ok(by <= most, `${name}'s ${key} moves ${by} px at step ${i + 1}, at most ${most}.`);
      });
    }
  }
}

/**
 * Asserts that in every frame the named cards are whole: inside the card area, which cuts off what
 * leaves it, and clear of the part of the warning line that shows.
 */
function whole(g: Glide, names: readonly string[]): void {
  [g.after, ...g.frames].forEach((f, i) => {
    assert.ok(
      f.line === null || f.line.bottom <= f.areaTop,
      `Step ${i}: the line shows to ${f.line?.bottom}, above the card area at ${f.areaTop}.`,
    );
    for (const name of names) {
      const card = f.cards.find((c) => c.name === name);
      assert.ok(card, `Step ${i}: ${name} is on the overview.`);
      const bottom = card.top + card.height;
      assert.ok(
        card.top >= f.areaTop - SAME_PX && bottom <= f.areaBottom + SAME_PX,
        `Step ${i}: ${name} (${card.top} to ${bottom}) is inside ${f.areaTop} to ${f.areaBottom}.`,
      );
    }
  });
}

/** Asserts that a card still to arrive from above stays out of sight for `ms` after the line changes. */
function unseen(g: Glide, name: string, ms: number): void {
  g.frames.slice(0, Math.max(0, ms / STEP_MS)).forEach((f, i) => {
    const card = f.cards.find((c) => c.name === name);
    assert.ok(card, `Step ${i}: ${name} is on its way.`);
    const bottom = card.top + card.height;
    assert.ok(
      bottom <= f.areaTop + SAME_PX,
      `Step ${i}: ${name} ends at ${bottom}, above the card area at ${f.areaTop}.`,
    );
  });
}

export type { Frame, Glide, Part };
export {
  arm,
  glideOf,
  movesOf,
  noSnap,
  release,
  smooth,
  stepOn,
  unseen,
  untilHeld,
  watchGlides,
  whole,
};
