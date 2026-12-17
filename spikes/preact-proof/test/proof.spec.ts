// The three proofs of localswim #0118, in WebKit. Run with `npm test`, which takes the host's WebKit lock.
//
// The page is served by `page.route()`, which is also the stub that answers its polls. The page's clock is
// Playwright's, so the test sends each 5 s poll by hand; CSS animations and `animate()` run on the browser's own time.

import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { expect, type Page, test } from "@playwright/test";

const HERE = dirname(fileURLToPath(import.meta.url));
const SPIKE = join(HERE, "..");
const ORIGIN = "http://spike.test";
const STATE_PATH = "/api/2026-12-15/state";

interface Card {
  id: string;
  title: string;
  blurb?: string;
  kbd?: boolean;
}

const card = (id: string, blurb = `Blurb of ${id}`): Card => ({ id, title: `Project ${id}`, blurb });
const KBD: Card = { id: "kbd", title: "GO TO KEYBOARD", blurb: "Project K", kbd: true };

/** Measured numbers, written out at the end for docs/proofs/preact.md. */
const measured: Record<string, unknown> = {};
test.afterAll(() => {
  console.log(`MEASURED ${JSON.stringify(measured)}`);
});

// Runs in the page before any of its scripts: records every animate() call and every DOM change.
function recorder(): void {
  type Call = { el: Element; keyframes: Keyframe[]; options: KeyframeAnimationOptions; anim: Animation };
  type Mut = { type: string; target: string; added: number; removed: Node[]; at: number };
  const w = window as unknown as { __calls: Call[]; __muts: Mut[] };
  w.__calls = [];
  w.__muts = [];
  const real = Element.prototype.animate;
  Element.prototype.animate = function (this: Element, keyframes, options) {
    const anim = real.call(this, keyframes, options);
    w.__calls.push({ el: this, keyframes: keyframes as Keyframe[], options: options as KeyframeAnimationOptions, anim });
    return anim;
  };
  const describe = (n: Node): string =>
    n instanceof Element ? `${n.tagName.toLowerCase()}${n.id ? `#${n.id}` : ""}.${n.className}` : `#text in ${describe(n.parentNode as Node)}`;
  document.addEventListener("DOMContentLoaded", () => {
    new MutationObserver((records) => {
      for (const r of records) {
        w.__muts.push({
          type: r.type,
          target: describe(r.target),
          added: r.addedNodes.length,
          removed: [...r.removedNodes],
          at: document.timeline.currentTime as number,
        });
      }
    }).observe(document, { subtree: true, childList: true, attributes: true, characterData: true });
  });
}

async function open(page: Page, cards: Card[]) {
  const stub = { cards, calls: 0 };
  const files: Record<string, string> = { "/": "index.html", "/style.css": "style.css", "/main.js": "dist/main.js" };
  await page.route(`${ORIGIN}/**`, async (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path === STATE_PATH) {
      stub.calls++;
      return route.fulfill({ json: { cards: stub.cards } });
    }
    const file = files[path];
    if (!file) return route.fulfill({ status: 404 });
    return route.fulfill({ body: readFileSync(join(SPIKE, file)), contentType: contentType(file) });
  });
  await page.addInitScript(recorder);
  await page.clock.install();
  await page.goto(`${ORIGIN}/`);
  await expect.poll(() => page.evaluate(() => window.__polls)).toBe(1);

  /** Answers the next poll with `next` and waits until the page has drawn it. */
  const poll = async (next: Card[]) => {
    stub.cards = next;
    const n = await page.evaluate(() => window.__polls);
    await page.clock.runFor(5000);
    await expect.poll(() => page.evaluate(() => window.__polls)).toBe(n + 1);
  };
  /** Forgets the DOM changes and animate() calls seen so far. */
  const reset = () =>
    page.evaluate(() => {
      const w = window as unknown as { __calls: unknown[]; __muts: unknown[] };
      w.__calls.length = 0;
      w.__muts.length = 0;
    });
  const muts = () =>
    page.evaluate(() =>
      (window as unknown as { __muts: { type: string; target: string; added: number; removed: Node[] }[] }).__muts.map(
        (m) => ({ type: m.type, target: m.target, added: m.added, removed: m.removed.length }),
      ),
    );
  return { stub, poll, reset, muts };
}

function contentType(file: string): string {
  if (file.endsWith(".html")) return "text/html";
  if (file.endsWith(".css")) return "text/css";
  return "text/javascript";
}

/** Each card's top, by id, as laid out with every scripted move finished. */
function tops(page: Page) {
  return page.evaluate(() => {
    const out: Record<string, number> = {};
    for (const el of document.querySelectorAll<HTMLElement>(".cards > .pc")) out[el.dataset.id ?? ""] = el.getBoundingClientRect().top;
    return out;
  });
}

/** Keeps a handle on every card's element, and on both breaths, so later checks can compare identity. */
function keepHandles(page: Page) {
  return page.evaluate(() => {
    const w = window as unknown as { __kept: Record<string, Element>; __breaths: Animation[] };
    w.__kept = {};
    for (const el of document.querySelectorAll<HTMLElement>(".cards > .pc")) w.__kept[el.dataset.id ?? ""] = el;
    const dot = document.querySelector("#health i");
    if (dot) w.__kept["#health i"] = dot;
    w.__breaths = [dot, document.querySelector(".pc.kbd")].map(
      (el) => el?.getAnimations().find((a) => a instanceof CSSAnimation) as Animation,
    );
  });
}

/** The ids of the kept elements that are no longer the element on the page for that id. */
function lostIdentity(page: Page) {
  return page.evaluate(() => {
    const w = window as unknown as { __kept: Record<string, Element> };
    const lost: string[] = [];
    for (const [id, el] of Object.entries(w.__kept)) {
      const now = id === "#health i" ? document.querySelector(id) : document.querySelector(`.cards > .pc[data-id="${id}"]`);
      if (now && now !== el) lost.push(id);
    }
    return lost;
  });
}

const scripted = (page: Page) =>
  page.evaluate(() => document.getAnimations().filter((a) => !(a instanceof CSSAnimation)).length);

test("1. A poll whose answer has not changed touches no element", async ({ page }) => {
  const cards = [KBD, card("A"), card("B"), card("C"), card("D")];
  const { poll, reset, muts } = await open(page, cards);
  await expect(page.locator(".cards > .pc")).toHaveCount(5);
  await reset();

  // Ten steady polls. Each answer is a new object with the same content, so Preact compares every node.
  for (let i = 0; i < 10; i++) await poll(structuredClone(cards));
  expect(await muts()).toEqual([]);
  expect(await page.evaluate(() => (window as unknown as { __calls: unknown[] }).__calls.length)).toBe(0);
  measured.steadyPolls = 10;
  measured.steadyMutations = (await muts()).length;

  // The observer is proven able to see a change: one new blurb is exactly one text node written.
  const changed = structuredClone(cards);
  (changed[2] as Card).blurb = "A new blurb";
  await poll(changed);
  const seen = await muts();
  expect(seen).toEqual([{ type: "characterData", target: "#text in span.", added: 0, removed: 0 }]);
  expect(await page.evaluate(() => (window as unknown as { __calls: unknown[] }).__calls.length)).toBe(0);
  measured.oneBlurbChangedMutations = seen;
});

test("2. Elements keep their identity, and a running breath is not restarted or made to jump", async ({ page }) => {
  const { poll } = await open(page, [KBD, card("A"), card("B"), card("C"), card("D")]);
  await expect(page.locator(".pc.kbd")).toHaveCount(1);
  await keepHandles(page);

  const steps: [string, Card[]][] = [
    ["Another card's blurb changes", [KBD, card("A"), card("B", "New words"), card("C"), card("D")]],
    ["GO TO KEYBOARD's own blurb changes", [{ ...KBD, blurb: "Project K2" }, card("A"), card("B", "New words"), card("C"), card("D")]],
    ["A card arrives", [{ ...KBD, blurb: "Project K2" }, card("A"), card("B", "New words"), card("C"), card("D"), card("E")]],
    ["Cards below it change places", [{ ...KBD, blurb: "Project K2" }, card("C"), card("A"), card("B", "New words"), card("E"), card("D")]],
    ["A card leaves", [{ ...KBD, blurb: "Project K2" }, card("C"), card("B", "New words"), card("E"), card("D")]],
    ["Two leave and one arrives", [{ ...KBD, blurb: "Project K2" }, card("E"), card("D"), card("F")]],
  ];
  const errors: number[] = [];
  const phases: number[] = [];
  for (const [step, [what, next]] of steps.entries()) {
    // Send the poll at a chosen point of the cycle, a different one each step, away from both ends so that a restart
    // to the start of the cycle would show.
    const target = 400 + 200 * step;
    const phase = await page.evaluate(() => {
      const w = window as unknown as { __breaths: Animation[] };
      return ((w.__breaths[0] as Animation).currentTime as number) % 2000;
    });
    await page.waitForTimeout((target - phase + 2000) % 2000);
    const before = await page.evaluate(() => {
      const w = window as unknown as { __breaths: Animation[] };
      return { t: document.timeline.currentTime as number, ct: w.__breaths.map((a) => a.currentTime as number) };
    });
    await poll(next);
    const after = await page.evaluate(() => {
      const w = window as unknown as { __breaths: Animation[] };
      const found = [document.querySelector("#health i"), document.querySelector(".pc.kbd")].map((el) =>
        el?.getAnimations().find((a) => a instanceof CSSAnimation),
      );
      return {
        t: document.timeline.currentTime as number,
        ct: w.__breaths.map((a) => a.currentTime as number),
        same: found.map((a, i) => a === w.__breaths[i]),
        state: w.__breaths.map((a) => a.playState),
        timing: w.__breaths.map((a) => {
          const t = a.effect?.getTiming();
          return `${String(t?.duration)} x${String(t?.iterations)} ${t?.easing ?? ""}`;
        }),
        css: [document.querySelector("#health i"), document.querySelector(".pc.kbd")].map((el) =>
          el ? getComputedStyle(el).animationTimingFunction : "",
        ),
      };
    });
    expect(await lostIdentity(page), what).toEqual([]);
    expect(after.same, `${what}: the same CSSAnimation objects`).toEqual([true, true]);
    expect(after.state, what).toEqual(["running", "running"]);
    expect(after.timing, what).toEqual(["2000 x40 linear", "2000 x40 linear"]);
    expect(after.css, what).toEqual(["ease-in-out", "ease-in-out"]);
    // Where each breath is in its 2 s cycle moved on by exactly the time that passed: no jump.
    for (let i = 0; i < 2; i++) {
      const moved = (after.ct[i] as number) - (before.ct[i] as number) - (after.t - before.t);
      const off = Math.min(Math.abs(moved % 2000), 2000 - Math.abs(moved % 2000)); // ms from a whole number of cycles
      errors.push(off);
      expect(off, `${what}: breath ${i} jumped`).toBeLessThan(1);
    }
    // The two breathe in step (UX-211, UX-233).
    expect(Math.abs((after.ct[0] as number) - (after.ct[1] as number)), what).toBeLessThan(1);
    // The breath was really mid-cycle, so that a restart to 0 would have been seen.
    expect((after.ct[0] as number) % 2000, what).toBeGreaterThan(200);
    expect((after.ct[0] as number) % 2000, what).toBeLessThan(1800);
    phases.push(Math.round((after.ct[0] as number) % 2000));
    await page.evaluate(() => Promise.all(document.getAnimations().filter((a) => !(a instanceof CSSAnimation)).map((a) => a.finished)));
  }
  measured.breathSteps = steps.length;
  measured.breathMaxPhaseErrorMs = Math.max(...errors);
  measured.breathPhasesAfterPollMs = phases;
});

test("3a. A card that moves is moved with animate(), from its old place to its new one", async ({ page }) => {
  const { poll, reset, muts } = await open(page, [KBD, card("A"), card("B"), card("C"), card("D")]);
  await expect(page.locator(".cards > .pc")).toHaveCount(5);
  await keepHandles(page);
  const old = await tops(page);
  await reset();

  await poll([KBD, card("C"), card("A"), card("B"), card("D")]);
  const calls = await page.evaluate(() =>
    (window as unknown as { __calls: { el: HTMLElement; keyframes: Keyframe[]; options: KeyframeAnimationOptions }[] }).__calls.map(
      (c) => ({ id: c.el.dataset.id, keyframes: c.keyframes, options: c.options }),
    ),
  );
  // One call for each card that moved, none for those that did not.
  expect(calls.map((c) => c.id).sort()).toEqual(["A", "B", "C"]);
  for (const c of calls) {
    expect(c.options).toEqual({ duration: 300, easing: "ease-in-out", delay: 0, fill: "backwards" });
    expect(c.keyframes[1]).toEqual({ transform: "none" });
  }
  expect(await lostIdentity(page)).toEqual([]);
  const reordered = (await muts()).filter((m) => m.type === "childList");
  measured.reorderChildListRecords = reordered.length;

  // Halfway through, each moving card is between its old place and its new one.
  const mid = await page.evaluate(() => {
    for (const a of document.getAnimations()) {
      if (a instanceof CSSAnimation) continue;
      a.pause();
      a.currentTime = 150;
    }
    const out: Record<string, number> = {};
    for (const el of document.querySelectorAll<HTMLElement>(".cards > .pc")) out[el.dataset.id ?? ""] = el.getBoundingClientRect().top;
    return out;
  });
  await page.evaluate(() => {
    for (const a of document.getAnimations()) if (!(a instanceof CSSAnimation)) a.finish();
  });
  const now = await tops(page);
  const pxErrors: number[] = [];
  for (const c of calls) {
    const id = c.id ?? "";
    const from = c.keyframes[0]?.transform as string;
    const dy = Number(/translateY\((-?[\d.]+)px\)/.exec(from)?.[1]);
    // The first keyframe puts the card exactly where it was.
    pxErrors.push(Math.abs((now[id] as number) + dy - (old[id] as number)));
    expect(Math.abs((now[id] as number) + dy - (old[id] as number)), id).toBeLessThan(0.5);
    const lo = Math.min(old[id] as number, now[id] as number);
    const hi = Math.max(old[id] as number, now[id] as number);
    expect(mid[id] as number, `${id} halfway`).toBeGreaterThan(lo + 1);
    expect(mid[id] as number, `${id} halfway`).toBeLessThan(hi - 1);
  }
  expect(now.kbd).toBe(old.kbd);
  expect(now.D).toBe(old.D);
  // A move that has ended leaves nothing behind.
  expect(await scripted(page)).toBe(0);
  expect(await page.locator(".cards > .pc[style]").count()).toBe(0);
  measured.moveCalls = calls.length;
  measured.moveMaxPxError = Math.max(...pxErrors);
  measured.moveMid = Object.fromEntries(calls.map((c) => [c.id, [old[c.id ?? ""], mid[c.id ?? ""], now[c.id ?? ""]]]));
});

test("3b. A card that leaves plays its exit before it is removed, then the cards below glide up", async ({ page }) => {
  const { poll, reset } = await open(page, [KBD, card("A"), card("B"), card("C"), card("D")]);
  await expect(page.locator(".cards > .pc")).toHaveCount(5);
  await keepHandles(page);
  const old = await tops(page);
  await reset();

  await poll([KBD, card("A"), card("C"), card("D")]);
  const right = await page.evaluate(() => innerWidth);
  // Straight after the poll, B is still on the page: the same element, now a ghost, at its old place.
  const b = await page.evaluate(() => {
    const w = window as unknown as { __kept: Record<string, Element> };
    const el = w.__kept.B as HTMLElement;
    return { connected: el.isConnected, cls: el.className, top: el.getBoundingClientRect().top };
  });
  expect(b).toEqual({ connected: true, cls: "pc ghost", top: old.B });
  expect(await lostIdentity(page)).toEqual([]);

  const calls = await page.evaluate(() =>
    (window as unknown as { __calls: { el: HTMLElement; keyframes: Keyframe[]; options: KeyframeAnimationOptions }[] }).__calls.map(
      (c) => ({ id: c.el.dataset.id, keyframes: c.keyframes, options: c.options }),
    ),
  );
  expect(calls.map((c) => c.id)).toEqual(["B", "C", "D"]);
  expect(calls[0]?.options).toEqual({ duration: 300, easing: "ease-in", delay: 0 });
  expect(calls[0]?.keyframes[0]).toEqual({ transform: "none" });
  expect(calls[0]?.keyframes[1]?.transform).toMatch(/^translateX\(\d+px\)$/);
  // The cards below wait for the exit, then glide up into the gap.
  for (const c of calls.slice(1)) expect(c.options).toEqual({ duration: 300, easing: "ease-in-out", delay: 300, fill: "backwards" });

  // Wait for the exit to end on the browser's own time, and for the ghost to go.
  await expect.poll(() => page.evaluate(() => (window as unknown as { __kept: Record<string, Element> }).__kept.B?.isConnected)).toBe(false);
  const removal = await page.evaluate(() => {
    const w = window as unknown as {
      __kept: Record<string, Element>;
      __calls: { el: Element; anim: Animation }[];
      __muts: { removed: Node[]; at: number }[];
    };
    const el = w.__kept.B as Element;
    const exit = w.__calls.find((c) => c.el === el)?.anim as Animation;
    const removals = w.__muts.filter((r) => r.removed.includes(el));
    return { state: exit.playState, start: exit.startTime as number, at: removals.at(-1)?.at ?? -1, removals: removals.length };
  });
  expect(removal.state).toBe("finished");
  // Taken out once, and never moved: a move would show as a removal too.
  expect(removal.removals).toBe(1);
  expect(removal.at - removal.start).toBeGreaterThanOrEqual(300);
  measured.exitRemovedAfterMs = removal.at - removal.start;
  measured.exitGhostRemovalRecords = removal.removals;

  await page.evaluate(() => Promise.all(document.getAnimations().filter((a) => !(a instanceof CSSAnimation)).map((a) => a.finished)));
  const now = await tops(page);
  expect(now.C).toBe(old.B);
  expect(now.D).toBe(old.C);
  expect(await scripted(page)).toBe(0);
  expect(await page.locator(".ghost").count()).toBe(0);
  expect(await page.locator(".cards > .pc[style]").count()).toBe(0);
  measured.exitTranslateX = calls[0]?.keyframes[1]?.transform;
  measured.viewportWidth = right;
});

test("3c. The exit is seen halfway, and a poll that lands during it keeps it running", async ({ page }) => {
  const { poll } = await open(page, [KBD, card("A"), card("B"), card("C")]);
  await expect(page.locator(".cards > .pc")).toHaveCount(4);
  await keepHandles(page);
  const old = await page.evaluate(() => (document.querySelector('.pc[data-id="B"]') as Element).getBoundingClientRect().left);

  await poll([KBD, card("A"), card("C")]);
  // Hold every scripted move at 150 ms.
  const exitAnim = await page.evaluate(() => {
    for (const a of document.getAnimations()) {
      if (a instanceof CSSAnimation) continue;
      a.pause();
      a.currentTime = 150;
    }
    const w = window as unknown as { __kept: Record<string, Element> };
    return (w.__kept.B as Element).getBoundingClientRect().left;
  });
  expect(exitAnim).toBeGreaterThan(old + 1);

  // A poll lands mid-exit, with another change: the ghost and its exit are untouched.
  await poll([KBD, card("A", "Changed mid-exit"), card("C")]);
  const held = await page.evaluate(() => {
    const w = window as unknown as { __kept: Record<string, Element>; __calls: { el: Element; anim: Animation }[] };
    const el = w.__kept.B as Element;
    const exit = w.__calls.find((c) => c.el === el)?.anim as Animation;
    return { connected: el.isConnected, left: el.getBoundingClientRect().left, state: exit.playState, ct: exit.currentTime };
  });
  expect(held).toEqual({ connected: true, left: exitAnim, state: "paused", ct: 150 });
  expect(await lostIdentity(page)).toEqual([]);

  await page.evaluate(() => {
    for (const a of document.getAnimations()) if (!(a instanceof CSSAnimation)) a.play();
  });
  await expect.poll(() => page.evaluate(() => (window as unknown as { __kept: Record<string, Element> }).__kept.B?.isConnected)).toBe(false);
  await page.evaluate(() => Promise.all(document.getAnimations().filter((a) => !(a instanceof CSSAnimation)).map((a) => a.finished)));
  expect(await page.locator(".cards > .pc").evaluateAll((els) => els.map((e) => (e as HTMLElement).dataset.id))).toEqual(["kbd", "A", "C"]);
  expect(await scripted(page)).toBe(0);
});

test("3d. A GO TO KEYBOARD that leaves keeps its breath, unrestarted, through its exit", async ({ page }) => {
  const { poll } = await open(page, [KBD, card("A"), card("B")]);
  await expect(page.locator(".pc.kbd")).toHaveCount(1);
  await keepHandles(page);
  await page.waitForTimeout(700);
  await poll([card("A"), card("B")]);
  const r = await page.evaluate(() => {
    const w = window as unknown as { __kept: Record<string, Element>; __breaths: Animation[] };
    const el = w.__kept.kbd as Element;
    const breath = el.getAnimations().find((a) => a instanceof CSSAnimation);
    return { connected: el.isConnected, cls: el.className, same: breath === w.__breaths[1], ct: breath?.currentTime as number };
  });
  expect(r.connected).toBe(true);
  expect(r.cls).toBe("pc kbd ghost");
  expect(r.same).toBe(true);
  expect(r.ct).toBeGreaterThan(100);

  // Partway through: hold the exit at 150 ms, let the breath run on, and look again.
  const t0 = await page.evaluate(() => {
    const w = window as unknown as { __kept: Record<string, Element>; __calls: { el: Element; anim: Animation }[]; __breaths: Animation[] };
    const exit = w.__calls.find((c) => c.el === w.__kept.kbd)?.anim as Animation;
    exit.pause();
    exit.currentTime = 150;
    return { t: document.timeline.currentTime as number, ct: (w.__breaths[1] as Animation).currentTime as number };
  });
  await page.waitForTimeout(300);
  const m = await page.evaluate(() => {
    const w = window as unknown as { __kept: Record<string, Element>; __calls: { el: Element; anim: Animation }[]; __breaths: Animation[] };
    const el = w.__kept.kbd as Element;
    const exit = w.__calls.find((c) => c.el === el)?.anim as Animation;
    const breath = el.getAnimations().find((a) => a instanceof CSSAnimation);
    return {
      connected: el.isConnected,
      exit: [exit.playState, exit.currentTime],
      same: breath === w.__breaths[1],
      state: breath?.playState,
      t: document.timeline.currentTime as number,
      ct: breath?.currentTime as number,
    };
  });
  expect(m.connected).toBe(true);
  expect(m.exit).toEqual(["paused", 150]);
  expect(m.same).toBe(true);
  expect(m.state).toBe("running");
  // The breath moved on by exactly the time that passed while the exit was held: no restart and no jump.
  const moved = m.ct - t0.ct - (m.t - t0.t);
  expect(Math.min(Math.abs(moved % 2000), 2000 - Math.abs(moved % 2000))).toBeLessThan(1);
  expect(m.ct - t0.ct).toBeGreaterThan(200);

  await page.evaluate(() => {
    const w = window as unknown as { __kept: Record<string, Element>; __calls: { el: Element; anim: Animation }[] };
    w.__calls.find((c) => c.el === w.__kept.kbd)?.anim.play();
  });
  await expect.poll(() => page.evaluate(() => (window as unknown as { __kept: Record<string, Element> }).__kept.kbd?.isConnected)).toBe(false);
});

test("Finding: WebKit starts a CSS animation again when its element is moved in the document", async ({ page }) => {
  await open(page, [KBD, card("A")]);
  await expect(page.locator(".pc.kbd")).toHaveCount(1);
  await page.waitForTimeout(700);
  const r = await page.evaluate(() => {
    const el = document.querySelector(".pc.kbd") as Element;
    const before = el.getAnimations()[0];
    const ct = before?.currentTime;
    el.parentNode?.insertBefore(el, null); // the move a keyed reorder makes
    const after = el.getAnimations()[0];
    return { same: before === after, before: ct, after: after?.currentTime };
  });
  measured.domMoveRestartsBreath = r;
  expect(r.same).toBe(false);
  expect(r.after).toBe(0);
});
