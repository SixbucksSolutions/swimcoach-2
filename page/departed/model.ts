// Which displays the strip holds, and the countdown's words (UX-187 to UX-189; docs/design.md, section 2.16). Pure, so
// Node tests it as it is.
import type { StateBody } from "../../shared/contract.ts";
import { milestoneKey } from "../../shared/contract.ts";
import type { DisplayKey } from "../frame/api.ts";
import { OVERVIEW } from "../frame/api.ts";
import { titleOf as milestoneTitle } from "../kit/words.ts";
import type { DisplayEntry } from "./api.ts";

/** How long a departed display counts down before the viewer goes back (UX-187, UX-188). */
export const COUNTDOWN_MS = 5000;
const MS_PER_SECOND = 1000;

/**
 * The strip after a poll: the overview, the body's milestones in the server's order, and each departed display kept.
 *
 * A display becomes departed when its milestone is no longer in the body while the viewer is on it (UX-187); a display
 * the viewer was not on simply goes (UX-124). A departed display stays as long as `kept` holds its key, at its place in
 * `prev`, with the last milestone it showed. A milestone that comes back is live again (UX-189).
 */
export function nextEntries(
  prev: readonly DisplayEntry[],
  body: StateBody,
  viewing: DisplayKey,
  kept: ReadonlySet<DisplayKey>,
): DisplayEntry[] {
  const entries: DisplayEntry[] = [
    { key: OVERVIEW, milestone: null, departed: false },
    ...body.milestones.map((milestone) => ({
      key: milestoneKey(milestone.project, milestone.milestone),
      milestone,
      departed: false,
    })),
  ];
  const live = new Set(entries.map((entry) => entry.key));
  prev.forEach((entry, index) => {
    if (entry.milestone === null || live.has(entry.key)) {
      return;
    }
    const leftNow = !entry.departed && entry.key === viewing;
    if (kept.has(entry.key) || leftNow) {
      const held = { key: entry.key, milestone: entry.milestone, departed: true };
      entries.splice(Math.min(index, entries.length), 0, held);
    }
  });
  return entries;
}

/** The whole seconds the notice shows with `leftMs` of the countdown to run: 5 at its start, never below 1. */
export function secondsLeft(leftMs: number): number {
  return Math.max(1, Math.ceil(leftMs / MS_PER_SECOND));
}

/** How long until the number on the notice changes, or the countdown ends. */
export function nextTickMs(leftMs: number): number {
  if (leftMs <= 0) {
    return 0;
  }
  const into = leftMs % MS_PER_SECOND;
  return into === 0 ? MS_PER_SECOND : into;
}

/** The milestone's title, project then milestone, in the kit's words (api.md 6.2). */
export function titleOf(entry: DisplayEntry): string {
  return entry.milestone === null ? "" : milestoneTitle(entry.milestone);
}
