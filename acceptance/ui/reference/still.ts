// Holds a page still for a render (reference.ts): everything that moves once has moved, and everything
// that repeats (the LIVE dot's and GO TO KEYBOARD's breaths) is stopped at one known frame. It asks the
// browser for its animations, so it needs no name of the page's.
import { setTimeout as sleep } from "node:timers/promises";
import type { UiContext } from "../types.ts";

const STEP_MS = 50;
const STEP_PAGE_MS = 20;
const LIMIT_STEPS = 200;
/** A fade can start another as it ends (UX-274), so the page counts as still after this many looks. */
const QUIET_LOOKS = 4;

/** Page source: finishes or holds every animation and transition; returns how many were still moving. */
function holdSource(breathAt: number): string {
  return `(() => {
    let moving = 0;
    for (const a of document.getAnimations()) {
      if (a.effect.getComputedTiming().iterations > 1) {
        if (a.playState !== "paused" || a.currentTime !== ${breathAt}) { moving += 1; }
        a.pause();
        a.currentTime = ${breathAt};
      } else if (a.playState !== "finished") {
        moving += 1;
        a.finish();
      }
    }
    return moving;
  })()`;
}

/**
 * Holds the page still, every breath at `breathAt` ms into its cycle. The page clock is paused, so no
 * poll comes to start one again.
 */
async function holdStill(ctx: UiContext, breathAt: number): Promise<void> {
  let quiet = 0;
  for (let step = 0; step < LIMIT_STEPS; step += 1) {
    // biome-ignore lint/performance/noAwaitInLoops: each look follows the one before it
    if ((await ctx.page.evaluate<number>(holdSource(breathAt))) === 0) {
      quiet += 1;
    } else {
      quiet = 0;
    }
    if (quiet === QUIET_LOOKS) {
      return;
    }
    await sleep(STEP_MS);
    await ctx.advance(STEP_PAGE_MS);
  }
  throw new Error("The page did not come to rest.");
}

export { holdStill };
