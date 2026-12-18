// The poll and the reveal it ends (UX-232, UX-247, UX-256, UX-154, UX-236): what a poll's answer makes the frame do,
// when a draw waits for a finger, when the page shows itself, and the page's clock. Pure, so Node tests it as it is:
// every time is an argument.
import type { StateBody } from "../../shared/contract.ts";
import type { AnswerKind } from "./answer.ts";

/** The poll's interval (UX-232). */
export const POLL_MS = 5000;
/** A poll still open after this is given up and aborted (UX-232). */
export const POLL_TIMEOUT_MS = 8000;
/** The page shows itself after this at most, whatever it still waits for (UX-247). */
export const REVEAL_CAP_MS = 3000;
/** The once-a-second look at the health box (UX-247, UX-257). */
export const TICK_MS = 1000;
/** A poll's draw held back by a finger on the displays tries again this often (UX-256). */
export const DRAW_RETRY_MS = 300;
const MS_PER_SECOND = 1000;

/** What a poll came to, once its answer is read. */
export type PollResult =
  /** A body the page can read: draw it. */
  | { readonly kind: "good"; readonly body: StateBody }
  /** Access refused the poll (UX-154). */
  | { readonly kind: "signin" }
  /** The API date was retired (UX-236). */
  | { readonly kind: "retired" }
  /** Anything else: no answer, a failed status, or a body the page cannot read (UX-244). */
  | { readonly kind: "failed" };

/** A poll's result from its answer's kind and, for a 200, the body readBody() read from it, or null. */
export function pollResult(kind: AnswerKind, read: StateBody | null): PollResult {
  switch (kind) {
    case "body":
      return read === null ? { kind: "failed" } : { kind: "good", body: read };
    case "signin":
    case "retired":
      return { kind };
    case "failed":
      return { kind: "failed" };
    default:
      return kind satisfies never;
  }
}

/**
 * What a refused poll comes to once the page has asked for its one reload (reloads.ts): the reload, or, when the
 * page has had it, the SIGN IN box for a sign-in (UX-154) and a failed poll for a retired date (UX-236).
 */
export function afterRefusal(kind: "signin" | "retired", reloaded: boolean): "reload" | "signin" | "failed" {
  if (reloaded) {
    return "reload";
  }
  return kind === "signin" ? "signin" : "failed";
}

/**
 * A good poll whose draw waits for a finger to lift (UX-256): whether the held draw is a first poll's. It is, if
 * either the one held before or this one is.
 */
export function heldFirst(held: boolean | null, first: boolean): boolean {
  return held === true || first;
}

/** What the reveal waits for (UX-247, UX-105): the DOM, the end of the first poll, and the font. */
export interface RevealWait {
  readonly domReady: boolean;
  readonly fontReady: boolean;
  readonly firstPollEnded: boolean;
}

/** Whether the page shows itself now, short of the 3 s cap. */
export function readyToReveal(wait: RevealWait): boolean {
  return wait.domReady && wait.fontReady && wait.firstPollEnded;
}

/**
 * The page's clock in epoch seconds (PageApi.now): the last good body's `now`, aged by the time since it was read;
 * the device's clock before the first.
 */
export function boardSeconds(body: StateBody | null, readAtMs: number, nowMs: number): number {
  if (body === null) {
    return nowMs / MS_PER_SECOND;
  }
  return body.now + (nowMs - readAtMs) / MS_PER_SECOND;
}
