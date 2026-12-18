// page/departed/api.ts — face of `departed` (docs/design.md 2.16). A display whose milestone left the board: the
// notice, the countdown and the way back.
import type { ComponentType } from "preact";
import type { Milestone, StateBody } from "../../shared/contract.ts";
import type { DisplayKey, PageApi } from "../frame/api.ts";
import { createDepartures } from "./departures.tsx";

/** One display of the strip. The overview has no milestone. A departed display keeps its last one. */
export interface DisplayEntry {
  readonly key: DisplayKey;
  readonly milestone: Milestone | null;
  readonly departed: boolean;
}

export interface Departures {
  /**
   * The strip after a good poll or a redraw: the overview, the body's milestones, and each departed display still kept.
   */
  next(prev: readonly DisplayEntry[], body: StateBody, viewing: DisplayKey): readonly DisplayEntry[];
  /** The .gone-note on a departed display, above its .back. */
  readonly Notice: ComponentType<{ readonly entry: DisplayEntry }>;
}

/** Keeps the display in view whose milestone leaves the board, counts it down from 5, and takes the viewer back. */
export function installDepartures(page: PageApi): Departures {
  return createDepartures(page);
}
