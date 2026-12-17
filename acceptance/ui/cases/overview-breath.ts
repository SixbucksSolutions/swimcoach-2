// Overview checks, area F: the LIVE dot and GO TO KEYBOARD breathe in step (MVP-11 A), and a good poll
// never makes them jump (localswim #0087). CSS animations run on the browser's own time, not the page
// clock, so these cases read animation state, and every wait for a breath is a wait in real time.
import assert from "node:assert/strict";
import type { UiCase, UiContext } from "../types.ts";
import { near, openWith, pause, pollOnce, settle } from "./overview-kit.ts";
import { cardsOf, healthOf, probe, runningBreaths } from "./overview-probe.ts";

/** Past the old 30 s breath (UX-197): a breath that still runs here outlasts it. */
const PAST_OLD_BREATH_MS = 40_000;
/** The LIVE window (75 s, UX-234), the 1 s tick and the 0.3 s fade all fit inside the breath. */
const LIVE_WINDOW_AND_TICK_MS = 76_300;
const CYCLE_MS = 2000;
const BREATH_MS = 80_000;
/** Where in the cycle a poll is asked for: its answer then lands mid-breath, as the dot brightens. */
const ASK_AT_MS = 700;
/** A poll that lands this far from either end of the cycle would snap a breath set back to its start. */
const MID_BREATH_MS = 300;
/** Longer than main.js waits before it tries a held-back paint again. */
const PAINT_RETRY_MS = 400;

/** Both breaths at one moment, with the browser's animation clock: one frame of the timeline. */
interface Moment {
  readonly clock: number;
  readonly dot: number;
  readonly slot: number;
  /** What paints the dot, and GO TO KEYBOARD, besides the breath's time. */
  readonly dotPaint: Paint;
  readonly slotPaint: Paint;
}

/**
 * Every animation on an element, and the breath's keyframes and cycle. With the breath's time, this is
 * the whole of what animations do to the element's brightness. Its own color and opacity, and those of
 * what it stands in, are not here: other cases hold them.
 */
interface Paint {
  readonly animations: number;
  readonly frames: readonly unknown[];
  readonly cycle: unknown;
}

/** The breaths just before the page acts on a poll's answer, and just after. */
interface Landing {
  readonly before: Moment;
  readonly after: Moment;
}

/**
 * Records both breaths around every good poll. It wraps Response.prototype.json, the platform's last
 * step before the page has the answer: it looks, hands the answer over, and looks again in the next
 * task, once the page has acted on it. MessageChannel starts that task, because the page clock is
 * paused and holds every timer.
 *
 * It MUST NOT compare opacities. While the browser's compositor runs an animation, WebKit's
 * getComputedStyle gives the opacity of the instant it is asked, but currentTime is the last frame's. So
 * two reads in one frame differ though nothing jumped: 0.581 and then 0.608 at one currentTime, in one
 * page task (localswim #0095; docs/qualification/webkit-host-failures.md, E9). The breath's time and its
 * keyframes are exact, and they decide the opacity.
 */
const RECORDER = `
(() => {
  window.__landings = [];
  const breath = (e) => e?.getAnimations().find((a) => a instanceof CSSAnimation);
  const paint = (e) => ({ animations: e?.getAnimations().length ?? 0, frames: breath(e)?.effect.getKeyframes() ?? [], cycle: breath(e)?.effect.getTiming() ?? null });
  window.__moment = () => {
    const dot = document.querySelector('#health i');
    const slot = [...document.querySelectorAll('#pages .cards .pc')].find((c) => c.textContent.includes('GO TO KEYBOARD'));
    return { clock: document.timeline.currentTime, dot: breath(dot)?.currentTime ?? null, slot: breath(slot)?.currentTime ?? null, dotPaint: paint(dot), slotPaint: paint(slot) };
  };
  const real = Response.prototype.json;
  Response.prototype.json = async function () {
    const body = await real.call(this);
    const before = window.__moment();
    const { port1, port2 } = new MessageChannel();
    port1.onmessage = () => { window.__landings.push({ before, after: window.__moment() }); port1.close(); };
    port2.postMessage(null);
    return body;
  };
})();
`;

/** Both breaths now; the recorder MUST be installed. */
function momentOf(ctx: UiContext): Promise<Moment> {
  return probe<Moment>(ctx.page, "window.__moment()");
}

/** Every landing since the last read, and clears the record. */
function landingsOf(ctx: UiContext): Promise<Landing[]> {
  return probe<Landing[]>(ctx.page, "window.__landings.splice(0)");
}

/**
 * How far a breath was set back between two moments, in ms: what it ran short of the browser's
 * animation clock. 0 when nothing touched it, whatever the time between them.
 */
function setBack({ before, after }: Landing, who: "dot" | "slot"): number {
  return after.clock - before.clock - (after[who] - before[who]);
}

/** Waits in real time for more than a cycle, until the breath is ASK_AT_MS into one. */
async function untilRising(ctx: UiContext): Promise<void> {
  const { dot } = await momentOf(ctx);
  await pause(CYCLE_MS + ((ASK_AT_MS - (dot % CYCLE_MS) + CYCLE_MS) % CYCLE_MS));
}

/**
 * Asserts a poll set both breaths back by whole cycles and changed nothing else that paints them, so
 * neither moved on screen.
 */
function noJump(landing: Landing): void {
  const { before, after } = landing;
  for (const who of ["dot", "slot"] as const) {
    const back = setBack(landing, who);
    const cycles = Math.round(back / CYCLE_MS);
    assert.ok(cycles >= 1, `The poll gives the ${who}'s breath its run again (${back} ms back).`);
    near(back, cycles * CYCLE_MS, 1, `The ${who} goes back by whole cycles`);
    assert.ok(after[who] < CYCLE_MS + after.clock - before.clock + 1, "To its first cycle.");
  }
  near(after.slot, after.dot, 1, "GO TO KEYBOARD is on the dot's clock as the poll lands");
  for (const who of ["dotPaint", "slotPaint"] as const) {
    assert.equal(before[who].animations, 1, "The breath alone paints it.");
    assert.deepEqual(after[who], before[who], "The poll leaves the breath itself as it was.");
  }
}

/** Whether a poll landed where a breath set back to its first frame would visibly snap. */
function midBreath({ before }: Landing): boolean {
  const phase = before.dot % CYCLE_MS;
  return phase > MID_BREATH_MS && phase < CYCLE_MS - MID_BREATH_MS;
}

/** Both breaths' current times, read in one page task so they share one frame of the timeline. */
function breathTimes(ctx: UiContext): Promise<[number, number]> {
  return probe<[number, number]>(ctx.page, "breaths()");
}

async function inStep(ctx: UiContext, when: string): Promise<number> {
  const [dot, slot] = await breathTimes(ctx);
  near(dot, slot, 1, `The dot and GO TO KEYBOARD agree ${when}`);
  return dot;
}

/** A finger goes down on the displays or lifts; WebKit cannot construct a Touch (project-support.ts). */
async function finger(ctx: UiContext, type: "touchstart" | "touchend"): Promise<void> {
  await ctx.page.evaluate(
    `document.querySelector("#pages").dispatchEvent(new Event("${type}", { bubbles: true }))`,
  );
}

async function running(ctx: UiContext): Promise<{ dot: number; slot: number }> {
  const { dot } = await healthOf(ctx.page);
  const kbd = (await cardsOf(ctx.page)).find((c) => c.name === "GO TO KEYBOARD");
  return {
    dot: runningBreaths(dot).length,
    slot: runningBreaths(kbd?.animations ?? []).length,
  };
}

const breathCases: UiCase[] = [
  {
    ids: ["UX-211"],
    title:
      "The LIVE dot and GO TO KEYBOARD breathe in step: same 2 s ease-in-out cycle, 40 cycles, same clock",
    async run(ctx) {
      await openWith(ctx, ctx.example("afternoon"));
      const { dot } = await healthOf(ctx.page);
      const kbd = (await cardsOf(ctx.page)).find((c) => c.name === "GO TO KEYBOARD");
      const [dotBreath] = runningBreaths(dot);
      const [slot] = runningBreaths(kbd?.animations ?? []);
      assert.ok(dotBreath && slot, "Both breathe.");
      for (const a of [dotBreath, slot]) {
        assert.equal(a.end, BREATH_MS, "Forty cycles of 2 s, 80 s in all.");
        assert.ok(
          a.end > LIVE_WINDOW_AND_TICK_MS,
          "The breath outlasts the 75 s LIVE window, its 1 s tick and the 0.3 s fade (UX-233).",
        );
      }
      assert.equal((await healthOf(ctx.page)).dotCss.timing, "ease-in-out");
      assert.equal(kbd?.css.timing, "ease-in-out");
      await inStep(ctx, "after load");
    },
  },
  {
    ids: ["UX-072", "UX-076"],
    title: "Each good poll restarts both breaths together, and they stay in phase between polls",
    async run(ctx) {
      await ctx.page.addInitScript(RECORDER);
      await openWith(ctx, ctx.example("afternoon"));
      await inStep(ctx, "after load");
      await untilRising(ctx);
      await ctx.advance(1000);
      await inStep(ctx, "between polls");
      const before = await momentOf(ctx);
      assert.ok(before.dot > CYCLE_MS, `The breath has run for a while (${before.dot} ms).`);
      await pollOnce(ctx);
      await inStep(ctx, "after a poll");
      const landing = { before, after: await momentOf(ctx) };
      for (const who of ["dot", "slot"] as const) {
        const back = setBack(landing, who);
        assert.ok(
          back > CYCLE_MS - 1,
          `A good poll restarts the ${who}'s breath (${back} ms back).`,
        );
      }
    },
  },
  {
    ids: ["UX-233"],
    title:
      "A good poll that lands mid-breath never makes the LIVE dot or GO TO KEYBOARD jump: both keep their place in the cycle",
    async run(ctx) {
      await ctx.page.addInitScript(RECORDER);
      await openWith(ctx, ctx.example("afternoon"));
      await landingsOf(ctx);
      for (let poll = 0; poll < 3; poll += 1) {
        // biome-ignore lint/performance/noAwaitInLoops: each poll lands before the next is asked for
        await untilRising(ctx);
        await pollOnce(ctx);
      }
      const landings = await landingsOf(ctx);
      assert.equal(landings.length, 3, "Three good polls landed.");
      assert.ok(landings.some(midBreath), "At least one landed mid-breath.");
      for (const landing of landings) {
        noJump(landing);
      }
    },
  },
  {
    ids: ["UX-233"],
    title:
      "A good poll while a finger holds the paint back makes neither breath jump, and GO TO KEYBOARD stays on the dot's clock",
    async run(ctx) {
      await ctx.page.addInitScript(RECORDER);
      await openWith(ctx, ctx.example("afternoon"));
      await landingsOf(ctx);
      await untilRising(ctx);
      // The dots show a paint at once; a card that leaves is still on screen for its exit (UX-250).
      const dots = ctx.page.locator("#dots button");
      const count = await dots.count();
      const body = ctx.example("afternoon");
      body.milestones = (body.milestones as { project: string }[]).filter(
        (m) => m.project !== "FGA",
      );
      ctx.answer({ body });
      await finger(ctx, "touchstart");
      await pollOnce(ctx);
      const [landing, ...more] = await landingsOf(ctx);
      assert.ok(landing && more.length === 0, "One good poll landed.");
      assert.equal(await dots.count(), count, "The paint waits for the finger.");
      noJump(landing);
      await inStep(ctx, "while the paint waits");
      const held = await momentOf(ctx);
      await finger(ctx, "touchend");
      await ctx.advance(PAINT_RETRY_MS);
      assert.equal(await dots.count(), count - 1, "The paint follows the finger.");
      const painted = { before: held, after: await momentOf(ctx) };
      near(setBack(painted, "dot"), 0, 1, "The late paint leaves the dot alone");
      near(setBack(painted, "slot"), 0, 1, "And GO TO KEYBOARD with it");
    },
  },
  {
    ids: ["UX-074"],
    title: "GO TO KEYBOARD breathes only while the box says LIVE: not in STALE, not in OFFLINE",
    async run(ctx) {
      await openWith(ctx, ctx.example("stale"));
      assert.equal((await healthOf(ctx.page)).label, "STALE");
      assert.deepEqual(await running(ctx), { dot: 0, slot: 0 }, "Both are still in STALE.");
      await openWith(ctx, ctx.example("afternoon"));
      assert.deepEqual(await running(ctx), { dot: 1, slot: 1 }, "Both breathe in LIVE.");
      ctx.answer({ fail: "abort" });
      await ctx.page.clock.fastForward(120_000);
      await ctx.advance(1000);
      await settle(ctx);
      assert.equal((await healthOf(ctx.page)).label, "OFFLINE");
      assert.deepEqual(await running(ctx), { dot: 0, slot: 0 }, "Both are still in OFFLINE.");
    },
  },
  {
    ids: ["UX-075"],
    title: "Under reduced motion nothing breathes and the page does not fade in, even while LIVE",
    async run(ctx) {
      await ctx.page.emulateMedia({ reducedMotion: "reduce" });
      await openWith(ctx, ctx.example("afternoon"));
      assert.equal((await healthOf(ctx.page)).label, "LIVE");
      assert.ok(
        (await cardsOf(ctx.page)).some((c) => c.name === "GO TO KEYBOARD"),
        "GO TO KEYBOARD is on the board.",
      );
      assert.deepEqual(await running(ctx), { dot: 0, slot: 0 }, "Neither breathes.");
      assert.equal(
        await probe<string>(ctx.page, "cs(q('#health i')).opacity"),
        "1",
        "The still LIVE dot is lit, not the dim dot of the other states.",
      );
      await pollOnce(ctx);
      assert.deepEqual(await running(ctx), { dot: 0, slot: 0 }, "A good poll starts no breath.");
      assert.equal(await probe<string>(ctx.page, "cs(document.body).transitionDuration"), "0s");
      // Reduced motion turned on over a running breath: the next poll MUST NOT bring that breath back.
      await ctx.page.emulateMedia({ reducedMotion: "no-preference" });
      await pollOnce(ctx);
      assert.deepEqual(await running(ctx), { dot: 1, slot: 1 }, "Both breathe without it.");
      await ctx.page.emulateMedia({ reducedMotion: "reduce" });
      await pollOnce(ctx);
      assert.deepEqual(await running(ctx), { dot: 0, slot: 0 }, "Neither breath comes back.");
    },
  },
  {
    ids: ["UX-233"],
    title:
      "The dot breathes through the LIVE window, a frozen page stops breathing by itself within 80 s of the last good poll, and the next good poll starts both breaths again",
    async run(ctx) {
      await openWith(ctx, ctx.example("afternoon"));
      assert.deepEqual(await running(ctx), { dot: 1, slot: 1 });
      // The page clock is paused, so no poll comes: this is a page whose script has frozen. The
      // animations run on real time, so the waits are real.
      await pause(PAST_OLD_BREATH_MS);
      assert.deepEqual(await running(ctx), { dot: 1, slot: 1 }, "Both still breathe at 40 s.");
      await pause(BREATH_MS - PAST_OLD_BREATH_MS + 1000);
      assert.deepEqual(await running(ctx), { dot: 0, slot: 0 }, "Both have stopped by 81 s.");
      // The page wakes, as an iPad's does: no page time has passed, so the box still says LIVE.
      await pollOnce(ctx);
      assert.deepEqual(await running(ctx), { dot: 1, slot: 1 }, "A good poll starts both again.");
      await inStep(ctx, "after they start again");
    },
  },
];

export { breathCases };
