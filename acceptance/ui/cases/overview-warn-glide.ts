// Overview checks: the cards glide as the warning line comes and goes (localswim swimcoach #0088;
// UX-235). overview-glide-kit.ts pauses the page at the line's change and steps through it, so no case
// here reads a move by the wall clock.
import assert from "node:assert/strict";
import type { Device, UiCase, UiContext } from "../types.ts";
import {
  arm,
  type Glide,
  glideOf,
  noSnap,
  release,
  smooth,
  unseen,
  watchGlides,
  whole,
} from "./overview-glide-kit.ts";
import {
  board,
  fillers,
  type Json,
  near,
  older,
  openWith,
  type Pick,
  POLL_MS,
  pick,
  pollOnce,
  settle,
  titleOf,
} from "./overview-kit.ts";
import { areaOf, boxOf, cardsOf, healthOf } from "./overview-probe.ts";

/** LIVE holds 75 s after the last good poll (UX-205); the box turns OFFLINE in the 10 s after these. */
const STILL_LIVE_MS = 70_000;
const TURNS_OFFLINE_MS = 10_000;
const STALE_SECONDS = 26 * 60;
/** Halfway through a 0.3 s phase: of the exits, of the glide after them, and of the arrivals last. */
const MID_EXIT_MS = 150;
const MID_GLIDE_MS = 450;
const MID_ARRIVAL_MS = 750;
/** When the arrivals start, after the exits and the glide. */
const ARRIVALS_MS = 600;
const GAP_PX = 10;
/** The least the line takes from the area, in px, so a case cannot pass on a line that takes no room. */
const LEAST_ROOM_PX = 40;
/** Too long for a Title line at the stylesheet's size, so its font size follows the slot's. */
const LONG = "mobile-onboarding-redesign";

/** Loses the board and stops just before the box turns OFFLINE. */
async function almostOffline(ctx: UiContext): Promise<void> {
  ctx.answer({ fail: "abort" });
  await ctx.advance(STILL_LIVE_MS);
  await settle(ctx);
  assert.equal((await healthOf(ctx.page)).label, "LIVE");
}

/** Loses the board until the box reads OFFLINE, from whatever it read before. */
async function untilOffline(ctx: UiContext): Promise<void> {
  ctx.answer({ fail: "abort" });
  await ctx.advance(STILL_LIVE_MS);
  await settle(ctx);
  await ctx.advance(TURNS_OFFLINE_MS);
  await settle(ctx);
}

/** Opens `body` LIVE, loses the board, and lets the change to OFFLINE run to its end. */
async function offline(ctx: UiContext, body: Json): Promise<void> {
  await openWith(ctx, body);
  await almostOffline(ctx);
  await ctx.advance(TURNS_OFFLINE_MS);
  await settle(ctx);
  assert.equal((await healthOf(ctx.page)).label, "OFFLINE");
}

/** Arms the next change of the line, answers `body`, and lets one poll fetch it. */
async function changeTo(ctx: UiContext, body: Json, at: number | null = null): Promise<void> {
  await arm(ctx, at);
  ctx.answer({ body });
  await ctx.advance(POLL_MS);
}

/** Every slot of the grid, half height, one with a long name, and a done milestone for the bar. */
function slotsAndBar(slots: number): Pick[] {
  return [pick("green", LONG), ...fillers(slots - 1), pick("done", "zulu")];
}

/** Asserts a full grid fills the card area: nothing scrolls, and the last slot ends at its bottom. */
async function fits(ctx: UiContext): Promise<void> {
  const area = await areaOf(ctx.page);
  assert.ok(area.scrollHeight <= area.clientHeight + 1, "The slots fit without scrolling.");
  let { bottom } = area;
  if ((await ctx.page.locator(".donebar").count()) > 0) {
    ({ y: bottom } = await boxOf(ctx.page, ".donebar"));
  }
  const last = (await cardsOf(ctx.page)).at(-1);
  near(last?.box.b ?? Number.NaN, bottom, 1.5, "The last slot ends at the area's bottom");
}

/** Ends the glide and asserts that every card rests exactly where the last frame showed it. */
async function rests(ctx: UiContext, g: Glide): Promise<void> {
  await release(ctx);
  await settle(ctx);
  const cards = await cardsOf(ctx.page);
  const last = g.frames.at(-1);
  assert.ok(last, "The glide was stepped through.");
  assert.equal(cards.length, last.cards.length);
  cards.forEach((card, i) => {
    near(card.box.y, last.cards[i]?.top ?? Number.NaN, 0.1, `${card.name} rests where it landed`);
    near(card.box.h, last.cards[i]?.height ?? Number.NaN, 0.1, `${card.name} rests at its size`);
    near(card.nameSize, last.cards[i]?.font ?? Number.NaN, 0.05, `${card.name}'s Title line rests`);
  });
}

/** The same, for a grid that fits the area. */
async function landed(ctx: UiContext, g: Glide): Promise<void> {
  await rests(ctx, g);
  await fits(ctx);
}

/** Asserts the cards move as one: each keeps its gap to the one above, and the bar stays put. */
function together(g: Glide): void {
  [g.after, ...g.frames].forEach((f, i) => {
    f.cards.slice(1).forEach((card, j) => {
      const above = f.cards[j];
      assert.ok(above);
      const gap = card.top - above.top - above.height;
      near(gap, GAP_PX, 0.3, `Step ${i}: the gap above ${card.name}`);
    });
    assert.ok(f.bar && g.before.bar, "The GO CODE REVIEW line shows.");
    near(f.bar.top, g.before.bar.top, 0.3, `Step ${i}: the GO CODE REVIEW line stays`);
  });
}

/** Every check of a line that comes or goes with no change of the board. */
function glidesWhole(ctx: UiContext, g: Glide, picks: readonly Pick[]): void {
  noSnap(g);
  smooth(g);
  together(g);
  whole(
    g,
    picks.filter((p) => p.kind !== "done").map((p) => titleOf(ctx, p)),
  );
}

function comesAndGoes(device: Device, slots: number): UiCase {
  return {
    ids: ["UX-235"],
    title: `On the ${device}, ${slots} half slots glide as the warning line comes and as it goes, whole in every frame`,
    device,
    async run(ctx) {
      const picks = slotsAndBar(slots);
      await watchGlides(ctx);
      await openWith(ctx, board(ctx, picks));
      await almostOffline(ctx);
      await arm(ctx);
      await ctx.advance(TURNS_OFFLINE_MS);
      const coming = await glideOf(ctx);
      const room = (coming.frames.at(-1)?.areaTop ?? 0) - coming.before.areaTop;
      assert.ok(room >= LEAST_ROOM_PX, `The line takes ${room} px from the area.`);
      glidesWhole(ctx, coming, picks);
      await landed(ctx, coming);
      assert.equal((await healthOf(ctx.page)).label, "OFFLINE");
      await changeTo(ctx, board(ctx, picks));
      const going = await glideOf(ctx);
      glidesWhole(ctx, going, picks);
      const back = going.frames.at(-1)?.areaTop ?? 0;
      near(back, coming.before.areaTop, 0.1, "The area's top edge is back");
      await landed(ctx, going);
      assert.equal((await healthOf(ctx.page)).label, "LIVE");
    },
  };
}

/** Four half slots before the poll; after it GO TO KEYBOARD arrives, two leave, and two grow to full. */
const BEFORE: readonly Pick[] = [
  pick("green", "alpha"),
  pick("green", "bravo"),
  pick("green", "charlie"),
  pick("green", LONG),
];
const AFTER: readonly Pick[] = [
  pick("red", "foxtrot", { needs_me: "Choose a database" }),
  pick("green", "alpha"),
  pick("green", LONG),
];
const STAY: readonly Pick[] = [pick("green", "alpha"), pick("green", LONG)];

function midDraw(at: number, phase: string): UiCase {
  return {
    ids: ["UX-235"],
    title: `The warning line going and coming while a changed board is ${phase} snaps nothing`,
    async run(ctx) {
      const stay = STAY.map((p) => titleOf(ctx, p));
      await watchGlides(ctx);
      await offline(ctx, board(ctx, BEFORE));
      await changeTo(ctx, board(ctx, AFTER), at);
      const going = await glideOf(ctx);
      noSnap(going);
      smooth(going);
      whole(going, stay);
      unseen(going, "GO TO KEYBOARD", ARRIVALS_MS - at);
      await landed(ctx, going);
      assert.equal((await healthOf(ctx.page)).label, "LIVE");
      ctx.answer({ body: board(ctx, BEFORE) });
      await pollOnce(ctx);
      await release(ctx);
      await changeTo(ctx, older(board(ctx, AFTER), STALE_SECONDS), at);
      const coming = await glideOf(ctx);
      noSnap(coming);
      smooth(coming);
      whole(coming, stay);
      unseen(coming, "GO TO KEYBOARD", ARRIVALS_MS - at);
      await landed(ctx, coming);
      assert.equal((await healthOf(ctx.page)).label, "STALE");
    },
  };
}

const warnGlideCases: UiCase[] = [
  comesAndGoes("phone", 6),
  comesAndGoes("ipad", 9),
  comesAndGoes("ipad-app", 9),
  midDraw(MID_EXIT_MS, "on its exits"),
  midDraw(MID_GLIDE_MS, "on its glide"),
  midDraw(MID_ARRIVAL_MS, "on its arrivals"),
];

export {
  almostOffline,
  changeTo,
  fits,
  MID_EXIT_MS,
  offline,
  rests,
  slotsAndBar,
  TURNS_OFFLINE_MS,
  untilOffline,
  warnGlideCases,
};
