// The iPad's tightest overview and turning the iPad (localswim #0069, #0073). Terry, 2026-12-13: "Yes,
// ship 1.09": the tablet's scale is the largest at which nine half slots fit with no scrolling while
// the STALE warning line and the GO CODE REVIEW line both show, in the home-screen app. Playwright
// cannot emulate safe-area insets, so the "ipad-app" device models the app as a screen 44 px shorter
// (types.ts, Device). Landscape is not designed; it MUST still work. Figures carry about 1 px of room.
import assert from "node:assert/strict";
import type { UiCase, UiContext } from "../types.ts";
import { at, type Json, near, openWith, settle } from "./overview-kit.ts";
import { areaOf, boxOf, cardsOf, healthOf } from "./overview-probe.ts";
import {
  HALF_SLOT_FLOOR,
  HALF_SLOTS,
  quiet,
  show,
  TABLET_HEIGHT,
  TABLET_SCALE,
  TABLET_WIDTH,
  type Viewport,
  viewportOf,
} from "./overview-tablet-kit.ts";

/** The least room nine half slots MUST leave in the tightest state, in CSS px (Terry's call). */
const SPARE_PX = 4;

/**
 * The stale example with four more running milestones: GO TO KEYBOARD and eight gray Cards fill
 * nine half slots, and its done milestone draws the GO CODE REVIEW line, so the warning line, nine
 * half slots and the line all share the screen, the tightest the tablet's overview gets.
 */
function staleWithNineSlots(body: Json): Json {
  const copy = structuredClone(body);
  const milestones = copy.milestones as Json[];
  const gray = milestones.find((m) => m.color === "gray");
  assert.ok(gray, "The stale example has a gray milestone.");
  for (const project of ["whiskey-extra", "xray-extra", "yankee-extra", "zulu-extra"]) {
    milestones.push({ ...structuredClone(gray), project });
  }
  return copy;
}

/** The dots' row ends on screen, at the bottom, and the dots clear the home bar. */
async function expectDots(ctx: UiContext, v: Viewport): Promise<void> {
  const dots = await boxOf(ctx.page, "#dots");
  const dot = await boxOf(ctx.page, "#dots button i");
  assert.ok(dots.b <= v.height + 0.5, `The dots' row ends on screen: ${dots.b} of ${v.height}.`);
  assert.ok(dot.b <= v.height - v.inset, "The dots clear the home bar.");
  assert.ok(dots.y >= v.height - 60, "The dots are at the bottom.");
}

/** STALE, the GO CODE REVIEW line and nine half slots: all on one screen, with room to spare. */
async function expectTightestFits(ctx: UiContext): Promise<void> {
  await openWith(ctx, staleWithNineSlots(ctx.example("stale")));
  const h = await healthOf(ctx.page);
  assert.equal(h.label, "STALE");
  assert.equal(h.warnShown, true, "The warning line shows.");
  assert.equal(await ctx.page.locator(".doneline").count(), 1, "The GO CODE REVIEW line shows.");
  const cards = await cardsOf(ctx.page);
  assert.equal(cards.length, HALF_SLOTS, "GO TO KEYBOARD and eight more: nine slots.");
  assert.equal(at(cards, 0).name, "GO TO KEYBOARD");
  const v = await viewportOf(ctx);
  assert.equal(v.half, true, "Nine half slots.");
  const area = await areaOf(ctx.page);
  assert.ok(
    area.scrollHeight <= area.clientHeight + 1,
    `Nine half slots fit without scrolling (${area.scrollHeight} > ${area.clientHeight}).`,
  );
  const spare = HALF_SLOTS * (at(cards, 0).box.h - HALF_SLOT_FLOOR);
  assert.ok(spare >= SPARE_PX, `At least ${SPARE_PX} px to spare: ${spare.toFixed(1)}.`);
  const bar = await boxOf(ctx.page, ".donebar");
  near(
    at(cards, HALF_SLOTS - 1).box.b,
    bar.y,
    1.5,
    "the last slot ends at the GO CODE REVIEW line",
  );
  await expectDots(ctx, v);
}

/** The page fills the screen at the tablet's scale: never the desktop column, nothing sideways. */
async function expectScaled(ctx: UiContext, width: number, height: number): Promise<void> {
  const v = await viewportOf(ctx);
  assert.equal(v.tablet, true);
  near(v.scale, TABLET_SCALE, 0.001, "the browser's scale");
  near(v.width, width, 1, "layout width");
  near(v.height, height, 1, "layout height");
  const phone = await boxOf(ctx.page, "#phone");
  near(phone.w, v.width, 0.5, "the page fills the width: no desktop column");
  near(phone.h, v.height, 0.5, "the page fills the height");
  assert.equal(v.pageOverflowsX, false, "Nothing scrolls sideways.");
}

const fitCases: UiCase[] = [
  {
    ids: ["UX-219", "UX-220", "UX-123"],
    title:
      "In the iPad's home-screen app, STALE with the GO CODE REVIEW line and nine half slots fits with no scrolling",
    device: "ipad-app",
    run: expectTightestFits,
  },
  {
    ids: ["UX-219", "UX-220"],
    title:
      "On the iPad's full screen, STALE with the GO CODE REVIEW line and nine half slots fits with no scrolling",
    device: "ipad",
    run: expectTightestFits,
  },
];

const turnCases: UiCase[] = [
  {
    ids: ["UX-221"],
    title: "Turned sideways, the iPad keeps the full-screen page at its scale and the slots scroll",
    device: "ipad-landscape",
    async run(ctx) {
      const cards = await show(ctx, quiet(HALF_SLOTS));
      await expectScaled(ctx, TABLET_HEIGHT, TABLET_WIDTH);
      assert.equal(cards.length, HALF_SLOTS);
      const area = await areaOf(ctx.page);
      assert.ok(at(cards, 0).box.h >= HALF_SLOT_FLOOR - 0.1, "A slot never shrinks below 83.5.");
      assert.ok(area.scrollHeight > area.clientHeight, "The slots scroll rather than squeeze.");
      await expectDots(ctx, await viewportOf(ctx));
    },
  },
  {
    ids: ["UX-220", "UX-221"],
    title:
      "Turning the iPad to landscape and back keeps its scale and never shows the desktop column",
    device: "ipad",
    async run(ctx) {
      await show(ctx, quiet(HALF_SLOTS));
      await expectScaled(ctx, TABLET_WIDTH, TABLET_HEIGHT);
      await ctx.page.setViewportSize({ width: 1180, height: 820 });
      await settle(ctx);
      await expectScaled(ctx, TABLET_HEIGHT, TABLET_WIDTH);
      await ctx.page.setViewportSize({ width: 820, height: 1180 });
      await settle(ctx);
      await expectScaled(ctx, TABLET_WIDTH, TABLET_HEIGHT);
      const area = await areaOf(ctx.page);
      assert.ok(area.scrollHeight <= area.clientHeight + 1, "Back in portrait, nine slots fit.");
    },
  },
];

const tabletFitCases: UiCase[] = [...fitCases, ...turnCases];

export { tabletFitCases };
