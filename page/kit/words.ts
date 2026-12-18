// page/kit/words.ts — face of `frame`'s kit (docs/design.md 2.10). The words more than one part writes. Pure, so Node
// tests it as it is.
import type { Milestone, Reason, TrendBin } from "../../shared/contract.ts";

const SECONDS_PER_MINUTE = 60;
const MINUTES_PER_HOUR = 60;
const HOURS_ON_A_CLOCK = 12;
const MS_PER_SECOND = 1000;
const HUNDREDTHS = 100;

const BIN_WORDS: { readonly [B in TrendBin]: string } = {
  sharp_up: "Sharp up",
  up: "Up",
  flat: "Flat",
  down: "Down",
  sharp_down: "Sharp down",
};

/** A whole number of two digits or more: 5 is "05". */
function twoDigits(value: number): string {
  return String(value).padStart(2, "0");
}

/** Hours to two decimals, as a number, so that 2.50 is 2.5 and 4.00 is 4. */
function hundredths(hours: number): number {
  return Math.round(hours * HUNDREDTHS) / HUNDREDTHS;
}

/** Every time on the page: "3:07pm", "12:00am" (UX-194). */
export function fmtTime(epochSeconds: number): string {
  const date = new Date(epochSeconds * MS_PER_SECOND);
  const hours = date.getHours();
  const half = hours < HOURS_ON_A_CLOCK ? "am" : "pm";
  const hour = hours % HOURS_ON_A_CLOCK === 0 ? HOURS_ON_A_CLOCK : hours % HOURS_ON_A_CLOCK;
  return `${String(hour)}:${twoDigits(date.getMinutes())}${half}`;
}
/** "7m", "1h 05m": rounded once to the nearest minute, never below "1m" (UX-261). */
export function fmtDuration(seconds: number): string {
  const minutes = Math.max(1, Math.round(Math.abs(seconds) / SECONDS_PER_MINUTE));
  const hours = Math.floor(minutes / MINUTES_PER_HOUR);
  if (hours === 0) {
    return `${String(minutes)}m`;
  }
  return `${String(hours)}h ${twoDigits(minutes % MINUTES_PER_HOUR)}m`;
}
/** Plain minutes, "75m", for the look-back and the too-early gate (UX-261's exception). */
export function fmtMinutes(minutes: number): string {
  return `${String(Math.round(minutes))}m`;
}
/** Used hours: up to two decimals, trailing zeros dropped (UX-259). */
export function fmtHours(hours: number): string {
  return String(hundredths(hours));
}
/** A cap: as fmtHours, but whole hours keep ".0", and never "0.00" (UX-282). */
export function fmtCap(hours: number): string {
  const rounded = hundredths(hours);
  if (rounded === 0) {
    return "0.01";
  }
  if (Number.isInteger(rounded)) {
    return rounded.toFixed(1);
  }
  return String(rounded);
}
/** "Sharp up", "Up", "Flat", "Down", "Sharp down" (UX-260). */
export function binWords(bin: TrendBin): string {
  return BIN_WORDS[bin];
}
/** A milestone's title: the project, a space, the milestone (UX-031, api.md 6.2). */
export function titleOf(milestone: Pick<Milestone, "project" | "milestone">): string {
  return `${milestone.project} ${milestone.milestone}`;
}
/**
 * The words for a reason but needs_terry, which a Card and a project's hero both write (api.md 6.6; UX-273 for the
 * budgets). `asOf` is the time a silent agent's age counts to; the caller chooses it.
 */
export function reasonWords(reason: Exclude<Reason, "needs_terry">, milestone: Milestone, asOf: number): string {
  switch (reason) {
    case "done":
      return "Done";
    case "silent":
      return `Agent silent for ${fmtDuration(asOf - milestone.updated_at)}`;
    case "running_late":
      return "Running late";
    case "over_budget":
      return "Over budget";
    case "stalled":
      return `No move in ${fmtDuration(milestone.active_minutes_since_move * SECONDS_PER_MINUTE)} of work`;
    case "toss_up":
      return "Toss-up";
    case "too_early":
      return "Too early to call";
    case "on_time":
      return "On time";
    case "under_budget":
      return "Under budget";
    default:
      return reason satisfies never;
  }
}
