// Overview motion the other motion files do not reach (localswim #0095): which cards glide for each way
// a card leaves the grid (UX-250), and a page that changes while it is out of view (UX-251, UX-275, UX-235).
// The recorder is overview-motion.ts's, so a case reads what the page asked the browser to move.
import assert from "node:assert/strict";
import type { UiCase, UiContext } from "../types.ts";
import {
  board,
  fillers,
  openWith,
  type Pick,
  pick,
  pollOnce,
  settle,
  titleOf,
} from "./overview-kit.ts";
import { changeTo, type Move, movesOf, RECORDER } from "./overview-motion.ts";
import { areaOf, cardsOf, healthOf } from "./overview-probe.ts";
import { setInView } from "./overview-stand-ins.ts";

const PHASE_MS = 300;
const PAST_LIVE_MS = 80_000;

const ALL = ["alpha", "bravo", "charlie", "delta", "echo"];
/** The card that leaves: it has two cards above it and two below. */
const GONE = "charlie";

/** One way for a card to leave the grid, and where each card that stays goes. */
interface Leaving {
  readonly words: string;
  /** What the project is afterwards. Left out when it stopped. */
  readonly to?: "done" | "red";
  /** On the board before and after: what already made room for the other kind of card. */
  readonly beside?: readonly Pick[];
  /** Every card that glides, and the way it goes. Any other card MUST stay as it is. */
  readonly glides: readonly string[];
}

const LEAVINGS: readonly Leaving[] = [
  { words: "that stops", glides: ["delta up", "echo up"] },
  {
    words: "that goes done under a GO CODE REVIEW line already there",
    to: "done",
    beside: [pick("done", "foxtrot")],
    glides: ["delta up", "echo up"],
  },
  {
    // The line takes its room from the slots, so every card also shrinks.
    words: "that goes done and brings the GO CODE REVIEW line",
    to: "done",
    glides: ["alpha in place", "bravo up", "delta up", "echo up"],
  },
  {
    words: "that goes red and brings GO TO KEYBOARD",
    to: "red",
    glides: ["alpha down", "bravo down"],
  },
  {
    words: "that goes red under a GO TO KEYBOARD already there",
    to: "red",
    beside: [pick("red", "foxtrot")],
    glides: ["delta up", "echo up"],
  },
];

/** The green cards that glide and the way they go: "delta up", or "alpha in place" for a new size alone. */
function glidesOf(ctx: UiContext, moves: readonly Move[]): string[] {
  return ALL.filter((name) => name !== GONE).flatMap((name) => {
    const title = titleOf(ctx, pick("green", name));
    return moves
      .filter((m) => m.who === title)
      .map((m) => {
        assert.match(m.from, /^translateY\(/u, `${name} glides up or down.`);
        assert.deepEqual([m.easing, m.duration, m.delay], ["ease-in-out", PHASE_MS, PHASE_MS]);
        // A card that starts above its new place glides down to it.
        if (m.from.startsWith("translateY(-")) {
          return `${name} down`;
        }
        if (/^translateY\(0px/u.test(m.from)) {
          assert.notEqual(m.fromHeight, null, `${name} changes size.`);
          return `${name} in place`;
        }
        return `${name} up`;
      });
  });
}

/** The card leaves off the right edge, and after it only the cards whose place changed glide. */
function leaves({ words, to, beside = [], glides }: Leaving): UiCase {
  return {
    ids: ["UX-250"],
    title: `A project card ${words} accelerates off the right edge, and only then do the cards whose place changed glide`,
    async run(ctx) {
      const greens = ALL.map((name) => pick("green", name));
      const after = greens.filter((_, i) => ALL[i] !== GONE);
      if (to !== undefined) {
        after.push(pick(to, GONE));
      }
      const moves = await changeTo(
        ctx,
        board(ctx, [...greens, ...beside]),
        board(ctx, [...after, ...beside]),
      );
      const [exit, ...more] = moves.filter((m) => m.who === titleOf(ctx, pick("green", GONE)));
      assert.ok(exit && more.length === 0, "The card that leaves moves once.");
      assert.match(exit.to, /^translateX\(\d/u, "Off the right edge.");
      assert.deepEqual([exit.easing, exit.duration, exit.delay], ["ease-in", PHASE_MS, 0]);
      assert.deepEqual(glidesOf(ctx, moves), glides, "Which cards glide, and which way.");
    },
  };
}

/** The Health box, the warning line and the card area's top edge, read in the task they change in. */
async function statusNow(ctx: UiContext): Promise<{ label: string; opacity: number; top: number }> {
  const { label, pagesOpacity } = await healthOf(ctx.page);
  return { label, opacity: pagesOpacity, top: (await areaOf(ctx.page)).top };
}

const motionMoreCases: UiCase[] = [
  ...LEAVINGS.map(leaves),
  {
    ids: ["UX-251"],
    title: "While the page is out of view a poll still draws the overview, and no card moves",
    async run(ctx) {
      const before = ["alpha", "bravo", "delta"].map((name) => pick("green", name));
      const after = ["alpha", "charlie", "delta"].map((name) => pick("green", name));
      await ctx.page.addInitScript(RECORDER);
      await openWith(ctx, board(ctx, before));
      await movesOf(ctx);
      await setInView(ctx, false);
      // Bravo stops, charlie joins, echo asks and foxtrot is done: in view, each would move.
      ctx.answer({ body: board(ctx, [...after, pick("red", "echo"), pick("done", "foxtrot")]) });
      await pollOnce(ctx);
      assert.deepEqual(await movesOf(ctx), [], "Nothing was asked to move.");
      assert.deepEqual(
        (await cardsOf(ctx.page)).map((c) => c.name),
        ["GO TO KEYBOARD", ...after.map((m) => titleOf(ctx, m))],
        "The poll is drawn.",
      );
      assert.equal(await ctx.page.locator(".donebar").count(), 1, "With its GO CODE REVIEW line.");
      // In view again the same kind of change moves, so the quiet above is the page being hidden.
      await setInView(ctx, true);
      await settle(ctx);
      ctx.answer({ body: board(ctx, before) });
      await pollOnce(ctx);
      assert.ok((await movesOf(ctx)).length > 0, "Back in view the cards move.");
    },
  },
  {
    ids: ["UX-275", "UX-235"],
    title:
      "While the page is out of view a change of state and its warning line land at once: no fade, and no card glides",
    async run(ctx) {
      await ctx.page.addInitScript(RECORDER);
      await openWith(ctx, board(ctx, fillers(6)));
      await movesOf(ctx);
      const live = await statusNow(ctx);
      await setInView(ctx, false);
      ctx.answer({ fail: "abort" });
      await ctx.advance(PAST_LIVE_MS);
      await settle(ctx);
      const off = await statusNow(ctx);
      assert.equal(off.label, "OFFLINE");
      assert.equal(off.opacity, 0.4);
      assert.ok(off.top > live.top, "The warning line took its room.");
      assert.deepEqual(await movesOf(ctx), [], "Nothing was asked to move.");
    },
  },
];

export { motionMoreCases };
