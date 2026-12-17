// Checks of V1's own defects, fixed before V2 could copy them (localswim #0099; UX-280 to UX-282, and the
// silent flag's words, UX-283, in project-hero.ts). Each fails on the page as it was before the fix.
import assert from "node:assert/strict";
import type { UiCase, UiContext } from "../types.ts";
import {
  AUDIO_SPY,
  asking,
  calm,
  followToProject,
  heard,
  tapElsewhere,
} from "./overview-alerts.ts";
import { board, type Json, openWith, pause, pick, pollOnce, titleOf } from "./overview-kit.ts";
import { tapCard, viewing } from "./overview-nav.ts";
import { cardsOf } from "./overview-probe.ts";
import {
  displayOf,
  edit,
  find,
  milestones,
  plain,
  scrollLeft,
  settleOn,
  showProject,
  tapDot,
  textOf,
  titleOf as titleOfMilestone,
  until,
} from "./project-support.ts";

/** Longer than any glide the page starts, so a jump it should not have made would show by now. */
const GLIDE_MS = 800;
const PAGE_WIDTH = 402;
const ASK = "Choose a database";

/** Records every place the strip of displays is drawn at, from now on. */
const RECORD_STOPS = `(() => {
  const strip = document.querySelector("#pages");
  window.__stops = [];
  strip.addEventListener("scroll", () => window.__stops.push(strip.scrollLeft));
})()`;

/** The board of asking(), its fourth milestone finished while it still carries the same ask. */
function finishedAsking(ctx: UiContext): Json {
  const body = asking(ctx);
  const open = milestones(body).at(-1) as Json;
  const { milestone, needs_me } = open;
  const [finished] = milestones(board(ctx, [pick("done", "delta", { milestone, needs_me })])) as [
    Json,
  ];
  assert.equal(titleOfMilestone(finished), titleOfMilestone(open), "The same milestone.");
  body.milestones = [...milestones(body).slice(0, -1), finished];
  return body;
}

/** The GO CODE REVIEW line's text, which shows that a finished milestone's poll has been drawn. */
async function doneLine(ctx: UiContext): Promise<string> {
  return await plain(ctx.page.locator(".doneline"));
}

/** Answers the finished milestone that carries an ask, and proves the page raised nothing for it. */
async function finishedIsQuiet(ctx: UiContext): Promise<void> {
  const before = (await heard(ctx)).tones.length;
  ctx.answer({ body: finishedAsking(ctx) });
  await pollOnce(ctx);
  assert.equal(await doneLine(ctx), "GO CODE REVIEW · 1", "The finished milestone is drawn.");
  assert.equal((await heard(ctx)).tones.length, before, "No chime.");
  assert.equal(await ctx.page.title(), "swimcoach", "The tab's title counts nothing.");
  await pause(GLIDE_MS);
  assert.ok(await viewing(ctx, "alpha T02"), "The viewer stays where they were.");
}

/** The places recorded since the last clearing, in px from the overview. */
async function stopsOf(ctx: UiContext): Promise<number[]> {
  return await ctx.page.evaluate<number[]>("[...window.__stops]");
}

/** Moves to another display, and checks that the strip was drawn only where it ended: no glide. */
async function jumps(
  ctx: UiContext,
  what: string,
  index: number,
  move: () => Promise<void>,
): Promise<void> {
  await ctx.page.evaluate("window.__stops.length = 0");
  await move();
  await settleOn(ctx.page, index);
  await until(ctx.page, `${what}: the scroll event`, async () => (await stopsOf(ctx)).length > 0);
  const onTheWay = (await stopsOf(ctx)).filter((left) => left !== index * PAGE_WIDTH);
  assert.deepEqual(onTheWay, [], `${what} lands at once, with no place drawn on the way.`);
}

/** The caps checked, in hours, and how each reads. */
const CAPS: readonly (readonly [cap: number, text: string])[] = [
  [2.25, "2.25"],
  [2.5, "2.5"],
  [4, "4.0"],
  [1.999, "2.0"],
  [0.004, "0.01"],
];
const USED_HOURS = 0.75;

/** The small block dotfiles M1 once for each cap, each under a project name of its own. */
function cappedBlocks(ctx: UiContext): Json {
  const body = ctx.example("small-blocks");
  const block = find(body, "dotfiles M1");
  body.milestones = CAPS.map(([cap], index) => {
    const copy = structuredClone(block);
    copy.project = `block-${index}`;
    copy.active_hours = USED_HOURS;
    copy.cap_hours = cap;
    copy.metrics = { ...(copy.metrics as Json), clock: USED_HOURS / cap };
    return copy;
  });
  return body;
}

const defectCases: UiCase[] = [
  {
    ids: ["UX-280"],
    title:
      "A finished milestone that still carries an ask raises nothing: no chime, no jump, no count in the title; taken up again, its ask is a new one",
    async run(ctx) {
      await ctx.page.addInitScript(AUDIO_SPY);
      await openWith(ctx, calm(ctx));
      await tapElsewhere(ctx);
      await followToProject(ctx, "alpha T02");
      await finishedIsQuiet(ctx);
      // Unfinished again with the same ask, word for word: now it asks for Terry.
      const before = (await heard(ctx)).tones.length;
      ctx.answer({ body: asking(ctx) });
      await pollOnce(ctx);
      assert.equal((await heard(ctx)).tones.length, before + 2, "The ask is new: it chimes.");
      assert.equal(await ctx.page.title(), "(1) swimcoach", "The tab's title counts it.");
      assert.ok(await viewing(ctx, ""), "The page jumped to the overview.");
      // Finished again with the ask still on it: the count goes, and nothing else is raised.
      await followToProject(ctx, "alpha T02");
      await finishedIsQuiet(ctx);
      // Taken up once more: an ask Terry was already alerted to is a new one all the same.
      const again = (await heard(ctx)).tones.length;
      ctx.answer({ body: asking(ctx) });
      await pollOnce(ctx);
      assert.equal((await heard(ctx)).tones.length, again + 2, "Alerted before, it chimes again.");
      assert.ok(await viewing(ctx, ""), "The page jumped to the overview again.");
    },
  },
  {
    ids: ["UX-280"],
    title: "A finished project's display shows no Go to keyboard flag for an ask it still carries",
    async run(ctx) {
      const title = "localswim V2 T06";
      const body = edit(ctx.example("afternoon"), title, (m) => {
        m.needs_me = ASK;
      });
      const display = await showProject(ctx, body, title);
      assert.equal(await textOf(display.locator(".hero .lab b")), "Done");
      assert.equal(await display.locator(".flag").count(), 0, "No flag.");
      assert.ok(!(await textOf(display)).includes(ASK), "The ask shows nowhere on the display.");
      assert.equal(
        await ctx.page.title(),
        "(1) swimcoach",
        "The tab's title counts the red one only.",
      );
    },
  },
  {
    ids: ["UX-281"],
    title:
      "Under reduced motion a tap, an arrow key and a new ask land on their display at once, with no glide",
    async run(ctx) {
      const { page } = ctx;
      const red = pick("red", "alpha");
      const green = pick("green", "bravo");
      const done = pick("done", "charlie");
      await page.emulateMedia({ reducedMotion: "reduce" });
      await openWith(ctx, board(ctx, [red, green, done]));
      await page.evaluate(RECORD_STOPS);
      const back = displayOf(page, titleOf(ctx, red)).locator(".back");
      await jumps(ctx, "GO TO KEYBOARD", 1, () => tapCard(ctx, "GO TO KEYBOARD"));
      await jumps(ctx, "All projects", 0, () => back.tap());
      await jumps(ctx, "A card", 2, () => tapCard(ctx, titleOf(ctx, green)));
      await jumps(ctx, "The mark", 0, () => page.locator("#brand").tap());
      await jumps(ctx, "GO CODE REVIEW", 3, () => page.locator(".doneline").tap());
      await jumps(ctx, "The wordmark", 0, () => page.locator("header h1 .word").tap());
      await jumps(ctx, "The right arrow key", 1, () => page.keyboard.press("ArrowRight"));
      await jumps(ctx, "The left arrow key", 0, () => page.keyboard.press("ArrowLeft"));
      await jumps(ctx, "A dot", 2, () => tapDot(page, 2));
      ctx.answer({ body: board(ctx, [red, green, done, pick("red", "delta")]) });
      await jumps(ctx, "A new ask", 0, () => pollOnce(ctx));
      assert.equal(await scrollLeft(page), 0);
    },
  },
  {
    ids: ["UX-282"],
    title:
      "A cap shows up to two decimals with trailing zeros dropped, whole hours keep .0, and a cap under 0.01 reads 0.01",
    async run(ctx) {
      await openWith(ctx, cappedBlocks(ctx));
      const cards = await cardsOf(ctx.page);
      const captions = await Promise.all(
        CAPS.map((_, index) =>
          plain(displayOf(ctx.page, `block-${index} M1`).locator(".meter .cap").last()),
        ),
      );
      for (const [index, [cap, text]] of CAPS.entries()) {
        const hours = `${USED_HOURS} of ${text} hrs`;
        const detail = cards.find((c) => c.name === `block-${index} M1`)?.detail;
        assert.equal(detail, `0 of 1 done · ${hours}`, `A cap of ${cap} on its card`);
        assert.ok(
          captions[index]?.startsWith(`${hours} · `),
          `A cap of ${cap} on its display: "${captions[index]}"`,
        );
      }
    },
  },
];

export { defectCases };
