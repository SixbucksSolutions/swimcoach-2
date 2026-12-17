// page/departed/api.ts — face. A stub by T02-S06; built by T04-S02.
import type { ComponentType } from "preact";
import type { Milestone, StateBody } from "../../shared/contract.ts";
import type { DisplayKey, PageApi } from "../frame/api.ts";
import { milestoneKey } from "../../shared/contract.ts";
import { OVERVIEW } from "../frame/api.ts";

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

/** The stub keeps no departed display, and its Notice draws nothing. */
export function installDepartures(_page: PageApi): Departures {
  return {
    next(_prev, body) {
      return [
        { key: OVERVIEW, milestone: null, departed: false },
        ...body.milestones.map((milestone) => ({
          key: milestoneKey(milestone.project, milestone.milestone),
          milestone,
          departed: false,
        })),
      ];
    },
    Notice: () => null,
  };
}
