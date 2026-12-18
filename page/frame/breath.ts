// The breath (UX-211, UX-233, UX-267): which CSS animations are breaths, and how a good poll keeps their place in the
// cycle. Pure, so Node tests it as it is. frame.css names the same animations and cycle, and frame-css.test.ts checks
// that the two agree.

/** A breath's cycle, in ms: the duration frame.css gives both breaths. */
export const CYCLE_MS = 2000;

/** The @keyframes of frame.css that breathe: the health box's dot, and every element with BREATH_CLASS. */
export const BREATH_ANIMATIONS: readonly string[] = ["dot-breath", "card-breath"];

/** Whether a CSS animation of this name is a breath. */
export function isBreath(animationName: string): boolean {
  return BREATH_ANIMATIONS.includes(animationName);
}

/**
 * The start time that takes a breath back by whole cycles to `now`, so that it keeps its place in the cycle
 * (UX-233): `now` less the time into the current cycle, which is never negative.
 */
export function rewoundStart(now: number, start: number): number {
  return now - ((((now - start) % CYCLE_MS) + CYCLE_MS) % CYCLE_MS);
}
