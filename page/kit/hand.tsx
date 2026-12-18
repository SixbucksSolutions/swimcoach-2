// page/kit/hand.tsx — face. The clock hand that a Card and a project's hero both draw.
import type { VNode } from "preact";
import type { TrendBin } from "../../shared/contract.ts";
import { binWords } from "./words.ts";

/** Where each bin points, in degrees clockwise from 3 o'clock (UX-057 to UX-061). */
const ANGLE: { readonly [B in TrendBin]: number } = {
  sharp_up: -90,
  up: -45,
  flat: 0,
  down: 45,
  sharp_down: 90,
};

/**
 * svg.hand with its aria-label, drawn pointing at its hour (UX-057 to UX-062). Placing it by the last digit is the
 * caller's.
 */
export function Hand(props: { readonly bin: TrendBin }): VNode {
  // Drawn flat in a 24-unit square, its tip inked to 21, then turned about the square's center, so that the
  // element's box is always the whole square (page-hooks.md, ".pc svg.hand").
  return (
    <svg class="hand" viewBox="0 0 24 24" role="img" aria-label={binWords(props.bin)}>
      <g transform={`rotate(${String(ANGLE[props.bin])} 12 12)`}>
        <path d="M4 12H19.6M14.4 6.8L19.6 12L14.4 17.2" />
      </g>
    </svg>
  );
}
