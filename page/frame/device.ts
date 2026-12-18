// The device, its viewport and the iPad's scale (docs/design.md, section 2.10; UX-216, UX-220, UX-221), as pure math the
// frame applies.
import type { Device } from "./api.ts";

/** How much larger than 1.0's layout the iPad shows the page. */
export const TABLET_SCALE = 1.09;
/** The shorter screen side, in CSS px, from which a coarse pointer is a tablet. */
export const TABLET_MIN_SIDE = 760;

/**
 * The viewport meta's content on a tablet: it lays out at the screen's shorter side over 1.09, rounded, and is shown
 * at that side over the width. Turned sideways it keeps the scale, and lays out as wide as the longer side allows.
 */
export function tabletViewport(screenWidth: number, screenHeight: number, landscape: boolean): string {
  const shorter = Math.min(screenWidth, screenHeight);
  const longer = Math.max(screenWidth, screenHeight);
  const width = Math.round(shorter / TABLET_SCALE);
  const scale = shorter / width;
  const across = landscape ? longer : shorter;
  return `width=${String(Math.round(across / scale))}, initial-scale=${scale.toFixed(6)}, viewport-fit=cover`;
}

/** The phone's viewport, and a laptop's: index.html's own, which frame-css.test.ts checks. */
export const PHONE_VIEWPORT = "width=device-width, initial-scale=1, viewport-fit=cover";

/** UX-216: a coarse pointer and a screen whose shorter side is 760 CSS px or more is a tablet; a fine pointer a laptop. */
export function deviceOf(coarse: boolean, fine: boolean, shorterSide: number): Device {
  if (coarse && shorterSide >= TABLET_MIN_SIDE) {
    return "tablet";
  }
  return fine ? "laptop" : "phone";
}
