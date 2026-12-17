// Shared by the iPad cases (overview-tablet.ts, overview-tablet-fit.ts; localswim #0069): the
// tablet's figures, a probe of the page's viewport and device mark, and quiet boards.
import type { UiContext } from "../types.ts";
import { board, openWith, type Pick, pick } from "./overview-kit.ts";
import { type CardInfo, cardsOf, probe } from "./overview-probe.ts";

const GAP = 10;
const FULL_SLOTS = 4;
const HALF_SLOTS = 9;
const HALF_SLOT_FLOOR = 83.5;
/** The tablet's scale, device.js TABLET_SCALE, as the viewport meta writes it for the iPad Air. */
const TABLET_SCALE = 820 / 752;
/** The iPad Air's portrait width, 820 CSS px, over the scale: 752 x 1082 CSS px. */
const TABLET_WIDTH = 752;
const TABLET_HEIGHT = 1180 / TABLET_SCALE;
const TABLET_META = "width=752, initial-scale=1.090426, viewport-fit=cover";

/** What the page's viewport and device mark read. */
interface Viewport {
  /** The visible width and height in CSS px, fractional: innerWidth and innerHeight round down. */
  readonly width: number;
  readonly height: number;
  readonly clientWidth: number;
  readonly scale: number;
  readonly tablet: boolean;
  readonly meta: string;
  readonly half: boolean;
  /** env(safe-area-inset-bottom) in CSS px: the home bar's clearance. */
  readonly inset: number;
  readonly pageOverflowsX: boolean;
}

const VIEWPORT_PROBE = `(() => {
  const gauge = document.createElement('div');
  gauge.style.cssText = 'position:fixed;bottom:0;height:0;padding-bottom:env(safe-area-inset-bottom)';
  document.body.append(gauge);
  const inset = gauge.getBoundingClientRect().height;
  gauge.remove();
  const cards = q('#pages .cards');
  return {
    width: visualViewport.width, height: visualViewport.height, clientWidth: document.documentElement.clientWidth,
    scale: visualViewport.scale, tablet: document.documentElement.classList.contains('tablet'),
    meta: q('meta[name="viewport"]').getAttribute('content'),
    half: cards ? cards.classList.contains('half') : false, inset,
    pageOverflowsX: document.documentElement.scrollWidth > document.documentElement.clientWidth + 1,
  };
})()`;

function viewportOf(ctx: UiContext): Promise<Viewport> {
  return probe<Viewport>(ctx.page, VIEWPORT_PROBE);
}

/** `n` quiet green Cards in server order. */
function quiet(n: number): Pick[] {
  return Array.from({ length: n }, (_, i) =>
    pick("green", `slot-${String(i + 1).padStart(2, "0")}`),
  );
}

async function show(ctx: UiContext, picks: readonly Pick[]): Promise<CardInfo[]> {
  await openWith(ctx, board(ctx, picks));
  return await cardsOf(ctx.page);
}

export type { Viewport };
export {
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
};
