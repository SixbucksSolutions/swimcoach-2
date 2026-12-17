// Overview checks, the page that reloads itself on a retired API date (UX-236, localswim #0089): a 404
// reloads it once, and once only while the 404s go on. The sign-in reload (UX-154) is in
// overview-health.ts.
import assert from "node:assert/strict";
import type { UiCase, UiContext } from "../types.ts";
import { COLOR, MINUTE_MS, openWith, POLL_MS, pollOnce, settle } from "./overview-kit.ts";
import { untilLabel, waitFor } from "./overview-nav.ts";
import { cardsOf, healthOf } from "./overview-probe.ts";

const SEVENTY_SECONDS_MS = 70_000;
/** The page reloads itself at most once per this much page time for one reason. */
const RELOAD_GAP_MS = 5 * MINUTE_MS;
/** The Health box before the first good poll: U+2026, the ellipsis. */
const WAITING = String.fromCharCode(8230);

/** Counts the page's loads of "/" from now on, its own reloads included. */
function countLoads(ctx: UiContext): { count: () => number } {
  let seen = 0;
  ctx.page.on("request", (r) => {
    if (r.isNavigationRequest() && new URL(r.url()).pathname === "/") {
      seen += 1;
    }
  });
  return { count: () => seen };
}

/**
 * Moves page time on by `ms`, in which the page MUST start its reload number `nth`, and waits until
 * the new document has loaded. The load event is what tells it from the old one, whose box still reads
 * what it read.
 */
async function advanceToReload(
  ctx: UiContext,
  loads: { count: () => number },
  nth: number,
  ms: number,
): Promise<void> {
  const loaded = ctx.page.waitForEvent("load");
  // If the assert below throws first, this wait still settles later; never as an unhandled rejection.
  loaded.catch(() => undefined);
  await ctx.advance(ms);
  assert.ok(await waitFor(async () => loads.count() === nth), `The page starts reload ${nth}.`);
  await loaded;
}

/** Page time since `start`, in ms. */
function msSince(ctx: UiContext, start: number): number {
  return (ctx.now() - start) * 1000;
}

/** The API date moved and the server serves a page that knows the new one (UX-236). */
const retiredCases: UiCase[] = [
  {
    ids: ["UX-236"],
    title: "A 404 reloads the page once, and it comes back LIVE when the board answers",
    async run(ctx) {
      await openWith(ctx, ctx.example("afternoon"));
      const loads = countLoads(ctx);
      ctx.answer({ fail: 404 });
      // The new page asks a path the server serves: the board answers from its first poll on.
      ctx.page.once("framenavigated", () => ctx.answer({ body: ctx.example("afternoon") }));
      await advanceToReload(ctx, loads, 1, POLL_MS);
      assert.ok(await untilLabel(ctx, "LIVE"), "The reloaded page reads LIVE.");
      assert.ok((await cardsOf(ctx.page)).length > 0, "The reloaded page draws the board.");
      assert.equal((await healthOf(ctx.page)).warnShown, false);
      await pollOnce(ctx);
      await pollOnce(ctx);
      assert.equal((await healthOf(ctx.page)).label, "LIVE");
      assert.equal(loads.count(), 1, "One reload, and no more once the board answers.");
    },
  },
  {
    ids: ["UX-236"],
    title:
      "404s that go on after the reload: OFFLINE after 75 s, never SIGN IN, and no second reload inside 5 minutes",
    async run(ctx) {
      await openWith(ctx, ctx.example("afternoon"));
      const loads = countLoads(ctx);
      ctx.answer({ fail: 404 });
      await advanceToReload(ctx, loads, 1, POLL_MS);
      const reloadedAt = ctx.now();
      // Every poll up to 70 s is a 404, and the box waits for its first good one.
      while (msSince(ctx, reloadedAt) + POLL_MS < SEVENTY_SECONDS_MS) {
        // biome-ignore lint/performance/noAwaitInLoops: each poll follows the one before it
        await pollOnce(ctx);
        assert.equal((await healthOf(ctx.page)).label, WAITING, "Not OFFLINE yet, nor SIGN IN.");
      }
      await ctx.advance(80_000 - msSince(ctx, reloadedAt));
      await settle(ctx);
      const off = await healthOf(ctx.page);
      assert.equal(off.label, "OFFLINE");
      assert.equal(off.bg, COLOR.offline);
      assert.equal(off.warn, "Can't reach the board for 1m.");
      assert.equal(off.pagesOpacity, 0.4);
      await pollOnce(ctx);
      await pollOnce(ctx);
      // To one second short of the 5 minutes: still the one reload, and OFFLINE.
      await ctx.advance(RELOAD_GAP_MS - 1000 - msSince(ctx, reloadedAt));
      await settle(ctx);
      assert.equal((await healthOf(ctx.page)).label, "OFFLINE");
      assert.equal(loads.count(), 1, "No second reload inside 5 minutes.");
      // Past them a 404 reloads once more, and this time the board answers.
      ctx.page.once("framenavigated", () => ctx.answer({ body: ctx.example("afternoon") }));
      await advanceToReload(ctx, loads, 2, POLL_MS + 1000);
      assert.ok(await untilLabel(ctx, "LIVE"), "The page comes back LIVE.");
    },
  },
];

export { retiredCases };
