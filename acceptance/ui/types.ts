// The frozen case format of the black-box UI acceptance suite (MVP-11). Written by the Lead before
// dispatch, exactly as docs/planning/t5-interfaces.md gives it; a change is a re-freeze, not an edit.
// Re-frozen for localswim #0069: a case MAY name the device it runs on (`device`); a case that names
// none runs on the phone, as every case did before.
// Re-frozen for localswim #0089: a poll MAY be answered 404, as a retired API date is.
// The suite MUST NOT import from src/, cli/, test/ or public/ (biome.jsonc enforces it).
import type { Page } from "playwright";

/** What the page's next state poll gets: a body (schema-checked), or a failure. */
export type Answer =
  | { readonly body: unknown } // 200 with this JSON body; it MUST match state.schema.json
  | { readonly fail: "abort" | 401 | 403 | 404 | "redirect" | 500 };

/**
 * The device a case runs on (localswim #0069). Each is a fresh browser context, Playwright's clock
 * installed:
 * - "phone": Terry's iPhone 16 Pro, 402 x 874 CSS px, device scale 3, mobile and touch on (the default).
 * - "ipad": Terry's iPad Air 11 inch (M2) in portrait, 820 x 1180 CSS px, device scale 2, mobile and
 *   touch on.
 * - "ipad-app": the same iPad as a home-screen app, modeled as a screen 44 px shorter, 820 x 1136:
 *   Playwright cannot emulate safe-area insets, so the status bar (about 24 pt) and the home bar
 *   (about 20 pt) come off the screen's height instead.
 * - "ipad-landscape": the same iPad turned sideways, 1180 x 820.
 * - "laptop": a desktop browser, 1280 x 800, device scale 2, mobile and touch off (a fine pointer).
 */
export type Device = "phone" | "ipad" | "ipad-app" | "ipad-landscape" | "laptop";

export interface UiContext {
  /** The page on the case's device (402 x 874 CSS px on the phone), Playwright's clock installed. */
  readonly page: Page;
  /** Answers every later state poll with this, until the next call. Call it before open(). */
  answer: (next: Answer) => void;
  /** Loads "/" and waits until the page has revealed itself (the first poll drawn). */
  open: () => Promise<void>;
  /** Moves the page's clock on by ms, running its timers (polls, the status clock, animations). */
  advance: (ms: number) => Promise<void>;
  /** A contract example (contract/schemas/examples/state.<name>.json) with every time moved so its
   * `now` is the page clock's now, as mocks/tools/render-page.py does. */
  example: (name: string) => Record<string, unknown>;
  /** The page clock's now, in epoch seconds. */
  now: () => number;
}

export interface UiCase {
  /** The UX ledger rows this case proves, such as ["UX-058", "UX-059"]. Every row MUST be live (its
   * V1 cell reads Pending). */
  readonly ids: readonly string[];
  readonly title: string;
  /** The device the case runs on; "phone" when left out. */
  readonly device?: Device;
  run: (ctx: UiContext) => Promise<void>; // throws (node:assert) on failure
}
