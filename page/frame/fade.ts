// The health box's fades and the displays' gray (UX-274, UX-185): what a look at the box does, and what each fade
// moves. Pure, so Node tests it as it is. frame.css draws the same gray as `#pages.gray`, and frame-css.test.ts checks
// that the two agree.
import type { HealthView } from "./health.ts";

/** The health box's fades, out and in (UX-274). */
export const FADE_MS = 300;

/** A fade's keyframe: what the box, the warning line and the displays animate. A type, so it is a Keyframe. */
export type Look = {
  readonly opacity: number;
  readonly filter?: string;
};

export const OUT: readonly Look[] = [{ opacity: 1 }, { opacity: 0 }];
export const IN: readonly Look[] = [{ opacity: 0 }, { opacity: 1 }];
/** The displays as drawn, and grayed: frame.css's `#pages.gray`. */
export const CLEAR: Look = { opacity: 1, filter: "grayscale(0)" };
export const GRAY: Look = { opacity: 0.4, filter: "grayscale(1)" };

/** The timing of a fade: out eases in, in eases out. */
export function fadeTiming(direction: "out" | "in"): { duration: number; easing: string; delay: number } {
  return { duration: FADE_MS, easing: direction === "out" ? "ease-in" : "ease-out", delay: 0 };
}

/** What the page is doing when it looks at the box. */
export interface FadeScene {
  /** The page has been revealed (UX-247). Before that a change is written at once. */
  readonly revealed: boolean;
  readonly reducedMotion: boolean;
  readonly hidden: boolean;
}

/**
 * What one look at the box does, when no fade is running:
 * - "same": the state is the one shown; only the warning line's words and the gray are brought up to date.
 * - "write": a new state is written at once, before the reveal, under reduced motion, or in a hidden tab.
 * - "fade": a new state fades: out, written, then in (fadeIn).
 */
export function healthStep(view: HealthView, shown: HealthView, scene: FadeScene): "same" | "write" | "fade" {
  if (view.health === shown.health) {
    return "same";
  }
  if (!scene.revealed || scene.reducedMotion || scene.hidden) {
    return "write";
  }
  return "fade";
}

/** Whether the warning line fades out with the box: only when it shows words. */
export function warnFadesOut(shown: HealthView): boolean {
  return shown.warn !== "";
}

/**
 * What fades in once the newest state is written: the warning line when it has words, and the displays' gray when it
 * changed, from the old look to the new.
 */
export function fadeIn(
  before: HealthView,
  newest: HealthView,
): { readonly warn: boolean; readonly gray: readonly Look[] | null } {
  let gray: readonly Look[] | null = null;
  if (before.gray !== newest.gray) {
    gray = newest.gray ? [CLEAR, GRAY] : [GRAY, CLEAR];
  }
  return { warn: newest.warn !== "", gray };
}
