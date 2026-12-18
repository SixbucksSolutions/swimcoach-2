// What a project's display shows, worked out from one milestone (docs/design.md, section 2.12). Pure, so Node tests
// it as it is. RFC 2119 keywords; the capitals are load-bearing.
//
// Every verdict comes from the server (api.md 6): this module only puts the server's `reason`, `color` and numbers into
// words and places, and MUST NOT work a verdict out again. The one rule it applies itself is api.md 6.6's for the hero
// of a red display, which shows the call the milestone would have without its ask, where the server gives only
// `needs_terry` (UX-249).
import type { Color, LaneKey, Milestone, Reason, Thresholds, TrendBin } from "../../shared/contract.ts";
import { binWords, fmtCap, fmtDuration, fmtHours, fmtMinutes, fmtTime } from "../kit/words.ts";

const PERCENT = 100;
const SECONDS_PER_MINUTE = 60;
const SECONDS_PER_HOUR = 3600;
/** U+2212, the minus sign of a falling RTR trend (UX-258). */
const MINUS = String.fromCharCode(0x2212);
/** U+2013, the RTR at end of block when there is none (UX-258). */
const EN_DASH = String.fromCharCode(0x2013);

/** The display's own color, as the class that sets `--c` (brand.md section 5). */
export type Tone = "ok" | "risk" | "bad" | "dim" | "done";

const TONES: { readonly [C in Color]: Tone } = {
  green: "ok",
  yellow: "risk",
  red: "bad",
  gray: "dim",
  done: "done",
};

export function toneOf(color: Color): Tone {
  return TONES[color];
}

/** Seconds since the milestone's newest report, by the page's clock. */
function silentFor(m: Milestone, now: number): string {
  return fmtDuration(now - m.updated_at);
}

/** A reason the hero puts into words: every reason but `needs_terry`, which the hero never names (api.md 6.6). */
export type CallReason = Exclude<Reason, "needs_terry">;

/**
 * The reason a red display's hero gives: the first row after `needs_terry` in api.md 6.6's table that the milestone
 * matches. The server gives only `needs_terry` for a red milestone, and the table says the hero shows this call
 * (UX-249), so this is the one place the page reads the table's rows. Every other display gives the server's reason.
 *
 * This walks the rows that `verdict` in `server/metrics/state.ts` walks, a second copy of one rule (2.0's code review,
 * fable 10). The copy is forced by the wire format and stays: the state body carries one reason per milestone, and for
 * a red one that is `needs_terry`, so the page has no other way to the call. A change to the table's order MUST be
 * made in both.
 */
function redCall(m: Milestone): CallReason {
  const ratio = m.mode === "ratio";
  if (m.stale) {
    return "silent";
  }
  if (ratio && m.metrics.call === "running_late") {
    return "running_late";
  }
  if (!ratio && m.active_hours > m.cap_hours) {
    return "over_budget";
  }
  if (ratio && m.stalled) {
    return "stalled";
  }
  if (ratio && m.metrics.call === "toss_up") {
    return "toss_up";
  }
  if (ratio && m.metrics.too_early) {
    return "too_early";
  }
  if (ratio) {
    return "on_time";
  }
  return "under_budget";
}

/** The reason the hero gives: the server's own, but for `needs_terry`. */
export function callReason(m: Milestone): CallReason {
  if (m.reason === "needs_terry") {
    return redCall(m);
  }
  return m.reason;
}

/** The words for each reason (api.md 6.6; UX-273 for the budgets). */
export function reasonWords(reason: CallReason, m: Milestone, now: number): string {
  switch (reason) {
    case "done":
      return "Done";
    case "silent":
      return `Agent silent for ${silentFor(m, now)}`;
    case "running_late":
      return "Running late";
    case "over_budget":
      return "Over budget";
    case "stalled":
      return `No move in ${fmtDuration(m.active_minutes_since_move * SECONDS_PER_MINUTE)} of work`;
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

/** The call in the hero: the words of the server's reason, or of a red display's call (UX-249). */
export function heroCall(m: Milestone, now: number): string {
  return reasonWords(callReason(m), m, now);
}

/** The large RTR as its text, split before its last digit, which holds the clock hand. */
export interface BigRtr {
  readonly head: string;
  readonly last: string;
}

export interface Hero {
  /** Null when the hero has no large RTR: a small block, or no RTR to show (UX-140, UX-231, UX-276). */
  readonly big: BigRtr | null;
  /** The clock hand, or null when none is drawn: no trend, or a call of silent or done (UX-276, UX-092). */
  readonly bin: TrendBin | null;
  /** The words over the call: "RTR · sharp up", "RTR", or null when there is no large RTR (UX-259). */
  readonly label: string | null;
  readonly call: string;
}

export function heroOf(m: Milestone, now: number): Hero {
  const reason = callReason(m);
  const call = reasonWords(reason, m, now);
  const rtr = m.metrics.rtr;
  if (m.mode !== "ratio" || rtr === null) {
    return { big: null, bin: null, label: null, call };
  }
  const text = rtr.toFixed(2);
  const big = { head: text.slice(0, -1), last: text.slice(-1) };
  const bin = m.metrics.trend_bin;
  // The hand follows the server's own reason, not the hero's call: a red, silent milestone's call is silent, and its
  // hero still draws the hand, as 1.0's does (docs/proofs/look.md, "Found on the way").
  if (bin === null || m.reason === "silent" || m.reason === "done") {
    return { big, bin: null, label: "RTR", call };
  }
  return { big, bin, label: `RTR · ${binWords(bin).toLowerCase()}`, call };
}

/** The flags under the hero, the ask first (UX-081, UX-082, UX-283). */
export interface Flags {
  readonly ask: string | null;
  readonly silent: string | null;
}

export function flagsOf(m: Milestone, now: number): Flags {
  let ask: string | null = null;
  if (m.color === "red" && m.needs_me !== null) {
    ask = m.needs_me;
  }
  let silent: string | null = null;
  if (m.stale) {
    silent = `No report for ${silentFor(m, now)}. Its agent may have stopped.`;
  }
  return { ask, silent };
}

/** One Projection tile: its label, its value and its caption. */
export interface Tile {
  readonly label: string;
  readonly value: string;
  readonly caption: string;
}

/** A chance as the page reads it: a whole percent, held from 1% to 99% (UX-240). */
export function chanceWords(chance: number): string {
  const percent = Math.min(99, Math.max(1, Math.round(chance * PERCENT)));
  return `${String(percent)}%`;
}

/** A signed change of RTR: "+0.56", or "−0.50" with the minus sign (UX-258). */
export function signedWords(delta: number): string {
  const text = Math.abs(delta).toFixed(2);
  if (delta < 0 && text !== "0.00") {
    return `${MINUS}${text}`;
  }
  return `+${text}`;
}

/** The Projection tiles: four, or one when there is nothing to project. None on a small block (UX-140). */
export function tilesOf(m: Milestone, thresholds: Thresholds): readonly Tile[] {
  if (m.color === "done") {
    return [{ label: "The call", value: "Done", caption: "Every ticket in this block is finished." }];
  }
  const trend = m.metrics.trend;
  const chance = m.metrics.chance_on_time;
  if (trend === null || chance === null || m.metrics.too_early) {
    const used = Math.round(thresholds.min_block_used * PERCENT);
    return [
      {
        label: "The call",
        value: "Too early to call",
        caption: `Needs ${fmtMinutes(thresholds.min_history_minutes)} of work and ${String(used)}% of the time block used.`,
      },
    ];
  }
  const lookBack = fmtMinutes(trend.minutes);
  let lands: Tile = { label: "Lands", value: "No progress", caption: "at the recent pace" };
  const landing = m.metrics.projection_hours;
  if (landing !== null) {
    const margin = m.cap_hours - landing;
    let side = "early";
    if (margin < 0) {
      side = "late";
    }
    lands = {
      label: "Lands",
      value: `${fmtDuration(margin * SECONDS_PER_HOUR)} ${side}`,
      caption: "projected landing",
    };
  }
  let proj = EN_DASH;
  if (trend.proj !== null) {
    proj = trend.proj.toFixed(2);
  }
  return [
    {
      label: "Chance on time",
      value: chanceWords(chance),
      caption: `${String(trend.recent_done)} landed in last ${lookBack} of work, ${String(trend.to_go)} to go`,
    },
    lands,
    { label: "RTR at end of block", value: proj, caption: "if the recent pace holds" },
    { label: "RTR trend", value: signedWords(trend.delta), caption: `over the last ${lookBack} of work` },
  ];
}

/** One bar of Work against time. */
export interface Bar {
  readonly label: "Work" | "Time";
  /** The figures, written bold: "4 of 7". */
  readonly figures: string;
  /** The unit after them: "tickets" or "hrs". */
  readonly unit: string;
  /** The share as a whole percent, which MAY pass 100 (UX-259). */
  readonly percent: number;
  /** How full the bar is drawn, 0 to 100: the percent, stopping at full. */
  readonly fill: number;
}

function share(part: number, whole: number): number {
  if (whole <= 0) {
    return 0;
  }
  return Math.round((part / whole) * PERCENT);
}

/** How full a bar is drawn: its share as the page writes it, a whole percent, stopping at full. */
function fillOf(part: number, whole: number): number {
  return Math.min(PERCENT, Math.max(0, share(part, whole)));
}

/** Work, over all five lanes, when there are tickets to count; then Time (UX-229, UX-259). */
export function barsOf(m: Milestone): readonly Bar[] {
  const bars: Bar[] = [];
  if (m.total > 0) {
    bars.push({
      label: "Work",
      figures: `${String(m.finished)} of ${String(m.total)}`,
      unit: "tickets",
      percent: share(m.finished, m.total),
      fill: fillOf(m.finished, m.total),
    });
  }
  bars.push({
    label: "Time",
    figures: `${fmtHours(m.active_hours)} of ${fmtCap(m.cap_hours)}`,
    unit: "hrs",
    percent: share(m.active_hours, m.cap_hours),
    fill: fillOf(m.active_hours, m.cap_hours),
  });
  return bars;
}

/** The swatch colors of the lanes (brand.md section 8, "Lane colors"). */
export type LaneTone = "stack2" | "dim" | "bad" | "ok" | "risk" | "text";

/** One Swimlanes row. */
export interface Lane {
  readonly key: LaneKey;
  readonly name: string;
  readonly count: number;
  /** "57%", of all five lanes. */
  readonly share: string;
  /** Its own bar's fill, 0 to 100: the share's whole percent. */
  readonly fill: number;
  readonly tone: LaneTone;
}

/** The lanes that may show, in board order. Completed never does (UX-168); Backlog and Blocked are not reported. */
const SHOWN: readonly (readonly [LaneKey, string])[] = [
  ["ready_for_work", "Ready For Work"],
  ["in_progress", "In progress"],
  ["needs_terry", "Needs Terry"],
  ["ready_for_review", "Ready for review"],
];

/** Ready for review takes the display's color on green and yellow, and the lightest neutral on the rest (UX-099 to UX-101). */
function doneTone(color: Color): LaneTone {
  if (color === "green") {
    return "ok";
  }
  if (color === "yellow") {
    return "risk";
  }
  return "text";
}

const TONE_OF_LANE: { readonly [K in LaneKey]?: LaneTone } = {
  ready_for_work: "stack2",
  in_progress: "dim",
  needs_terry: "bad",
};

/** The Swimlanes rows: an empty Needs Terry lane is not shown (UX-097, UX-098). */
export function lanesOf(m: Milestone): readonly Lane[] {
  return SHOWN.flatMap(([key, name]) => {
    const count = m.lanes[key];
    if (key === "needs_terry" && count === 0) {
      return [];
    }
    return [
      {
        key,
        name,
        count,
        share: `${String(share(count, m.total))}%`,
        fill: fillOf(count, m.total),
        tone: TONE_OF_LANE[key] ?? doneTone(m.color),
      },
    ];
  });
}

/** The RTR chart's scale reaches past its values by this share of their range at each end (UX-241). */
const PAD = 0.06;
const SCALE_LOW = 0.5;
const SCALE_HIGH = 1.5;
/** An RTR over this is drawn at it (UX-242). */
const CAP = 3;
/** The end label is left out within this many percent of the plot's height from "1.00" (UX-242). */
const LABEL_ROOM = 9;
const DECIMALS = 100;

/** A number in percent, kept to two decimals for the polyline's points. The line at 1.00 and the labels keep theirs. */
function pct(value: number): number {
  return Math.round(value * DECIMALS) / DECIMALS;
}

export interface Chart {
  /** The polyline's points, "x,y x,y", in percent of the plot from its left and its top. */
  readonly points: string;
  /** The height of the line at 1.00, in percent from the top. */
  readonly one: number;
  /** The last RTR's label and its height, or null where it would run into "1.00". */
  readonly end: { readonly text: string; readonly at: number } | null;
  readonly start: string;
  readonly finish: string;
}

/** The RTR today chart, or null with fewer than two samples (UX-241 to UX-243, UX-271). */
export function chartOf(m: Milestone): Chart | null {
  const spark = m.spark;
  const first = spark[0];
  const last = spark.at(-1);
  if (spark.length < 2 || first === undefined || last === undefined) {
    return null;
  }
  const values = spark.map(([, rtr]) => Math.min(rtr, CAP));
  const low = Math.min(SCALE_LOW, ...values);
  const high = Math.max(SCALE_HIGH, ...values);
  const pad = (high - low) * PAD;
  const heightOf = (value: number): number => (1 - (value - low + pad) / (high - low + 2 * pad)) * PERCENT;
  const span = last[0] - first[0];
  const points = spark
    .map(([at, rtr]) => {
      let x = 0;
      if (span > 0) {
        x = ((at - first[0]) / span) * PERCENT;
      }
      return `${String(pct(x))},${String(pct(heightOf(Math.min(rtr, CAP))))}`;
    })
    .join(" ");
  const one = heightOf(1);
  const lastValue = Math.min(last[1], CAP);
  const endAt = heightOf(lastValue);
  let end: Chart["end"] = null;
  if (Math.abs(endAt - one) > LABEL_ROOM) {
    end = { text: lastValue.toFixed(2), at: endAt };
  }
  return { points, one, end, start: fmtTime(first[0]), finish: fmtTime(last[0]) };
}

/** The footer's one sentence (UX-091, UX-259). */
export function footOf(m: Milestone): string {
  return `Last ticket move ${fmtTime(m.last_move_at)} · reported ${fmtTime(m.updated_at)} by ${m.agent}`;
}
