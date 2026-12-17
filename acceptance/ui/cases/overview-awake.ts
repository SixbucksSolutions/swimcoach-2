// Overview checks, keeping the screen on (localswim #0095; UX-213 on the phone, UX-217 on the iPad). The
// browser's wake lock is replaced by a recorder, so these cases prove when the page holds a lock; that a
// held lock keeps a real screen lit is the ledger's manual check. Long waits jump the page clock.
import assert from "node:assert/strict";
import type { UiCase, UiContext } from "../types.ts";
import { MINUTE_MS, openWith, pageErrors, settle } from "./overview-kit.ts";
import { cardsOf, healthOf } from "./overview-probe.ts";
import { setInView } from "./overview-stand-ins.ts";

/** Takes `navigator.wakeLock` over, before any page script: `granting` says whether a request succeeds. */
const LOCKS = `
(() => {
  const w = { asked: 0, held: 0, granting: true };
  window.__wake = w;
  class Lock extends EventTarget {
    constructor() { super(); this.released = false; this.type = 'screen'; this.onrelease = null; w.held += 1; }
    release() {
      if (!this.released) {
        this.released = true;
        w.held -= 1;
        const e = new Event('release');
        this.onrelease?.(e);
        this.dispatchEvent(e);
      }
      return Promise.resolve();
    }
  }
  const locks = [];
  const wakeLock = {
    request() {
      w.asked += 1;
      if (!w.granting || document.visibilityState !== 'visible') {
        return Promise.reject(new DOMException('Refused', 'NotAllowedError'));
      }
      const lock = new Lock();
      locks.push(lock);
      return Promise.resolve(lock);
    },
  };
  Object.defineProperty(Navigator.prototype, 'wakeLock', { configurable: true, get: () => wakeLock });
  // A browser drops every lock when the page leaves view.
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'visible') { for (const l of locks) { l.release(); } }
  }, true);
})();
`;
/** A browser with no wake locks at all. */
const NO_LOCKS =
  "Object.defineProperty(Navigator.prototype, 'wakeLock', { configurable: true, get: () => undefined });";

interface Wake {
  /** How many locks the page has asked for. */
  readonly asked: number;
  /** How many it holds now. */
  readonly held: number;
}

function wakeOf(ctx: UiContext): Promise<Wake> {
  return ctx.page.evaluate<Wake>("({ asked: window.__wake.asked, held: window.__wake.held })");
}

/** Asserts whether the page holds the screen on now: one lock or none. */
async function holds(ctx: UiContext, held: 0 | 1, when: string): Promise<void> {
  assert.equal((await wakeOf(ctx)).held, held, when);
}

/** Jumps page time on, firing each due timer once, then lets the page finish what they started. */
async function jump(ctx: UiContext, minutes: number): Promise<void> {
  await ctx.page.clock.fastForward(minutes * MINUTE_MS);
  await settle(ctx);
}

/** A touch that goes nowhere: the Health box. */
async function touch(ctx: UiContext): Promise<void> {
  await ctx.page.locator("#health").click();
  await settle(ctx);
}

const awakeCases: UiCase[] = [
  {
    ids: ["UX-213"],
    title:
      "On the phone the page holds the screen on from its load until 30 minutes after the last touch, then lets go until a touch, a key or a return to view",
    async run(ctx) {
      await ctx.page.addInitScript(LOCKS);
      await openWith(ctx, ctx.example("afternoon"));
      await holds(ctx, 1, "Held on load, with no touch.");
      await jump(ctx, 29);
      await holds(ctx, 1, "Held 29 minutes after the load.");
      await touch(ctx);
      await jump(ctx, 29);
      await holds(ctx, 1, "Held 29 minutes after a touch, 58 after the load.");
      await jump(ctx, 2);
      await holds(ctx, 0, "Let go 31 minutes after the touch.");
      await jump(ctx, 2);
      await holds(ctx, 0, "And not taken again by itself.");
      await touch(ctx);
      await holds(ctx, 1, "Taken again on a touch.");
      await jump(ctx, 31);
      await holds(ctx, 0, "Let go again.");
      await ctx.page.keyboard.press("Shift");
      await settle(ctx);
      await holds(ctx, 1, "Taken again on a key press.");
      await jump(ctx, 31);
      await holds(ctx, 0, "Let go again.");
      await setInView(ctx, false);
      await setInView(ctx, true);
      await settle(ctx);
      await holds(ctx, 1, "Taken again on a return to view.");
    },
  },
  {
    ids: ["UX-217"],
    title:
      "On the iPad the page holds the screen on for as long as it is in view, touched or not, and again on each return",
    device: "ipad",
    async run(ctx) {
      await ctx.page.addInitScript(LOCKS);
      await openWith(ctx, ctx.example("afternoon"));
      await holds(ctx, 1, "Held on load.");
      await jump(ctx, 31);
      await jump(ctx, 149);
      assert.deepEqual(await wakeOf(ctx), { asked: 1, held: 1 }, "One lock, held for three hours.");
      await setInView(ctx, false);
      await settle(ctx);
      await holds(ctx, 0, "The browser dropped it as the page left view.");
      await setInView(ctx, true);
      await settle(ctx);
      await holds(ctx, 1, "Taken again on the return.");
    },
  },
  {
    ids: ["UX-213"],
    title:
      "A browser that refuses the wake lock, or has none, gets the same page with no message, and a refused page asks again on a touch",
    async run(ctx) {
      const errors = pageErrors(ctx);
      await ctx.page.addInitScript(LOCKS);
      await ctx.page.addInitScript("window.__wake.granting = false;");
      await openWith(ctx, ctx.example("afternoon"));
      const refused = await asShown(ctx);
      assert.equal((await wakeOf(ctx)).held, 0, "Refused.");
      const { asked } = await wakeOf(ctx);
      await ctx.page.evaluate("void (window.__wake.granting = true)");
      await touch(ctx);
      assert.ok((await wakeOf(ctx)).asked > asked, "A touch asks again.");
      await holds(ctx, 1, "And this time it is granted.");
      await ctx.page.addInitScript(NO_LOCKS);
      await openWith(ctx, ctx.example("afternoon"));
      await touch(ctx);
      assert.deepEqual(await asShown(ctx), refused, "The page without wake locks is the same.");
      assert.equal(refused.label, "LIVE");
      assert.equal(refused.warn, "", "No message.");
      assert.deepEqual(errors, [], "No script error.");
    },
  },
];

/** What the viewer sees of the board and its health. */
async function asShown(ctx: UiContext): Promise<{ label: string; warn: string; cards: string[] }> {
  const { label, warn } = await healthOf(ctx.page);
  return { label, warn, cards: (await cardsOf(ctx.page)).map((c) => c.name) };
}

export { awakeCases };
