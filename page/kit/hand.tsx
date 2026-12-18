// page/kit/hand.tsx — face of `frame`'s kit (docs/design.md 2.10). The clock hand that a Card and a project's hero both
// draw.
import type { VNode } from "preact";
import type { TrendBin } from "../../shared/contract.ts";
import { binWords } from "./words.ts";

/**
 * svg.hand with its aria-label, drawn pointing at its hour (UX-057 to UX-062). Placing it by the last digit is the
 * caller's.
 */
export function Hand(props: { readonly bin: TrendBin }): VNode {
  // Drawn flat, pointing at 3 o'clock, in a 24-unit square: a shaft from 4 to 19 on the middle line and two arms at
  // 45 degrees, from 6 and 18 back to the tip, so that the round join inks the tip to 21 (page-hooks.md, ".pc
  // svg.hand"). The style sheet turns the whole square to its hour by the class turn-<bin> (page/frame/frame.css),
  // so the element's box is the square, turned. Measured on 1.0 as boxes and pixels (docs/proofs/look.md).
  return (
    <svg class={`hand turn-${props.bin}`} viewBox="0 0 24 24" role="img" aria-label={binWords(props.bin)}>
      <path d="M4 12H19M13 6L19 12L13 18" />
    </svg>
  );
}
