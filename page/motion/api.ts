// page/motion/api.ts — face of `motion` (docs/design.md 2.15). The overview's arrivals, exits and glides, and the
// glide around the warning line.
import type { OverviewModel, SlotGeometry, SlotItem } from "../overview/api.ts";

/** One drawing of the overview at rest. */
export interface OverviewFrame {
  readonly model: OverviewModel;
  readonly geometry: SlotGeometry;
}

/** A copy of something that leaves, which the overview draws with the class "ghost" until play() is done with it. */
export interface Ghost {
  readonly key: string;
  readonly item: SlotItem | "donebar";
  readonly top: number;
  readonly height: number;
}

export interface OverviewDom {
  readonly pages: HTMLElement;
  readonly warn: HTMLElement;
  /** The overview's section.page: the display that scrolls its cards. */
  readonly section: HTMLElement | null;
  readonly cards: HTMLElement | null;
  readonly doneBar: HTMLElement | null;
  card(key: string): HTMLElement | null;
  /** The Title line of the Card `key` at rest, whose size glides with its slot's. */
  title(key: string): HTMLElement | null;
  ghost(key: string): HTMLElement | null;
  /**
   * Draws the overview again from the last good body, as PageApi.redraw() does: how play() takes out a ghost once its
   * exit has ended, or at once when nothing may move.
   */
  redraw(): void;
}

/** Why nothing may move now (UX-190, UX-235, UX-251). Read at the time of the call. */
export interface MotionGate {
  readonly firstRender: boolean;
  readonly reduced: boolean;
  readonly hidden: boolean;
  readonly onOverview: boolean;
}

export interface OverviewMotion {
  /** As the overview draws `next`: the copies of what leaves, each drawn in the items' keyed array at its old place. */
  leaving(prev: OverviewFrame | null, next: OverviewFrame): readonly Ghost[];
  /** In the overview's onDraw `before`: reads where everything is, before the render() that draws the next frame. */
  measure(dom: OverviewDom): void;
  /** In the overview's onDraw `after`, in the same task: starts every move from the places measured, or none. */
  play(prev: OverviewFrame | null, next: OverviewFrame, dom: OverviewDom, gate: MotionGate): void;
  /** In the overview's onWarn, in the task that wrote the warning line's text: starts the glide around it, or none. */
  warn(before: number, after: number, dom: OverviewDom, gate: MotionGate): void;
}

/** The overview's motion. */
export { createOverviewMotion } from "./motion.ts";
