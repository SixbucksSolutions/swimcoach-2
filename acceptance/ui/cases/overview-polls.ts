// Overview checks, when the page polls and what it does with a poll that fails it (localswim #0095):
// the 8 s time-out and no overlapping polls (UX-232), a poll at once on return to view (UX-248), a first
// poll that hangs or fails (UX-247), and a body the page cannot read (UX-244).
import assert from "node:assert/strict";
import type { UiCase, UiContext } from "../types.ts";
import {
  board,
  countPolls,
  type Json,
  openWith,
  POLL_MS,
  pause,
  pick,
  pollOnce,
  settle,
} from "./overview-kit.ts";
import { untilLabel, waitFor } from "./overview-nav.ts";
import { cardsOf, healthOf } from "./overview-probe.ts";
import { answerUnchecked, holdPolls, setInView } from "./overview-stand-ins.ts";

const TIMEOUT_MS = 8000;
const SECOND_MS = 1000;
/** A moment either side of a time limit. */
const MARGIN_MS = 100;
const REVEAL_CAP_MS = 3000;
/** The harness looks for the reveal every 100 ms, and the page waits two frames before it. */
const REVEAL_SLACK_MS = 200;
const LIVE_WINDOW_MS = 75_000;
/** The Health box before the first good poll: U+2026, the ellipsis. */
const WAITING = String.fromCharCode(8230);

function names(ctx: UiContext): Promise<string[]> {
  return cardsOf(ctx.page).then((cards) => cards.map((c) => c.name));
}

/** Asserts the page shows its Status line with the waiting box, and nothing else. */
async function waits(ctx: UiContext, when: string): Promise<void> {
  const box = await healthOf(ctx.page);
  assert.equal(box.label, WAITING, `The waiting box ${when}.`);
  assert.equal(box.warnShown, false, `No warning line ${when}.`);
  assert.deepEqual(await names(ctx), [], `No cards ${when}.`);
}

/** Page time since `start` (epoch seconds), in ms. */
function msSince(ctx: UiContext, start: number): number {
  return Math.round((ctx.now() - start) * SECOND_MS);
}

/** Moves page time on to `ms` after `start`, and lets a fade that began end. */
async function advanceTo(ctx: UiContext, start: number, ms: number): Promise<void> {
  await ctx.advance(ms - msSince(ctx, start));
  await settle(ctx);
}

/** Changes one milestone of a good board into one the page cannot read. */
const UNREADABLE: readonly (readonly [string, (m: Json, metrics: Json) => void])[] = [
  ["a missing field", (m) => Object.assign(m, { total: undefined })],
  ["a wrong type", (m) => Object.assign(m, { finished: "3" })],
  ["an ask with no words", (m) => Object.assign(m, { reason: "needs_terry", needs_me: null })],
  ["an unknown color", (m) => Object.assign(m, { color: "blue" })],
  ["an unknown mode", (m) => Object.assign(m, { mode: "guess" })],
  ["an unknown reason", (m) => Object.assign(m, { reason: "tired" })],
  ["an unknown agent", (m) => Object.assign(m, { agent: "hal" })],
  ["an unknown call", (_m, metrics) => Object.assign(metrics, { call: "maybe" })],
  ["an unknown trend bin", (_m, metrics) => Object.assign(metrics, { trend_bin: "sideways" })],
];

/** Counts the polls the page gave up on from now on. */
function countGivenUp(ctx: UiContext): { count: () => number } {
  let seen = 0;
  ctx.page.on("requestfailed", () => {
    seen += 1;
  });
  return { count: () => seen };
}

const timingCases: UiCase[] = [
  {
    ids: ["UX-232"],
    title:
      "While a poll is open no other starts: an answer after 7 s still counts, and after 8 s the page gives up and asks again at the next 5 s mark",
    async run(ctx) {
      const alpha = pick("green", "alpha");
      const start = ctx.now();
      await openWith(ctx, board(ctx, [alpha]));
      const gaveUp = countGivenUp(ctx);
      const polls = await holdPolls(ctx);
      // The marks are 5, 10, 15 and so on, in seconds from the page's start.
      await advanceTo(ctx, start, POLL_MS);
      assert.ok(await polls.reached(1), "A poll opens at 5 s.");
      await advanceTo(ctx, start, POLL_MS + TIMEOUT_MS - SECOND_MS);
      assert.equal(polls.count(), 1, "The 10 s mark passed with no second poll.");
      await polls.answer(board(ctx, [alpha, pick("green", "bravo")]));
      assert.ok(await waitFor(async () => (await names(ctx)).length === 2), "It is drawn.");
      await advanceTo(ctx, start, 3 * POLL_MS);
      assert.ok(await polls.reached(2), "The next poll opens at 15 s, and is never answered.");
      await advanceTo(ctx, start, 3 * POLL_MS + TIMEOUT_MS - MARGIN_MS);
      assert.equal(gaveUp.count(), 0, "The page still waits just before 23 s.");
      assert.equal(polls.count(), 2, "The 20 s mark passed with no third poll.");
      await ctx.advance(MARGIN_MS);
      assert.ok(await waitFor(async () => gaveUp.count() === 1), "It gives up at 23 s.");
      await settle(ctx);
      assert.equal(polls.count(), 2, "Giving up does not start a poll.");
      assert.equal((await names(ctx)).length, 2, "The last good board stays.");
      await advanceTo(ctx, start, 5 * POLL_MS);
      assert.ok(await polls.reached(3), "The page asks again at 25 s.");
    },
  },
  {
    ids: ["UX-248"],
    title:
      "The page polls at once when it comes back into view, not when it leaves, and not while a poll is open",
    async run(ctx) {
      await openWith(ctx, board(ctx, [pick("green", "alpha")]));
      const polls = countPolls(ctx);
      ctx.answer({ body: board(ctx, [pick("green", "alpha"), pick("green", "bravo")]) });
      // No page time moves here, so no 5 s mark can be what starts a poll.
      await setInView(ctx, false);
      await settle(ctx);
      assert.equal(polls.count(), 0, "Leaving view starts no poll.");
      await setInView(ctx, true);
      assert.ok(await waitFor(async () => (await names(ctx)).length === 2), "The new board shows.");
      assert.equal(polls.count(), 1, "One poll, at once.");
      const held = await holdPolls(ctx);
      await setInView(ctx, true);
      assert.ok(await held.reached(1), "A poll is open.");
      await setInView(ctx, true);
      await settle(ctx);
      assert.equal(held.count(), 1, "A return while it is open starts no second.");
    },
  },
];

const firstPollCases: UiCase[] = [
  {
    ids: ["UX-247"],
    title:
      "A first poll that hangs still shows the page after 3 s: the waiting box alone, and OFFLINE with the warning line only once 75 s have passed",
    async run(ctx) {
      const start = ctx.now();
      const polls = await holdPolls(ctx);
      await ctx.open();
      const shownAt = msSince(ctx, start);
      assert.ok(
        shownAt >= REVEAL_CAP_MS && shownAt <= REVEAL_CAP_MS + REVEAL_SLACK_MS,
        `The page shows itself 3 s after it starts (${shownAt} ms).`,
      );
      await settle(ctx);
      await waits(ctx, "at the reveal");
      await advanceTo(ctx, start, LIVE_WINDOW_MS - MARGIN_MS);
      await waits(ctx, "just before 75 s");
      await advanceTo(ctx, start, LIVE_WINDOW_MS + SECOND_MS + MARGIN_MS);
      const off = await healthOf(ctx.page);
      assert.equal(off.label, "OFFLINE", "Within a second after 75 s the box reads OFFLINE.");
      assert.equal(off.warn, "Can't reach the board for 1m.", "With no board to call old.");
      assert.equal(off.warnShown, true);
      assert.deepEqual(await names(ctx), []);
      await polls.end();
      ctx.answer({ body: board(ctx, [pick("green", "alpha")]) });
      assert.ok(await untilLabel(ctx, "LIVE"), "The first good answer brings the board.");
      assert.equal((await names(ctx)).length, 1);
    },
  },
  {
    ids: ["UX-247"],
    title:
      "A first poll that fails shows the page at once, with the waiting box and no warning line",
    async run(ctx) {
      // A first load with the font in hand, so the second waits for nothing but its poll.
      await openWith(ctx, board(ctx, [pick("green", "alpha")]));
      ctx.answer({ fail: 500 });
      const start = ctx.now();
      await ctx.page.reload();
      assert.ok(await untilShown(ctx, start), "The page shows itself within a second.");
      await settle(ctx);
      await waits(ctx, "after a failed first poll");
      ctx.answer({ body: board(ctx, [pick("green", "alpha")]) });
      await pollOnce(ctx);
      assert.equal((await healthOf(ctx.page)).label, "LIVE", "The next good poll is drawn.");
      assert.equal((await names(ctx)).length, 1);
    },
  },
];

/**
 * Waits for the page to reveal itself within a second of page time since `start`. Real time passes
 * between the looks, so the poll's answer and the font reach the page before page time runs out.
 */
async function untilShown(ctx: UiContext, start: number): Promise<boolean> {
  while (msSince(ctx, start) < SECOND_MS) {
    // biome-ignore lint/performance/noAwaitInLoops: each step waits, moves page time on, then looks
    await pause(MARGIN_MS);
    await ctx.advance(MARGIN_MS);
    if ((await ctx.page.locator("html.loading").count()) === 0) {
      return true;
    }
  }
  return false;
}

const unreadableCases: UiCase[] = [
  {
    ids: ["UX-244"],
    title:
      "One milestone the page cannot read fails the whole poll: the last good board stays whole, and 75 s of them is OFFLINE",
    async run(ctx) {
      const good = [pick("green", "alpha"), pick("green", "bravo")];
      await openWith(ctx, board(ctx, good));
      const before = await cardsOf(ctx.page);
      const polls = await answerUnchecked(ctx);
      for (const [what, spoil] of UNREADABLE) {
        // Alpha stops, charlie joins, and delta cannot be read: nothing of it may show.
        const body = board(ctx, [
          pick("green", "bravo"),
          pick("green", "charlie"),
          pick("green", "delta"),
        ]);
        const [, , bad] = body.milestones as Json[];
        assert.ok(bad);
        spoil(bad, bad.metrics as Json);
        polls.give(body);
        // biome-ignore lint/performance/noAwaitInLoops: one page, one poll after the other
        await pollOnce(ctx);
        assert.deepEqual(
          await names(ctx),
          before.map((c) => c.name),
          `With ${what} the last good board stays.`,
        );
      }
      assert.equal((await healthOf(ctx.page)).label, "LIVE", "Still inside the 75 s.");
      await ctx.advance(LIVE_WINDOW_MS);
      await settle(ctx);
      assert.equal((await healthOf(ctx.page)).label, "OFFLINE", "No readable poll for 75 s.");
      assert.equal((await names(ctx)).length, 2);
      await polls.end();
      ctx.answer({ body: board(ctx, good) });
      assert.ok(await untilLabel(ctx, "LIVE"), "A board it can read brings LIVE back.");
    },
  },
];

const pollCases: UiCase[] = [...timingCases, ...firstPollCases, ...unreadableCases];

export { pollCases };
