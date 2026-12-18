// The overview at rest, as data: what fills the slots, how tall a slot is, and the words each Card says
// (docs/design.md, section 2.11; contract/page-hooks.md, "The overview"). Pure, so Node tests it as it is.
import type { Milestone, StateBody } from "../../shared/contract.ts";
import { milestoneKey } from "../../shared/contract.ts";
import type { Device, DisplayKey } from "../frame/api.ts";
import { fmtCap, fmtDuration, fmtHours } from "../kit/words.ts";
import type { OverviewModel, SlotGeometry, SlotItem } from "./api.ts";

// The numbers below that overview.css also writes are this file's: model.test.ts holds the style sheet's to them.

/** The room between two slots, and above the GO CODE REVIEW line (UX-141, UX-175). */
export const GAP = 10;
/** The content minimums of a full and a half slot (UX-142, UX-170). */
export const FULL_FLOOR = 101.7;
export const HALF_FLOOR = 83.5;
/** The GO CODE REVIEW line's text, its line height and its padding above and below it (UX-175). */
export const DONE_LINE_FONT = 14;
export const DONE_LINE_HEIGHT = 1.3;
export const DONE_LINE_PAD = 5;
/**
 * The room the slots leave the GO CODE REVIEW line's bar: the gap above the line, and the line, in whole px. The bar
 * lays out 38.19 px, but 1.0's slots leave it 38: its half slots on a 402 x 874 phone are 112.5 px, measured on its
 * running page (docs/proofs/look.md).
 */
export const DONE_ROOM = Math.round(GAP + DONE_LINE_FONT * DONE_LINE_HEIGHT + 2 * DONE_LINE_PAD);
/** A Card's padding above and below its content, in px: the RTR is sized from its content box. */
export const CARD_PAD_Y = 12;
/** The RTR's size runs between these, the largest that keeps the clock hand 16 px from the Card's edge (UX-145). */
export const RTR_MIN = 18;
export const RTR_MAX = 52;
export const HAND_EDGE = 16;
/** From the RTR's center to the far edge of a vertical hand, in ems of the RTR (UX-146). */
export const HAND_REACH = 1.3;
/** WebKit lays a Card's height out in 64ths of a px. */
const LAYOUT_UNITS_PER_PX = 64;

/** Full slots, and the most half slots that share one screen: 3/6 on a phone or a laptop, 4/9 on the iPad (UX-219). */
export function slotCounts(device: Device): { readonly full: number; readonly half: number } {
  return device === "tablet" ? { full: 4, half: 9 } : { full: 3, half: 6 };
}

/** The Title line: the project, a space, the milestone (UX-031). */
export function titleOf(milestone: Milestone): string {
  return `${milestone.project} ${milestone.milestone}`;
}

function keyOf(milestone: Milestone): DisplayKey {
  return milestoneKey(milestone.project, milestone.milestone);
}

export function overviewModel(body: StateBody): OverviewModel {
  const reds = body.milestones.filter((milestone) => milestone.color === "red");
  const done = body.milestones.filter((milestone) => milestone.color === "done");
  const items: SlotItem[] = [];
  const firstRed = reds[0];
  if (firstRed !== undefined) {
    items.push({ kind: "keyboard", key: "*keyboard*", names: reds.map(titleOf), first: keyOf(firstRed) });
  }
  for (const milestone of body.milestones) {
    if (milestone.color !== "red" && milestone.color !== "done") {
      items.push({ kind: "card", key: keyOf(milestone), milestone });
    }
  }
  const firstDone = done[0];
  let empty: OverviewModel["empty"] = "none";
  if (body.milestones.length === 0) {
    empty = "no_reports";
  } else if (done.length === body.milestones.length) {
    empty = "nothing_running";
  }
  return { items, done: { count: done.length, first: firstDone === undefined ? null : keyOf(firstDone) }, empty };
}

/** `area` is the Card display area's height in px, less the GO CODE REVIEW line's room when there is one. */
export function slotGeometry(model: OverviewModel, area: number, device: Device): SlotGeometry {
  const counts = slotCounts(device);
  const half = model.items.length > counts.full;
  const rows = half ? counts.half : counts.full;
  const floor = half ? HALF_FLOOR : FULL_FLOOR;
  const slot = Math.max(floor, (area - (rows - 1) * GAP) / rows);
  return { half, slot, top: (index) => index * (slot + GAP) };
}

/**
 * The RTR's font size in px at rest in a slot of this height (UX-145): half the Card's laid-out height less the hand's
 * 16 px from its edge, over the hand's reach, between 18 and 52 px. overview.css's `.rt` rule works out the same from
 * the Card's own height, so that the RTR follows the Card as it glides; the page calls this to fit a Title line for
 * the room it will have at rest.
 */
export function rtrSize(slot: number): number {
  const height = Math.floor(slot * LAYOUT_UNITS_PER_PX) / LAYOUT_UNITS_PER_PX;
  return Math.min(RTR_MAX, Math.max(RTR_MIN, (height / 2 - HAND_EDGE) / HAND_REACH));
}

/** What a Card shows on its right: the RTR to two decimals, and the clock hand's bin, or nothing (UX-042, UX-131). */
export interface CardFigure {
  readonly rtr: string;
  readonly bin: Milestone["metrics"]["trend_bin"];
}

export function figureOf(milestone: Milestone): CardFigure | null {
  const { rtr, trend_bin: bin } = milestone.metrics;
  if (milestone.mode !== "ratio" || rtr === null) {
    return null;
  }
  // Gray draws no hand (UX-270, UX-276): an arrow is a signal.
  const hand = milestone.color === "yellow" || milestone.color === "green";
  return { rtr: rtr.toFixed(2), bin: hand ? bin : null };
}

const MIDDLE_DOT = String.fromCharCode(0xb7);
const SECONDS_PER_MINUTE = 60;

/** The Detail blurb, or null for none (UX-038 to UX-042, UX-131, UX-148, UX-225, UX-270). `now` is the page's clock. */
export function blurbOf(milestone: Milestone, now: number): string | null {
  if (milestone.reason === "silent") {
    return `Agent silent for ${fmtDuration(now - milestone.updated_at)}`;
  }
  if (milestone.mode === "count_and_time") {
    const hours = `${fmtHours(milestone.active_hours)} of ${fmtCap(milestone.cap_hours)} hrs`;
    return `${String(milestone.finished)} of ${String(milestone.total)} done ${MIDDLE_DOT} ${hours}`;
  }
  switch (milestone.reason) {
    case "running_late":
      return "Running late";
    case "toss_up":
      return "Toss-up";
    case "stalled":
      return `No move in ${fmtDuration(milestone.active_minutes_since_move * SECONDS_PER_MINUTE)} of work`;
    case "too_early":
      return "Too early to call";
    default:
      return null;
  }
}

/** GO TO KEYBOARD's blurb: the red milestones' Title lines, joined by a middle dot (UX-048). */
export function namesOf(names: readonly string[]): string {
  return names.join(` ${MIDDLE_DOT} `);
}

/** The GO CODE REVIEW line (UX-175). */
export function doneLine(count: number): string {
  return `GO CODE REVIEW ${MIDDLE_DOT} ${String(count)}`;
}

/** The words where there is nothing to show (UX-176, UX-207). */
export function emptyWords(empty: OverviewModel["empty"]): string | null {
  if (empty === "no_reports") {
    return "No reports yet today.";
  }
  if (empty === "nothing_running") {
    return "Nothing running.";
  }
  return null;
}
