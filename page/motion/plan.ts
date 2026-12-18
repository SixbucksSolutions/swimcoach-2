// The overview's moves as data: what changed between two drawings, which thing moves where, in which phase, and with
// which keyframes (docs/design.md, section 2.15; contract/page-hooks.md, "Mechanisms"; UX-177 to UX-181, UX-235,
// UX-250). Pure, so Node tests it as it is: motion.ts reads the places and starts the moves.
import type { SlotGeometry } from "../overview/api.ts";
import type { OverviewFrame } from "./api.ts";

/** Each phase of a poll's motion, and every glide around the warning line, in ms (UX-181, UX-235). */
export const PHASE_MS = 300;
/** A place or a size that differs by no more than this, in px, has not moved. */
export const STILL_PX = 0.5;
/** A Title line's size that differs by no more than this, in px, has not changed. */
export const SAME_FONT_PX = 0.05;
/**
 * How far past its own size a Card or the GO CODE REVIEW line moves to leave or to arrive, in px: a Card by its width
 * and this, sideways, and the line by its height and this, down. 1.0's own moves, measured on the running 1.0 at three
 * screen sizes, the same at each.
 */
export const BEYOND_PX = 38;
/** The same for GO TO KEYBOARD, which leaves upward and drops in from above by its height and this (UX-179). */
export const KEYBOARD_BEYOND_PX = 37;

export type Keyframe = Readonly<Record<string, string | number>>;

export interface Timing {
  readonly duration: number;
  readonly easing: "ease-in" | "ease-out" | "ease-in-out";
  readonly delay: number;
  readonly fill?: "backwards";
}

/** Where a thing is painted, in px from the top and left of .cards (the GO CODE REVIEW line: of its parent). */
export interface Painted {
  readonly top: number;
  readonly left: number;
  readonly height: number;
  /** The Title line's computed font size, or 0 where there is none. */
  readonly font: number;
}

/** One animate() call: on the Card (or its copy, or the line's bar), or on the `b` of its Title line. */
export interface Move {
  readonly key: string;
  readonly on: "card" | "title" | "ghost" | "bar" | "barGhost";
  readonly role: "exit" | "glide" | "arrival";
  readonly keyframes: readonly Keyframe[];
  readonly timing: Timing;
}

/**
 * A length in px as CSS writes it, never "-0px": to a millionth, which keeps a length WebKit lays out (a multiple of
 * 1/64 px) whole, as 1.0 writes it, and drops what floating point adds.
 */
export function px(value: number): string {
  const rounded = Math.round(value * 1_000_000) / 1_000_000;
  return `${String(rounded === 0 ? 0 : rounded)}px`;
}

function keysOf(frame: OverviewFrame): string[] {
  return frame.model.items.map((item) => item.key);
}

/** Whether a Card, GO TO KEYBOARD or the GO CODE REVIEW line came or went: what a poll's motion is made of. */
export function itemsChanged(prev: OverviewFrame, next: OverviewFrame): boolean {
  const a = keysOf(prev);
  const b = keysOf(next);
  if (a.length !== b.length || a.some((key, i) => key !== b[i])) {
    return true;
  }
  return prev.model.done.count > 0 !== next.model.done.count > 0;
}

/** Whether the slots changed size or kind, as the warning line came or went or the screen turned. */
export function geometryChanged(a: SlotGeometry, b: SlotGeometry): boolean {
  return a.half !== b.half || Math.abs(a.slot - b.slot) > STILL_PX / 10;
}

/** A thing that leaves: a Card, GO TO KEYBOARD or the GO CODE REVIEW line, where its copy is painted. */
export interface Exit {
  readonly key: string;
  readonly kind: "card" | "keyboard" | "donebar";
  /** Its top in px: from the top of .cards for GO TO KEYBOARD, from the viewport's top for the line. */
  readonly top: number;
  /** Its left in px from the viewport's left. */
  readonly left: number;
  readonly width: number;
  readonly height: number;
}

/** Everything a poll's motion is worked out from. */
export interface DrawInput {
  readonly prev: OverviewFrame;
  readonly next: OverviewFrame;
  /** Where each Card that was on screen is painted now, by key. */
  readonly painted: ReadonlyMap<string, Painted>;
  /** Each next Card's Title line size at rest, by key. */
  readonly restFont: ReadonlyMap<string, number>;
  /** The copies that start to leave now. */
  readonly exits: readonly Exit[];
  /** Each arriving Card's width at rest, in px, by key. */
  readonly arrivalWidth: ReadonlyMap<string, number>;
  /** The height of the GO CODE REVIEW line's bar at rest, in px, when it arrives now. */
  readonly barArrives: number | null;
}

/** The three phases of UX-181: each starts when the one before ends, and a phase with nothing to do is skipped. */
export function phases(exits: number, glides: number): { readonly glide: number; readonly arrival: number } {
  const glide = exits > 0 ? PHASE_MS : 0;
  return { glide, arrival: glide + (glides > 0 ? PHASE_MS : 0) };
}

function exitMove(exit: Exit): Move {
  let to: string;
  if (exit.kind === "donebar") {
    // UX-180: back under the dots.
    to = `translateY(${px(exit.height + BEYOND_PX)})`;
  } else if (exit.kind === "keyboard") {
    // UX-179: up out of the card area.
    to = `translateY(${px(-(exit.height + KEYBOARD_BEYOND_PX))})`;
  } else {
    // UX-250: off to the right.
    to = `translateX(${px(exit.width + BEYOND_PX)})`;
  }
  return {
    key: exit.key,
    on: exit.kind === "donebar" ? "barGhost" : "ghost",
    role: "exit",
    keyframes: [{ transform: "none" }, { transform: to }],
    timing: { duration: PHASE_MS, easing: "ease-in", delay: 0 },
  };
}

/**
 * The glide of a Card that stays, from where it is painted to its slot, or null when it is already there. Its height
 * ends on var(--slot), and its margin keeps the room it takes in the column at var(--slot) all the way, so that no
 * Card's glide moves another.
 */
export function glideOf(
  key: string,
  from: Painted,
  slotTop: number,
  slot: number,
  restFont: number,
  delay: number,
): Move[] {
  const dy = from.top - slotTop;
  const dh = from.height - slot;
  const moves: Move[] = [];
  const resizes = Math.abs(dh) > STILL_PX;
  if (Math.abs(dy) > STILL_PX || resizes) {
    const first: Record<string, string> = { transform: `translateY(${px(dy)})` };
    const last: Record<string, string> = { transform: "none" };
    if (resizes) {
      first.height = px(from.height);
      first.marginBottom = `calc(var(--slot) - ${px(from.height)})`;
      last.height = "var(--slot)";
      last.marginBottom = "0px";
    }
    moves.push({
      key,
      on: "card",
      role: "glide",
      keyframes: [first, last],
      timing: { duration: PHASE_MS, easing: "ease-in-out", delay, fill: "backwards" },
    });
  }
  if (from.font > 0 && restFont > 0 && Math.abs(from.font - restFont) > SAME_FONT_PX) {
    moves.push({
      key,
      on: "title",
      role: "glide",
      keyframes: [{ fontSize: px(from.font) }, { fontSize: px(restFont) }],
      timing: { duration: PHASE_MS, easing: "ease-in-out", delay, fill: "backwards" },
    });
  }
  return moves;
}

/** A poll's motion (UX-177 to UX-181, UX-250): every exit, then one glide, then every arrival. */
export function planDraw(input: DrawInput): Move[] {
  const { prev, next, painted, restFont, exits } = input;
  const before = new Set(prev.model.items.map((item) => item.key));
  const exitMoves = exits.map(exitMove);
  const glides: Move[] = [];
  const at = phases(exitMoves.length, 1);
  next.model.items.forEach((item, index) => {
    const from = painted.get(item.key);
    if (before.has(item.key) && from !== undefined) {
      glides.push(
        ...glideOf(item.key, from, next.geometry.top(index), next.geometry.slot, restFont.get(item.key) ?? 0, at.glide),
      );
    }
  });
  const delay = phases(exitMoves.length, glides.length).arrival;
  const arrivals: Move[] = [];
  const timing: Timing = { duration: PHASE_MS, easing: "ease-out", delay, fill: "backwards" };
  for (const item of next.model.items) {
    if (before.has(item.key)) {
      continue;
    }
    let from: string;
    if (item.kind === "keyboard") {
      // UX-179: from above the card area, under the Status line.
      from = `translateY(-100%) translateY(${px(-KEYBOARD_BEYOND_PX)})`;
    } else {
      // UX-177: from off to the left.
      from = `translateX(${px(-((input.arrivalWidth.get(item.key) ?? 0) + BEYOND_PX))})`;
    }
    arrivals.push({ key: item.key, on: "card", role: "arrival", keyframes: [{ transform: from }, { transform: "none" }], timing });
  }
  if (input.barArrives !== null) {
    // UX-180: up from under the dots.
    arrivals.push({
      key: "donebar",
      on: "bar",
      role: "arrival",
      keyframes: [{ transform: `translateY(${px(input.barArrives + BEYOND_PX)})` }, { transform: "none" }],
      timing,
    });
  }
  return [...exitMoves, ...glides, ...arrivals];
}

/** A Card as the warning line changes the slots under it: where it is painted, and whether its arrival still waits. */
export interface Resting {
  readonly key: string;
  readonly painted: Painted;
  /** Set while the Card's arrival has yet to start: the ms it still waits, and where it comes from, sideways. */
  readonly waits: { readonly remaining: number; readonly keyboard: boolean } | null;
  readonly restFont: number;
}

/**
 * The glide of the cards to slots of a new size, as the warning line comes, goes or changes height (UX-235): from
 * where each is painted, in one 0.3 s ease-in-out from now, with the card area's top edge. A draw's own arrival that
 * has not started yet keeps its time, and takes its new size as it arrives.
 *
 * Here the room each Card takes in the column is its painted height, gliding with the rest, so that the column, and
 * with it the GO CODE REVIEW line and the scroll, keep their places in the instant the slots change. A Card whose
 * arrival still waits takes the room of the new slot.
 */
export function planRefit(cards: readonly Resting[], geometry: SlotGeometry): Move[] {
  const moves: Move[] = [];
  const timing: Timing = { duration: PHASE_MS, easing: "ease-in-out", delay: 0, fill: "backwards" };
  // The room between two slots, as the overview lays them out.
  const gap = geometry.top(1) - geometry.top(0) - geometry.slot;
  let room = 0;
  cards.forEach((card, index) => {
    const slotTop = geometry.top(index);
    const { painted } = card;
    const dy = painted.top - room;
    const sideways = painted.left;
    if (card.waits !== null) {
      const move = card.waits.keyboard || Math.abs(sideways) <= STILL_PX ? "" : `translateX(${px(sideways)}) `;
      moves.push({
        key: card.key,
        on: "card",
        role: "arrival",
        keyframes: [
          {
            transform: `${move}translateY(${px(dy)})`,
            height: px(painted.height),
            marginBottom: `calc(var(--slot) - ${px(painted.height)})`,
          },
          { transform: "none", height: "var(--slot)", marginBottom: "0px" },
        ],
        timing: { duration: PHASE_MS, easing: "ease-out", delay: card.waits.remaining, fill: "backwards" },
      });
      room += geometry.slot + gap;
    } else {
      const moved =
        Math.abs(dy) > STILL_PX ||
        Math.abs(sideways) > STILL_PX ||
        Math.abs(painted.height - geometry.slot) > STILL_PX ||
        Math.abs(painted.top - slotTop) > STILL_PX;
      if (moved) {
        const across = Math.abs(sideways) > STILL_PX ? `translateX(${px(sideways)}) ` : "";
        moves.push({
          key: card.key,
          on: "card",
          role: "glide",
          keyframes: [
            { transform: `${across}translateY(${px(dy)})`, height: px(painted.height) },
            { transform: "none", height: "var(--slot)" },
          ],
          timing,
        });
      }
      room += (moved ? painted.height : geometry.slot) + gap;
    }
    if (painted.font > 0 && card.restFont > 0 && Math.abs(painted.font - card.restFont) > SAME_FONT_PX) {
      moves.push({
        key: card.key,
        on: "title",
        role: "glide",
        keyframes: [{ fontSize: px(painted.font) }, { fontSize: px(card.restFont) }],
        timing: card.waits === null ? timing : { ...timing, delay: card.waits.remaining, easing: "ease-out" },
      });
    }
  });
  return moves;
}

/** What the glide of the card area around the warning line animates, each from its first keyframe to rest. */
export interface AreaGlide {
  /** #pages: its top, by its margins. */
  readonly pages: Keyframe[];
  /** The overview's section.page, as the line comes: its padding-bottom. */
  readonly section: Keyframe[] | null;
  /** The overview's own box inside it, as the line goes: its padding-bottom. */
  readonly inner: Keyframe[] | null;
  /** The GO CODE REVIEW line's bar. */
  readonly bar: Keyframe[];
  /** #warn, while the card area's top is above the line's bottom: its clip. */
  readonly warn: Keyframe[] | null;
}

/**
 * The glide of the card area's top edge around the warning line (UX-235). `from` is how far, in px, the top of #pages
 * is painted below where the line now puts it, `pad` the overview section's padding-bottom at rest, and `warnGap` the
 * line's margin below it. #pages starts where it was painted and glides by its margin to where it lies.
 *
 * Throughout, the overview's section measures what it will measure at rest, so that a measure of the slots in the
 * middle of the glide, such as when the screen turns, finds the slots it will rest at. As the line comes, #pages
 * starts taller than it will be, with its bottom on the dots, and the section's padding-bottom takes the difference.
 * As the line goes, #pages keeps its height and its bottom passes under the dots, and the overview's own padding keeps
 * the room below the cards, so that the scroll keeps its place. That padding is the room rounded up to a whole px: the
 * section's clientHeight, and so the scroll's range, grows in whole px, by up to that much, and a padding short of it
 * would clamp the scroll by a px (UX-235, 9 half slots of 112.5 px scrolled to the end on the phone). The extra
 * fraction of a px is empty room below the last card, gone at rest. The GO CODE REVIEW line, which sticks to the bottom,
 * is held where it was. While the card area's top is above the line's bottom, the line is cut off there.
 */
export function planArea(from: number, pad: number, warnGap: number, lineShows: boolean): AreaGlide {
  const room = Math.abs(from);
  if (from > 0) {
    return {
      pages: [
        { marginTop: px(room), marginBottom: px(-room) },
        { marginTop: "0px", marginBottom: "0px" },
      ],
      section: null,
      inner: [{ paddingBottom: px(Math.ceil(room)) }, { paddingBottom: "0px" }],
      bar: [{ bottom: px(room) }, { bottom: "0px" }],
      warn: null,
    };
  }
  let warn: Keyframe[] | null = null;
  const cut = room - warnGap;
  if (lineShows && cut > 0) {
    warn = [
      { clipPath: `inset(0px 0px ${px(cut)} 0px)`, offset: 0 },
      { clipPath: "inset(0px 0px 0px 0px)", offset: cut / room },
      { clipPath: "inset(0px 0px 0px 0px)", offset: 1 },
    ];
  }
  return {
    pages: [{ marginTop: px(from) }, { marginTop: "0px" }],
    section: [{ paddingBottom: px(pad + room) }, { paddingBottom: px(pad) }],
    inner: null,
    bar: [{ transform: `translateY(${px(room)})` }, { transform: "none" }],
    warn,
  };
}
