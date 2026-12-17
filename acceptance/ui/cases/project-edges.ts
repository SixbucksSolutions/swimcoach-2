// Project display checks at their edges (localswim #0095): the call a red display keeps beside its ask
// (UX-249), and the way back from a departed display under reduced motion (UX-188).
import assert from "node:assert/strict";
import type { Locator } from "playwright";
import type { UiCase, UiContext } from "../types.ts";
import { board, type Json, openWith, pick, pollOnce, settle } from "./overview-kit.ts";
import { waitFor } from "./overview-nav.ts";
import { displayOf, find, scrollLeft, showProject, tapDot, textOf } from "./project-support.ts";

/** The examples' project that asks for Terry: late, not silent and not stalled. */
const RED = ["afternoon", "search-index T03"] as const;
const RETURN_MS = 5000;
const REMOVED_MS = 700;
/** How often a return is tried before it counts as a jump. */
const GLIDE_TRIES = 3;

/** One red project: its name, the call its hero gives, and what makes that the call. */
interface RedCall {
  readonly project: string;
  readonly words: string;
  /** The contract example and the milestone it is made from: RED when left out. */
  readonly from?: readonly [example: string, title: string];
  readonly fields?: Json;
  readonly metrics?: Json;
  /** How long ago it last reported, when that is not the example's own. */
  readonly silentSeconds?: number;
}

/** In the order the calls are tried: each also matches one further down, so only the order decides. */
const CALLS: readonly RedCall[] = [
  {
    project: "silent",
    words: "Agent silent for 30m",
    fields: { stale: true, stalled: true },
    silentSeconds: 1800,
  },
  { project: "late", words: "Running late", fields: { stalled: true } },
  {
    project: "stalled",
    words: "No move in 52m of work",
    fields: { stalled: true, active_minutes_since_move: 52 },
    metrics: { call: "toss_up" },
  },
  { project: "tossup", words: "Toss-up", metrics: { call: "toss_up" } },
  { project: "early", words: "Too early to call", from: ["afternoon", "auth-refresh M3"] },
  { project: "fine", words: "On time", metrics: { call: "on_time" } },
  { project: "over", words: "Over budget", from: ["small-blocks", "flickr-sync T01"] },
  {
    project: "smallsilent",
    words: "Agent silent for 30m",
    from: ["small-blocks", "flickr-sync T01"],
    fields: { stale: true },
    silentSeconds: 1800,
  },
];

/** The example's milestone as a red project with an ask, changed as `call` says. */
function redAs(ctx: UiContext, call: RedCall): Json {
  const [example, title] = call.from ?? RED;
  const body = ctx.example(example);
  const m = find(body, title);
  let updatedAt = Number(m.updated_at);
  if (call.silentSeconds !== undefined) {
    updatedAt = Number(body.now) - call.silentSeconds;
  }
  return {
    ...m,
    ...call.fields,
    project: call.project,
    milestone: "T03",
    color: "red",
    reason: "needs_terry",
    needs_me: "Choose a database",
    updated_at: updatedAt,
    metrics: { ...(m.metrics as Json), ...call.metrics },
  };
}

function callOf(display: Locator): Promise<string> {
  return textOf(display.locator(".hero .lab b"));
}

/** Records where the strip of displays is at each scroll event. */
const SCROLLS = `(() => {
  window.__scrolls = [];
  const strip = document.querySelector('#pages');
  strip.addEventListener('scroll', () => window.__scrolls.push(strip.scrollLeft));
})()`;

/** Page source: whether the last scroll event found the strip on the overview. */
const SCROLL_ENDED = "window.__scrolls.at(-1) === 0";

/**
 * Opens three projects, goes to the second's display, has it stop, and lets its countdown run out.
 * Returns where the strip was seen after it left that display. Where it started is left out: the tap on
 * the dot can still tell of it late.
 */
async function returnedFromGone(ctx: UiContext): Promise<number[]> {
  const [alpha, bravo, charlie] = [pick("green", "a"), pick("green", "b"), pick("green", "c")];
  await openWith(ctx, board(ctx, [alpha, bravo, charlie]));
  await tapDot(ctx.page, 2);
  ctx.answer({ body: board(ctx, [alpha, charlie]) });
  await pollOnce(ctx);
  await ctx.page.evaluate(SCROLLS);
  const start = await scrollLeft(ctx.page);
  await ctx.advance(RETURN_MS);
  assert.ok(await waitFor(async () => (await scrollLeft(ctx.page)) === 0), "Back on the overview.");
  // The browser tells of a scroll a frame after it, so wait for the event that it has ended.
  assert.ok(await waitFor(() => ctx.page.evaluate(SCROLL_ENDED)), "The strip moved.");
  const scrolls = await ctx.page.evaluate<number[]>("window.__scrolls.splice(0)");
  await ctx.advance(REMOVED_MS);
  await settle(ctx);
  assert.equal(await ctx.page.locator("#dots button").count(), 3, "The departed display went.");
  return scrolls.filter((x) => x !== start);
}

/**
 * The returns tried, up to and with the first that is seen on its way. A machine that stalls for as long
 * as the glide takes shows only its end, so one look can miss a glide that was there (localswim #0106).
 * A page that always jumps is never seen on its way, however often it is tried.
 */
async function returnsUntilSeen(ctx: UiContext): Promise<number[][]> {
  const tries: number[][] = [];
  while (tries.length < GLIDE_TRIES && !tries.some(onItsWay)) {
    // biome-ignore lint/performance/noAwaitInLoops: each try needs the page to itself
    tries.push(await returnedFromGone(ctx));
  }
  return tries;
}

/** Whether the strip was seen between the display it left and the overview. */
function onItsWay(scrolls: readonly number[]): boolean {
  return scrolls.some((x) => x > 0);
}

export const projectEdgeCases: UiCase[] = [
  {
    ids: ["UX-249"],
    title:
      "A red display's hero still gives the call: silent, then running late, then no move, then toss-up, then too early, then on time; a small block over its cap says so, unless it is silent",
    async run(ctx) {
      const base = ctx.example("afternoon");
      const body = { ...base, milestones: CALLS.map((call) => redAs(ctx, call)) };
      await showProject(ctx, body, "silent T03");
      const shown = await Promise.all(
        CALLS.map(async ({ project }) => {
          const display = displayOf(ctx.page, `${project} T03`);
          assert.equal(await display.locator(".flag.me").count(), 1, `${project} shows its ask.`);
          return await callOf(display);
        }),
      );
      assert.deepEqual(
        shown,
        CALLS.map(({ words }) => words),
      );
    },
  },
  {
    ids: ["UX-188"],
    title: "The return from a departed display glides, and under reduced motion it is a jump",
    async run(ctx) {
      const tries = await returnsUntilSeen(ctx);
      assert.ok(
        tries.some(onItsWay),
        `Without reduced motion the strip is seen on its way in one of ${tries.length} tries (${JSON.stringify(tries)}).`,
      );
      await ctx.page.emulateMedia({ reducedMotion: "reduce" });
      const jump = await returnedFromGone(ctx);
      assert.ok(
        jump.every((x) => x === 0),
        `Under reduced motion it is only ever seen at its end (${jump.join(", ")}).`,
      );
    },
  },
];
