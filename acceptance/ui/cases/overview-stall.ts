// Overview checks of the stall words (UX-225; localswim #0086): they fit a half slot on both devices,
// and they stand still between reports.
import assert from "node:assert/strict";
import type { UiCase } from "../types.ts";
import {
  board,
  MINUTE_MS,
  named,
  openWith,
  overviewOf,
  POLL_MS,
  pick,
  pollOnce,
} from "./overview-kit.ts";
import { cardsOf } from "./overview-probe.ts";

/** A stalled milestone: 50 minutes of work since a ticket moved, whatever the wall clock says. */
const STALLED = { reason: "stalled", stalled: true, active_minutes_since_move: 50.4 };

/** The stall words at a length that is already rare, in every half slot of a full board. */
function stallFits(device: "ipad" | "phone", slots: number): UiCase {
  return {
    ids: ["UX-225"],
    title: `The stall words fit on one line in a half slot on the ${device}`,
    device,
    async run(ctx) {
      const patch = { ...STALLED, active_minutes_since_move: 725 };
      const picks = Array.from({ length: slots }, (_, i) => pick("yellow", `stalled-${i}`, patch));
      for (const card of await overviewOf(ctx, picks)) {
        assert.equal(card.detail, "No move in 12h 05m of work");
        assert.equal(card.detailClamp, "1", "A half slot gives the blurb one line.");
        assert.equal(card.detailClipped, false, "None of the words is cut off.");
        assert.ok(card.detailBox && card.rtrBox && card.detailBox.r <= card.rtrBox.x);
      }
    },
  };
}

const stallCases: UiCase[] = [
  stallFits("phone", 6),
  stallFits("ipad", 9),
  {
    ids: ["UX-225"],
    title: "The stall words stand still between reports: page time and later polls never tick them",
    async run(ctx) {
      const words = "No move in 50m of work";
      const first = board(ctx, [pick("yellow", "alpha", STALLED)]);
      await openWith(ctx, first);
      assert.equal(named(await cardsOf(ctx.page), "alpha T02").detail, words);
      // Five minutes of page time, the board polled all along, the same report each time.
      for (let minute = 1; minute <= 5; minute += 1) {
        ctx.answer({ body: { ...first, now: Number(first.now) + minute * 60 } });
        // biome-ignore lint/performance/noAwaitInLoops: page time runs in one direction
        await ctx.advance(MINUTE_MS - POLL_MS);
        await pollOnce(ctx); // the minute's last poll, answered and drawn
        assert.equal(named(await cardsOf(ctx.page), "alpha T02").detail, words);
      }
    },
  },
];

export { STALLED, stallCases };
