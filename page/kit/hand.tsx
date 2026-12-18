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
 * svg.hand with its aria-label, pointing at its hour (UX-057 to UX-062). The caller sizes it, a 0.8 em square, and
 * puts its top left corner on the last digit's center; it centers itself there, turns to its hour and moves 0.9 em
 * that way.
 */
export function Hand(props: { readonly bin: TrendBin }): VNode {
  // Drawn flat in a 24-unit square, a shaft from 4 to 19 and a head 6 units each way, its tip inked to 21 by the
  // 4-unit stroke's round cap (page-hooks.md, ".pc svg.hand"). The caller puts the square's corner on the last digit's
  // center; a transform, which layout does not round to 64ths of a px, centers it there, turns it and moves it out. The
  // shape, stroke and transform are 1.0's, measured on its running page (docs/proofs/look.md).
  return (
    <svg
      class="hand"
      viewBox="0 0 24 24"
      role="img"
      aria-label={binWords(props.bin)}
      style={`transform: translate(-50%, -50%) rotate(${String(ANGLE[props.bin])}deg) translateX(0.9em)`}
    >
      <path d="M4 12h15M13 6l6 6-6 6" />
    </svg>
  );
}
