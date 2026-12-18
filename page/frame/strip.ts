// What the strip of displays and its dots show, from the displays `Departures.next` returns (page-hooks.md, "The
// displays"; UX-113, UX-114, UX-124, UX-260; docs/design.md, section 2.16). Pure, so Node tests it as it is.
import type { StateBody } from "../../shared/contract.ts";
import type { DisplayEntry } from "../departed/api.ts";
import type { DisplayKey } from "./api.ts";
import { OVERVIEW } from "./api.ts";

/** One dot as drawn: its class, or none, and what a screen reader calls it. */
export interface DotView {
  readonly key: DisplayKey;
  readonly className: string | undefined;
  readonly label: string;
}

/** The milestone's title: project, a space, milestone (api.md 6.2). The overview has none. */
export function titleOf(entry: DisplayEntry): string {
  return entry.milestone === null ? "" : `${entry.milestone.project} ${entry.milestone.milestone}`;
}

/** section.page, and section.page.departed for a display whose milestone left the board. */
export function sectionClass(entry: DisplayEntry): string {
  return entry.departed ? "page departed" : "page";
}

/**
 * The dots, one for each display in the same order. "all" is the overview's square dot, "on" the lit one, and
 * "gone" a departed display's, which a screen reader calls "Off the board".
 */
export function dotViews(entries: readonly DisplayEntry[], lit: number): DotView[] {
  return entries.map((entry, index) => {
    const classes = [entry.key === OVERVIEW ? "all" : "", index === lit ? "on" : "", entry.departed ? "gone" : ""];
    const named = classes.filter((name) => name !== "");
    let label = titleOf(entry);
    if (entry.key === OVERVIEW) {
      label = "All projects";
    } else if (entry.departed) {
      label = "Off the board";
    }
    return { key: entry.key, className: named.length === 0 ? undefined : named.join(" "), label };
  });
}

/**
 * Where the viewer is before and after the strip changes (UX-124): the display in view stays in view. A display
 * that is gone leaves the viewer at the same place, or at the last display when there are fewer.
 */
export function heldIndex(
  before: readonly DisplayEntry[],
  after: readonly DisplayEntry[],
  viewing: DisplayKey,
): { readonly was: number; readonly now: number } {
  const was = before.findIndex((entry) => entry.key === viewing);
  let now = after.findIndex((entry) => entry.key === viewing);
  if (now < 0) {
    now = Math.min(Math.max(was, 0), after.length - 1);
  }
  return { was, now };
}

/**
 * Whether a glide that PageApi.go() started has ended, given where the strip is and the event that says so: it has
 * arrived when the strip is within 1 px of the target's left, and it has ended anywhere at scrollend, so that go()'s
 * promise always settles, even when a finger stops the glide elsewhere or the target is out of reach.
 */
export function glideEnded(scrollLeft: number, target: number, event: "scroll" | "scrollend"): boolean {
  return event === "scrollend" || Math.abs(scrollLeft - target) <= 1;
}

/**
 * The displays to draw: none before the first good poll, as 1.0 draws neither a display nor a dot while the box
 * waits (docs/proofs/look.md, overview-waiting); after it, what `next` (Departures.next) makes of the body.
 */
export function displaysFor(
  prev: readonly DisplayEntry[],
  body: StateBody | null,
  viewing: DisplayKey,
  next: (prev: readonly DisplayEntry[], body: StateBody, viewing: DisplayKey) => readonly DisplayEntry[],
): readonly DisplayEntry[] {
  return body === null ? [] : next(prev, body, viewing);
}

/**
 * The display at rest under the strip's scroll, or the one most in view during a glide: the nearest whole display,
 * from the first to the last. A strip with no width yet is at the first.
 */
export function restIndex(scrollLeft: number, across: number, count: number): number {
  if (across <= 0) {
    return 0;
  }
  return Math.max(0, Math.min(count - 1, Math.round(scrollLeft / across)));
}

/** The arrow keys step through the displays: right to the next, left to the one before, and any other key none. */
export function arrowStep(key: string): -1 | 0 | 1 {
  if (key === "ArrowRight") {
    return 1;
  }
  return key === "ArrowLeft" ? -1 : 0;
}
