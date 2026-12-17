// The health box's state and the warning line's words (UX-203 to UX-207, UX-012, UX-013, UX-154, UX-205, UX-234,
// UX-236, UX-247, UX-257). Pure, so Node tests it as it is: every time is an argument.
import type { StateBody } from "../../shared/contract.ts";
import { fmtDuration } from "../kit/words.ts";
import type { Health } from "./api.ts";

/** LIVE holds this long after the last good poll, however many fail since (UX-234). */
export const LIVE_WINDOW_MS = 75_000;
const MS_PER_SECOND = 1000;
const SECONDS_PER_MINUTE = 60;

export const SIGNIN_WORDS = "Signed out of the board. Tap here to sign in again.";
const OLD = " Everything below is old.";

/** What the frame knows when it looks at the box. */
export interface HealthInput {
  /** The page clock now, in epoch ms. */
  readonly nowMs: number;
  /** When the page's script started, in epoch ms. */
  readonly startedMs: number;
  /** When the last good poll was read, in epoch ms, or null before the first. */
  readonly goodMs: number | null;
  /** The last good body, or null before the first. */
  readonly body: StateBody | null;
  /** The body's `now` aged to this moment, in epoch seconds: the page's clock (PageApi.now). */
  readonly boardNow: number;
  /** Access refused a poll after the page's one reload, and no good poll came since (UX-154). */
  readonly signIn: boolean;
}

/** The box, the warning line's words ("" for none), and whether the displays are grayed. */
export interface HealthView {
  readonly health: Health;
  readonly warn: string;
  readonly gray: boolean;
}

/** api.md 6.7's feed, aged to the page's clock, as the section allows the page to do. */
export function agedFeed(body: StateBody, boardNow: number): StateBody["feed"] {
  if (body.milestones.length === 0) {
    return "no_data";
  }
  if (body.milestones.every((milestone) => milestone.color === "done")) {
    return "idle";
  }
  const last = body.last_report_at;
  if (last !== null && boardNow - last > body.thresholds.stale_minutes * SECONDS_PER_MINUTE) {
    return "stale";
  }
  return "live";
}

export function healthView(input: HealthInput): HealthView {
  if (input.signIn) {
    return { health: "signin", warn: SIGNIN_WORDS, gray: true };
  }
  const since = input.goodMs ?? input.startedMs;
  const away = input.nowMs - since;
  if (away > LIVE_WINDOW_MS) {
    const words = `Can't reach the board for ${fmtDuration(away / MS_PER_SECOND)}.`;
    // With no board below, there is nothing to call old (UX-247).
    return { health: "offline", warn: input.body === null ? words : words + OLD, gray: true };
  }
  if (input.body === null) {
    return { health: "waiting", warn: "", gray: false };
  }
  if (agedFeed(input.body, input.boardNow) === "stale") {
    const last = input.body.last_report_at ?? input.boardNow;
    const words = `No agent has reported for ${fmtDuration(input.boardNow - last)}.${OLD}`;
    return { health: "stale", warn: words, gray: true };
  }
  return { health: "live", warn: "", gray: false };
}

/** The word the box shows for a state. The waiting box shows the ellipsis, U+2026. */
export function healthWord(health: Health): string {
  switch (health) {
    case "waiting":
      return "…";
    case "live":
      return "LIVE";
    case "stale":
      return "STALE";
    case "offline":
      return "OFFLINE";
    case "signin":
      return "SIGN IN";
    default:
      return health satisfies never;
  }
}
