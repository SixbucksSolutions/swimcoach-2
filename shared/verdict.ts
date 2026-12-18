// shared/verdict.ts — face of `rules` (docs/design.md 2.2). api.md 6.6's table of `color` and `reason`, written once.
// RFC 2119 keywords; the capitals are load-bearing.
//
// The server gives every milestone its verdict with it (`server/metrics/state.ts`), and a project's display reads it
// again for the call in a red display's hero, which the state body does not carry (`page/project/model.ts`, UX-249).
// Both MUST call `verdict` here, and neither MAY walk the table's rows itself. Pure, and needs no globals.
import type { Color, Metrics, Mode, Reason } from "./contract.ts";

/** What api.md 6.6's table reads: each a field of a milestone in the state body. */
export interface VerdictInputs {
  readonly done: boolean;
  readonly needs_me: string | null;
  readonly stale: boolean;
  readonly stalled: boolean;
  readonly mode: Mode;
  readonly active_hours: number;
  readonly cap_hours: number;
  readonly metrics: Pick<Metrics, "call" | "too_early">;
}

/** A milestone's `color` and `reason`, the one row of api.md 6.6 it matches first. */
export interface Verdict<R extends Reason = Reason> {
  readonly color: Color;
  readonly reason: R;
}

/** A reason of the rows after the ask: the call of a milestone that is neither done nor waiting on Terry. */
export type AfterAsk = Exclude<Reason, "done" | "needs_terry">;

/** What the table reads of a milestone that is not done and has no ask, whose verdict is then its call. */
export type CallInputs = VerdictInputs & { readonly done: false; readonly needs_me: null };

/** api.md 6.6: color and reason, first match wins. Without done and without an ask, the reason is the call. */
export function verdict(inputs: CallInputs): Verdict<AfterAsk>;
export function verdict(inputs: VerdictInputs): Verdict;
export function verdict(inputs: VerdictInputs): Verdict {
  const ratio = inputs.mode === "ratio";
  if (inputs.done) {
    return { color: "done", reason: "done" };
  }
  if (inputs.needs_me !== null) {
    return { color: "red", reason: "needs_terry" };
  }
  if (inputs.stale) {
    return { color: "gray", reason: "silent" };
  }
  if (!ratio) {
    return inputs.active_hours > inputs.cap_hours
      ? { color: "yellow", reason: "over_budget" }
      : { color: "green", reason: "under_budget" };
  }
  if (inputs.metrics.call === "running_late") {
    return { color: "yellow", reason: "running_late" };
  }
  if (inputs.stalled) {
    return { color: "yellow", reason: "stalled" };
  }
  if (inputs.metrics.call === "toss_up") {
    return { color: "yellow", reason: "toss_up" };
  }
  if (inputs.metrics.too_early) {
    return { color: "gray", reason: "too_early" };
  }
  return { color: "green", reason: "on_time" };
}
