// The iPad and the laptop (localswim #0069): the page on Terry's iPad Air 11 inch in portrait, and in
// a laptop's browser. Each case names its device (types.ts, Device). Turning the iPad and the
// overview's tightest state are in overview-tablet-fit.ts. Measured figures carry about 1 px of room.
import assert from "node:assert/strict";
import type { UiCase, UiContext } from "../types.ts";
import { at, near, openWith } from "./overview-kit.ts";
import { type Area, areaOf, boxOf, cardsOf } from "./overview-probe.ts";
import {
  FULL_SLOTS,
  GAP,
  HALF_SLOT_FLOOR,
  HALF_SLOTS,
  quiet,
  show,
  TABLET_HEIGHT,
  TABLET_META,
  TABLET_SCALE,
  TABLET_WIDTH,
  viewportOf,
} from "./overview-tablet-kit.ts";

/** A full slot is a quarter of the area less its gaps; a half slot a ninth. */
function slotOf(a: Area, rows: number): number {
  return (a.bottom - a.top - (rows - 1) * GAP) / rows;
}

/** One to four slots on the iPad: full, each a quarter of the area. */
async function expectFull(ctx: UiContext, n: number): Promise<void> {
  const cards = await show(ctx, quiet(n));
  const area = await areaOf(ctx.page);
  assert.equal((await viewportOf(ctx)).half, false, `${n} slots are full height.`);
  for (const c of cards) {
    near(c.box.h, slotOf(area, FULL_SLOTS), 0.6, `${n} slots: a full slot is a quarter`);
  }
  near(at(cards, 0).box.y, area.top, 0.5, "slots start at the top of the area");
  if (n < FULL_SLOTS) {
    assert.ok(at(cards, n - 1).box.b < area.bottom - 50, `${n} slots leave empty space below.`);
  }
}

/** Five to nine slots on the iPad: half, each a ninth of the area, and all on one screen. */
async function expectHalf(ctx: UiContext, n: number): Promise<void> {
  const cards = await show(ctx, quiet(n));
  const area = await areaOf(ctx.page);
  assert.equal((await viewportOf(ctx)).half, true, `${n} slots are half height.`);
  const heights = cards.map((c) => c.box.h);
  // At a fractional scale the browser snaps each slot to device pixels, so heights differ by a hair.
  assert.ok(Math.max(...heights) - Math.min(...heights) <= 0.5, "Every slot is as tall.");
  near(at(cards, 0).box.h, slotOf(area, HALF_SLOTS), 0.6, `${n} slots: a half slot is a ninth`);
  assert.ok(area.scrollHeight <= area.clientHeight + 1, `${n} half slots fit without scrolling.`);
}

const scaleCases: UiCase[] = [
  {
    ids: ["UX-220", "UX-216"],
    title: "On the iPad the page lays out at 752 x 1082 CSS px and shows at about 1.09",
    device: "ipad",
    async run(ctx) {
      await openWith(ctx, ctx.example("afternoon"));
      const v = await viewportOf(ctx);
      assert.equal(v.tablet, true, "The page marks the iPad as a tablet.");
      assert.equal(v.meta, TABLET_META);
      near(v.width, TABLET_WIDTH, 0.5, "layout width");
      near(v.clientWidth, TABLET_WIDTH, 0.5, "the root's width");
      near(v.scale, TABLET_SCALE, 0.001, "the browser's scale");
      near(v.height, TABLET_HEIGHT, 1, "layout height");
      const phone = await boxOf(ctx.page, "#phone");
      near(phone.w, TABLET_WIDTH, 0.5, "the page fills the width: no desktop column");
      near(phone.x, 0, 0.5, "the page starts at the left edge");
      assert.equal(v.pageOverflowsX, false, "Nothing scrolls sideways.");
    },
  },
  {
    ids: ["UX-216"],
    title: "On the phone the page carries no tablet mark and keeps its viewport",
    async run(ctx) {
      await openWith(ctx, ctx.example("afternoon"));
      const v = await viewportOf(ctx);
      assert.equal(v.tablet, false);
      assert.equal(v.meta, "width=device-width, initial-scale=1, viewport-fit=cover");
      near(v.width, 402, 0.5, "layout width");
      assert.equal((await cardsOf(ctx.page)).length, 5);
      assert.equal(
        v.half,
        true,
        "GO TO KEYBOARD and four Cards are half slots on the phone (3/6).",
      );
    },
  },
  {
    ids: ["UX-153", "UX-216"],
    title:
      "A laptop's browser (fine pointer, wide screen) keeps the centered 402 x 874 column and no tablet mark",
    device: "laptop",
    async run(ctx) {
      await openWith(ctx, ctx.example("afternoon"));
      const v = await viewportOf(ctx);
      assert.equal(v.tablet, false, "A fine pointer is not a tablet.");
      near(v.width, 1280, 0.5, "layout width");
      const phone = await boxOf(ctx.page, "#phone");
      near(phone.w, 402, 0.5, "column width");
      near(phone.h, 874, 0.5, "column height");
      near(phone.cx, 640, 14, "the column is centered");
    },
  },
];

const gridCases: UiCase[] = [
  {
    ids: ["UX-219"],
    title:
      "The iPad's 4/9 grid: one to four slots are full, each a quarter of the area; five to nine are half and fit",
    device: "ipad",
    async run(ctx) {
      for (const n of [1, 2, 3, 4]) {
        // biome-ignore lint/performance/noAwaitInLoops: each count opens its own board in turn
        await expectFull(ctx, n);
      }
      for (const n of [5, 6, 7, 8, 9]) {
        // biome-ignore lint/performance/noAwaitInLoops: each count opens its own board in turn
        await expectHalf(ctx, n);
      }
    },
  },
  {
    ids: ["UX-219"],
    title: "On the iPad more than nine slots scroll; a slot never shrinks below its content",
    device: "ipad",
    async run(ctx) {
      const ten = await show(ctx, quiet(HALF_SLOTS + 1));
      const area = await areaOf(ctx.page);
      assert.equal(area.overflowY, "auto");
      assert.ok(area.scrollHeight > area.clientHeight, "Ten slots scroll.");
      assert.ok(at(ten, 0).box.h >= HALF_SLOT_FLOOR - 0.1, "A slot never shrinks below 83.5.");
    },
  },
  {
    ids: ["UX-123", "UX-219"],
    title:
      "On the iPad with nine half slots the dots sit fully inside the screen, above the home-bar inset",
    device: "ipad",
    async run(ctx) {
      const cards = await show(ctx, quiet(HALF_SLOTS));
      assert.equal(cards.length, HALF_SLOTS);
      const v = await viewportOf(ctx);
      assert.equal(v.half, true);
      const dots = await boxOf(ctx.page, "#dots");
      const dot = await boxOf(ctx.page, "#dots button i");
      assert.ok(dots.y >= at(cards, HALF_SLOTS - 1).box.b, "The dots sit below the ninth slot.");
      assert.ok(
        dots.b <= v.height + 0.5,
        `The dots' row ends on screen: ${dots.b} of ${v.height}.`,
      );
      assert.ok(dot.b <= v.height - v.inset, "The dots clear the home bar.");
      assert.ok(dots.y >= v.height - 60, "The dots are at the bottom.");
    },
  },
];

const tabletCases: UiCase[] = [...scaleCases, ...gridCases];

export { tabletCases };
