// page/overview/api.ts — face. A stub by T02-S06; built by T03-S03.
import type { ComponentType } from "preact";
import type { Milestone, StateBody } from "../../shared/contract.ts";
import type { Device, DisplayKey, PageApi } from "../frame/api.ts";
import type { OverviewMotion } from "../motion/api.ts";

export type SlotItem =
  | {
      readonly kind: "keyboard";
      readonly key: "*keyboard*";
      readonly names: readonly string[];
      readonly first: DisplayKey;
    }
  | { readonly kind: "card"; readonly key: DisplayKey; readonly milestone: Milestone };

export interface OverviewModel {
  /** GO TO KEYBOARD first while any milestone is red, then the Cards in the server's order. */
  readonly items: readonly SlotItem[];
  /** The done milestones: how many, and the first in the server's order. */
  readonly done: { readonly count: number; readonly first: DisplayKey | null };
  /** "no_reports": nothing tracked. "nothing_running": every milestone done. */
  readonly empty: "none" | "no_reports" | "nothing_running";
}

export interface SlotGeometry {
  readonly half: boolean;
  /** One slot's height in px: the value of --slot. */
  readonly slot: number;
  /** The top of slot `index` in px from the top of .cards. */
  top(index: number): number;
}

export function overviewModel(_body: StateBody): OverviewModel {
  return { items: [], done: { count: 0, first: null }, empty: "none" };
}
/** `area` is the Card display area's height in px, less the GO CODE REVIEW line's room when there is one. */
export function slotGeometry(_model: OverviewModel, _area: number, _device: Device): SlotGeometry {
  return { half: false, slot: 0, top: () => 0 };
}

export interface OverviewProps {
  readonly page: PageApi;
  readonly body: StateBody;
  readonly motion: OverviewMotion;
}

/** The children of the overview's section.page. */
export const Overview: ComponentType<OverviewProps> = () => null;
