// server/records.ts — shared file. One tracked milestone as stored, which store writes and metrics reads.
import type { Agent, Lanes } from "../shared/contract.ts";

/** One stored sample (api.md 4.4 step 5), as the report gave it. */
export interface SampleRecord {
  readonly at: number;
  readonly active_hours: number;
  readonly finished: number;
  readonly total: number;
  readonly needs_terry: number;
}

/** One tracked milestone as stored: the newest report and the times of api.md 4.4. */
export interface MilestoneRecord {
  readonly project: string;
  readonly milestone: string;
  readonly agent: Agent;
  readonly active_hours: number;
  readonly cap_hours: number;
  readonly lanes: Lanes;
  /** The newest report's own needs_me, or null when it sent none. Never the server's sentence. */
  readonly needs_me: string | null;
  readonly first_report_at: number;
  readonly updated_at: number;
  readonly last_move_at: number;
  /**
   * The active_hours of the report that last changed a lane count, or whose hours last went down (api.md 4.4 steps 3,
   * 4).
   */
  readonly move_hours: number;
  /**
   * The trend reads only samples received at or after this time: first_report_at, or the last report whose hours went
   * down.
   */
  readonly trend_from: number;
}

export interface TrackedMilestone {
  readonly record: MilestoneRecord;
  /** Every stored sample, oldest first, those before trend_from included (they stay in spark). */
  readonly samples: readonly SampleRecord[];
}
