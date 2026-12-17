// Overview checks: the warning line comes and goes over a list too long for the card area and scrolled
// (localswim swimcoach #0088; UX-235). The slots' size and the list's end both change under the scroll,
// so this is where a card would jump; overview-warn-glide.ts has the lists that fit.
import assert from "node:assert/strict";
import type { Device, UiCase, UiContext } from "../types.ts";
import {
  arm,
  type Glide,
  glideOf,
  noSnap,
  smooth,
  watchGlides,
  whole,
} from "./overview-glide-kit.ts";
import { board, openWith } from "./overview-kit.ts";
import { areaOf, probe } from "./overview-probe.ts";
import {
  almostOffline,
  changeTo,
  rests,
  slotsAndBar,
  TURNS_OFFLINE_MS,
} from "./overview-warn-glide.ts";

/** Scrolls the overview to a share of its range, 1 being the end. */
async function scrollTo(ctx: UiContext, share: number): Promise<void> {
  const area = await areaOf(ctx.page);
  const range = area.scrollHeight - area.clientHeight;
  assert.ok(range > 0, "The list is too long for the area.");
  const top = Math.round(range * share);
  const at = await probe<number>(
    ctx.page,
    `(() => { const p = q('#pages .page'); p.scrollTop = ${top}; return p.scrollTop; })()`,
  );
  assert.ok(Math.abs(at - top) <= 1, `The list is scrolled to ${at} of ${range}.`);
}

/** No card jumps as the line changes or on the way, and no card covers the line. */
function runsOn(g: Glide): void {
  noSnap(g);
  smooth(g);
  whole(g, []);
}

function scrolled(device: Device, slots: number, share: number, where: string): UiCase {
  return {
    ids: ["UX-235"],
    title: `On the ${device}, ${slots} slots scrolled ${where} do not jump as the warning line comes and as it goes`,
    device,
    async run(ctx) {
      const picks = slotsAndBar(slots);
      await watchGlides(ctx);
      await openWith(ctx, board(ctx, picks));
      await almostOffline(ctx);
      await scrollTo(ctx, share);
      await arm(ctx);
      await ctx.advance(TURNS_OFFLINE_MS);
      const coming = await glideOf(ctx);
      runsOn(coming);
      await rests(ctx, coming);
      await scrollTo(ctx, share);
      await changeTo(ctx, board(ctx, picks));
      const going = await glideOf(ctx);
      runsOn(going);
      await rests(ctx, going);
    },
  };
}

const warnScrollCases: UiCase[] = [
  scrolled("phone", 9, 1, "to the end"),
  scrolled("phone", 9, 0.5, "halfway"),
  scrolled("ipad", 12, 1, "to the end"),
  scrolled("ipad", 12, 0.5, "halfway"),
];

export { warnScrollCases };
