// Overview checks around the warning line's glide (localswim swimcoach #0088; UX-235): when no card may
// move, what a glide leaves behind, and turning the iPad in the middle of one. The glide itself is
// overview-warn-glide.ts's.
import assert from "node:assert/strict";
import type { UiCase, UiContext } from "../types.ts";
import { arm, movesOf, release, stepOn, untilHeld, watchGlides } from "./overview-glide-kit.ts";
import { board, fillers, MINUTE_MS, openWith, pollOnce, settle } from "./overview-kit.ts";
import { areaOf, healthOf, probe } from "./overview-probe.ts";
import {
  almostOffline,
  fits,
  MID_EXIT_MS,
  offline,
  slotsAndBar,
  TURNS_OFFLINE_MS,
  untilOffline,
} from "./overview-warn-glide.ts";
import { tapDot } from "./project-support.ts";

const SIX = 6;
const NINE = 9;
// biome-ignore lint/security/noSecrets: page script text; its punctuation reads as high entropy.
const SLOT = "document.querySelector('#pages .cards').style.getPropertyValue('--slot')";
const LANDSCAPE = { width: 1180, height: 820 };
const PORTRAIT = { width: 820, height: 1180 };

/** Page source: notes every change to the document from now on. */
const CHANGES = `(() => {
  window.__changes = [];
  new MutationObserver((r) => window.__changes.push(...r.map((m) => m.type + ' ' + m.target.nodeName)))
    .observe(document, { subtree: true, childList: true, attributes: true, characterData: true });
})()`;

function slotOf(ctx: UiContext): Promise<string> {
  return probe<string>(ctx.page, SLOT);
}

/** Turns the iPad, and waits until the page has fitted the slots to it. */
async function turn(ctx: UiContext, size: { width: number; height: number }): Promise<void> {
  const was = await slotOf(ctx);
  await ctx.page.setViewportSize(size);
  await ctx.page.waitForFunction(`${SLOT} !== ${JSON.stringify(was)}`);
}

const warnStillCases: UiCase[] = [
  {
    ids: ["UX-235"],
    title:
      "No card glides for a first render in STALE, a new duration, or a new state whose line is as tall",
    device: "ipad",
    async run(ctx) {
      await watchGlides(ctx);
      await openWith(ctx, ctx.example("stale"));
      assert.deepEqual(await movesOf(ctx), [], "The first render glides nothing.");
      const stale = await areaOf(ctx.page);
      await untilOffline(ctx);
      const off = await healthOf(ctx.page);
      assert.equal((await areaOf(ctx.page)).top, stale.top, "Both lines are one line tall.");
      await ctx.advance(2 * MINUTE_MS);
      await settle(ctx);
      assert.notEqual((await healthOf(ctx.page)).warn, off.warn, "The outage's duration moved on.");
      assert.deepEqual(await movesOf(ctx), [], "Neither change glides anything.");
    },
  },
  {
    ids: ["UX-235", "UX-190"],
    title: "Under reduced motion the cards land at once as the warning line comes and goes",
    async run(ctx) {
      await watchGlides(ctx);
      await ctx.page.emulateMedia({ reducedMotion: "reduce" });
      await offline(ctx, board(ctx, fillers(SIX)));
      await fits(ctx);
      ctx.answer({ body: board(ctx, fillers(SIX)) });
      await pollOnce(ctx);
      assert.equal((await healthOf(ctx.page)).warnShown, false);
      await fits(ctx);
      assert.deepEqual(await movesOf(ctx), []);
    },
  },
  {
    ids: ["UX-235", "UX-190"],
    title:
      "With a project display on screen no card glides for the warning line, and the overview fits on return",
    async run(ctx) {
      await watchGlides(ctx);
      await openWith(ctx, board(ctx, fillers(SIX)));
      await tapDot(ctx.page, 1);
      await untilOffline(ctx);
      assert.deepEqual(await movesOf(ctx), []);
      await tapDot(ctx.page, 0);
      await fits(ctx);
    },
  },
  {
    ids: ["UX-235", "UX-110"],
    title: "After a glide no style is left behind, and a steady poll changes nothing",
    async run(ctx) {
      await offline(ctx, board(ctx, slotsAndBar(SIX)));
      // One body for both polls: a new one carries new times, which the displays' charts write out.
      ctx.answer({ body: board(ctx, slotsAndBar(SIX)) });
      await pollOnce(ctx);
      const left = await probe<(string | null)[]>(
        ctx.page,
        "['#pages', '#warn', '#pages .page'].map((s) => q(s).getAttribute('style'))",
      );
      assert.deepEqual(left, [null, null, null]);
      await ctx.page.evaluate(CHANGES);
      await pollOnce(ctx);
      assert.deepEqual(await ctx.page.evaluate<string[]>("window.__changes"), []);
    },
  },
  {
    ids: ["UX-235", "UX-221"],
    title: "Turning the iPad while the cards glide refits them at once to where they then rest",
    device: "ipad",
    async run(ctx) {
      await watchGlides(ctx);
      await openWith(ctx, board(ctx, slotsAndBar(NINE)));
      await almostOffline(ctx);
      await arm(ctx);
      await ctx.advance(TURNS_OFFLINE_MS);
      await untilHeld(ctx);
      await stepOn(ctx, MID_EXIT_MS);
      await turn(ctx, LANDSCAPE);
      await turn(ctx, PORTRAIT);
      const midGlide = await slotOf(ctx);
      await release(ctx);
      await settle(ctx);
      assert.equal(await slotOf(ctx), midGlide, "The fit mid-glide was the last one needed.");
      await fits(ctx);
    },
  },
];

export { warnStillCases };
