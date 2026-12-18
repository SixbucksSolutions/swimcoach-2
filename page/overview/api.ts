// page/overview/api.ts — face of `overview` (docs/design.md 2.11). The overview's model and slots, and the part the
// frame installs once, which draws the overview at rest and asks the motion for the rest.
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

export { overviewModel } from "./model.ts";
/** `area` is the Card display area's height in px, less the GO CODE REVIEW line's room when there is one. */
export { slotGeometry } from "./model.ts";

export interface OverviewProps {
  readonly page: PageApi;
  readonly body: StateBody;
  readonly motion: OverviewMotion;
}

/** The frame's elements the overview reads and hands the motion (contract/page-hooks.md, "Elements that stay"). */
export interface OverviewStrip {
  /** #pages, the strip of displays. Its first section.page is the overview's. */
  readonly pages: HTMLElement;
  /** #warn, the warning line. */
  readonly warn: HTMLElement;
}

export interface OverviewPart {
  /**
   * The children of the overview's section.page. It draws its props' body with the page and the motion it was
   * installed with.
   */
  readonly Overview: ComponentType<OverviewProps>;
}

/**
 * Called once, before the first poll. Registers one page.onDraw and one page.onWarn, and watches the size of #pages
 * and the typeface's loading, for the life of the page.
 */
export { installOverview } from "./overview.tsx";
