// What a new ask is (UX-237, UX-238, UX-239, UX-280) and the tab's title (UX-245). Pure, so Node tests it as it is.
import type { StateBody } from "../../shared/contract.ts";
import { milestoneKey } from "../../shared/contract.ts";

/** The page's own title, with no asks. */
export const TITLE = "swimcoach";

/**
 * The asks a body holds: one for each milestone that asks for Terry now, which is red, so never done (UX-280). An
 * ask is its milestone, by milestoneKey(), and its words (UX-237).
 */
export function asksOf(body: StateBody): ReadonlySet<string> {
  const asks = new Set<string>();
  for (const m of body.milestones) {
    if (m.color === "red" && m.needs_me !== null) {
      asks.add(milestoneKey(m.project, m.milestone) + String.fromCharCode(0) + m.needs_me);
    }
  }
  return asks;
}

/** Whether `next` holds an ask that `last` did not. However many there are, they are one alert (UX-239). */
export function hasNewAsk(last: ReadonlySet<string>, next: ReadonlySet<string>): boolean {
  for (const ask of next) {
    if (!last.has(ask)) {
      return true;
    }
  }
  return false;
}

/**
 * The tab's title: "swimcoach", with "(n) " before it while n milestones ask for Terry now (UX-245). It counts the
 * asks of asksOf(), the one definition of what asks now: each milestone holds one ask at most.
 */
export function titleFor(body: StateBody | null): string {
  const asking = body === null ? 0 : asksOf(body).size;
  return asking > 0 ? `(${asking}) ${TITLE}` : TITLE;
}
