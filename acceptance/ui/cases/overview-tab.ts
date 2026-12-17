// Overview checks, the two things for a tab and a keyboard (localswim #0095; UX-245 and UX-246): the
// tab's title, and the arrow keys.
import assert from "node:assert/strict";
import type { UiCase, UiContext } from "../types.ts";
import { board, openWith, pick, pollOnce } from "./overview-kit.ts";
import { viewing } from "./overview-nav.ts";

async function press(
  ctx: UiContext,
  key: "ArrowLeft" | "ArrowRight",
  lands: string,
): Promise<void> {
  await ctx.page.keyboard.press(key);
  assert.ok(await viewing(ctx, lands), `${key} lands on "${lands}" ("" is the overview).`);
}

const tabCases: UiCase[] = [
  {
    ids: ["UX-245"],
    title:
      'The tab\'s title is "swimcoach", with "(2) " before it while two projects ask for Terry',
    async run(ctx) {
      const quiet = [pick("green", "alpha"), pick("done", "bravo")];
      await openWith(ctx, board(ctx, quiet));
      assert.equal(await ctx.page.title(), "swimcoach");
      ctx.answer({ body: board(ctx, [...quiet, pick("red", "charlie"), pick("red", "delta")]) });
      await pollOnce(ctx);
      assert.equal(await ctx.page.title(), "(2) swimcoach");
      ctx.answer({ body: board(ctx, quiet) });
      await pollOnce(ctx);
      assert.equal(await ctx.page.title(), "swimcoach", "The count goes with the asks.");
    },
  },
  {
    ids: ["UX-246"],
    title: "The Right and Left arrow keys move one display, and do nothing past either end",
    async run(ctx) {
      await openWith(ctx, board(ctx, [pick("flat", "alpha"), pick("flat", "bravo")]));
      await press(ctx, "ArrowLeft", "");
      await press(ctx, "ArrowRight", "alpha T02");
      await press(ctx, "ArrowRight", "bravo T02");
      await press(ctx, "ArrowRight", "bravo T02");
      await press(ctx, "ArrowLeft", "alpha T02");
      await press(ctx, "ArrowLeft", "");
    },
  },
];

export { tabCases };
