// Overview checks, what a new ask is (localswim #0095; UX-237 to UX-239): the page alerts for an ask it
// has not seen, which is a card and its words, not for a card that is merely still red. A chime is two
// tones (UX-126), so the cases count tones. The audio recorder is overview-alerts.ts's. Every ask here is
// on a red card, never on a finished one.
import assert from "node:assert/strict";
import type { UiCase, UiContext } from "../types.ts";
import { AUDIO_SPY, asking, calm, heard, tapBell, tapElsewhere } from "./overview-alerts.ts";
import { board, type Json, openWith, pick, pollOnce, settle } from "./overview-kit.ts";
import { tapCard, viewing, waitFor } from "./overview-nav.ts";
import { cardsOf } from "./overview-probe.ts";
import { holdPolls } from "./overview-stand-ins.ts";

const TONES_PER_CHIME = 2;
/** The title of the project display the viewer reads while an ask arrives. */
const READING = "alpha T02";

/** The calm board plus red projects, each asking in its own words. */
function askingAll(ctx: UiContext, asks: readonly (readonly [string, string])[]): Json {
  return board(ctx, [
    pick("flat", "alpha"),
    pick("green", "bravo"),
    pick("green", "charlie"),
    ...asks.map(([project, words]) => pick("red", project, { needs_me: words })),
  ]);
}

/** Polls once for `body`; how many chimes it set off. */
async function chimesFor(ctx: UiContext, body: Json): Promise<number> {
  const before = (await heard(ctx)).tones.length;
  ctx.answer({ body });
  await pollOnce(ctx);
  return ((await heard(ctx)).tones.length - before) / TONES_PER_CHIME;
}

/** Opens a board with sound live and the viewer on a project display. */
async function readingWith(ctx: UiContext, body: Json): Promise<void> {
  await ctx.page.addInitScript(AUDIO_SPY);
  await openWith(ctx, body);
  await tapElsewhere(ctx);
  await goReading(ctx);
}

async function goReading(ctx: UiContext): Promise<void> {
  await tapCard(ctx, READING);
  assert.ok(await viewing(ctx, READING), "The viewer reads a project display.");
}

const askCases: UiCase[] = [
  {
    ids: ["UX-237"],
    title:
      "Changed words on a card that already asks chime and jump again, the same ask does not, and one that comes back does",
    async run(ctx) {
      await readingWith(ctx, asking(ctx));
      assert.equal(await chimesFor(ctx, asking(ctx)), 0, "The same ask again is silent.");
      assert.ok(await viewing(ctx, READING), "And leaves the viewer where they are.");
      const reworded = askingAll(ctx, [["delta", "Choose a region"]]);
      assert.equal(await chimesFor(ctx, reworded), 1, "New words on the same card chime.");
      assert.ok(await viewing(ctx, ""), "And jump to the overview.");
      assert.equal(await chimesFor(ctx, calm(ctx)), 0, "An ask that goes is silent.");
      const back = askingAll(ctx, [["delta", "Choose a region"]]);
      assert.equal(await chimesFor(ctx, back), 1, "The same ask chimes when it comes back.");
    },
  },
  {
    ids: ["UX-237"],
    title:
      "The same words from a second project, and from a project's next milestone, are new asks: each chimes once",
    async run(ctx) {
      const words = { needs_me: "1 ticket in Needs Terry" };
      const delta = pick("red", "delta", { milestone: "T03", ...words });
      const echo = pick("red", "echo", words);
      await readingWith(ctx, board(ctx, [pick("flat", "alpha"), delta]));
      const both = board(ctx, [pick("flat", "alpha"), delta, echo]);
      assert.equal(await chimesFor(ctx, both), 1, "A second project asks in the same words.");
      assert.ok(await viewing(ctx, ""), "And the page jumps to the overview.");
      await goReading(ctx);
      const next = pick("red", "delta", { milestone: "T04", ...words });
      const moved = board(ctx, [pick("flat", "alpha"), next, echo]);
      assert.equal(await chimesFor(ctx, moved), 1, "Delta's T04 asks as its T03 did.");
      assert.ok(await viewing(ctx, ""), "And the page jumps again.");
    },
  },
  {
    ids: ["UX-238"],
    title: "Asks already open when the page loads are silent, even with sound live before the poll",
    async run(ctx) {
      await ctx.page.addInitScript(AUDIO_SPY);
      // The first answer is held, so the page reveals without a board and a tap can make sound live first.
      const polls = await holdPolls(ctx);
      await ctx.open();
      await tapElsewhere(ctx);
      assert.equal((await heard(ctx)).contexts, 1, "Sound is live before the first answer.");
      await polls.answer(asking(ctx));
      assert.ok(
        await waitFor(async () => (await cardsOf(ctx.page)).length > 0),
        "The board shows.",
      );
      await settle(ctx);
      assert.deepEqual((await heard(ctx)).tones, [], "The ask that was there is silent.");
      await polls.end();
      const more = askingAll(ctx, [
        ["delta", "Choose a database"],
        ["echo", "Approve the plan"],
      ]);
      assert.equal(await chimesFor(ctx, more), 1, "The next new ask chimes.");
    },
  },
  {
    ids: ["UX-238"],
    title: "An ask that came while Alerts were off stays silent once they are on again",
    async run(ctx) {
      await ctx.page.addInitScript(AUDIO_SPY);
      await openWith(ctx, calm(ctx));
      await tapElsewhere(ctx);
      await tapBell(ctx);
      assert.equal(await chimesFor(ctx, asking(ctx)), 0, "Alerts are off.");
      await tapBell(ctx);
      await goReading(ctx);
      assert.equal(await chimesFor(ctx, asking(ctx)), 0, "The old ask does not alert late.");
      assert.ok(await viewing(ctx, READING), "And the viewer stays.");
    },
  },
  {
    ids: ["UX-239"],
    title: "Three new asks in one poll are one chime and one jump",
    async run(ctx) {
      await readingWith(ctx, calm(ctx));
      const three = askingAll(ctx, [
        ["delta", "Choose a database"],
        ["echo", "Approve the plan"],
        ["foxtrot", "Rotate the key"],
      ]);
      assert.equal(await chimesFor(ctx, three), 1, "One chime, not three.");
      assert.ok(await viewing(ctx, ""), "The page is on the overview.");
      await goReading(ctx);
      assert.equal(await chimesFor(ctx, three), 0, "Nothing is left over for the next poll.");
      assert.ok(await viewing(ctx, READING), "And no second jump comes.");
    },
  },
];

export { askCases };
