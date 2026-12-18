// What a report does (contract/api.md 4.4, and section 9's 409), decided by a pure function. The store's transaction
// reads the milestone and its newest sample, calls decideReport, and applies what it returns (board-store.ts), so these
// rules are tested without a database (report-step.test.ts).
//
// RFC 2119 keywords; the capitals are load-bearing.
//
// decideReport MUST NOT read or write anything but its arguments and its result. The store MUST apply its result as it
// is: the milestone first, then the sample, in the one transaction that read `previous` and `newest`.
//
// The names in the result are the report's, as sent. A name that holds a lone surrogate reads back from the Durable
// Object's SQLite as three U+FFFD (board-store.ts, at the top), and the answer MUST still echo it as sent, as 1.0's
// does. So nothing here takes a name from `previous`.
import type { Report } from "../../shared/contract.ts";
import { LANE_KEYS } from "../../shared/contract.ts";
import { finishedOf, totalOf } from "../../shared/lanes.ts";
import type { MilestoneRecord, SampleRecord } from "../records.ts";
import type { ReportOutcome } from "./api.ts";

/** A sample this close to the newest one, with the same picture, is a duplicate (api.md 4.4 step 5). */
export const DUPLICATE_SECONDS = 60;

/** What the transaction read under the report's key (api.md 4.3) before deciding. */
export interface ReportReads {
  /** The milestone as stored, or undefined when it is not tracked. */
  readonly previous: MilestoneRecord | undefined;
  /** The milestone's newest stored sample, or undefined when it has none. */
  readonly newest: SampleRecord | undefined;
}

/** What to write under the report's key, in this order, and what to answer. */
export interface ReportDecision {
  /** The milestone's new snapshot, which replaces any stored one; null to write nothing at all. */
  readonly milestone: MilestoneRecord | null;
  /** The sample to add; null to add none. Never set when `milestone` is null. */
  readonly sample: SampleRecord | null;
  readonly outcome: ReportOutcome;
}

/** api.md 4.4 for `report`, received at `at`, over what the transaction read. */
export function decideReport(report: Report, at: number, reads: ReportReads): ReportDecision {
  const { previous, newest } = reads;
  if (previous !== undefined && at < previous.updated_at) {
    return { milestone: null, sample: null, outcome: { kind: "clock_went_backward" } };
  }
  const milestone = snapshotOf(report, at, previous);
  const sample = sampleOf(report, at, milestone.trend_from, newest);
  return {
    milestone,
    sample: typeof sample === "string" ? null : sample,
    outcome: {
      kind: "stored",
      project: report.project,
      milestone: report.milestone,
      received_at: at,
      added: previous === undefined,
      sample: typeof sample === "string" ? sample : "stored",
    },
  };
}

/** Steps 1 to 4. A report that both moves a lane and lowers the hours is measured from itself either way. */
function snapshotOf(report: Report, at: number, previous: MilestoneRecord | undefined): MilestoneRecord {
  let firstReportAt = at;
  let lastMoveAt = at;
  let moveHours = report.active_hours;
  let trendFrom = at;
  if (previous !== undefined) {
    firstReportAt = previous.first_report_at;
    lastMoveAt = previous.last_move_at;
    moveHours = previous.move_hours;
    trendFrom = previous.trend_from;
    if (LANE_KEYS.some((lane) => previous.lanes[lane] !== report.lanes[lane])) {
      lastMoveAt = at;
      moveHours = report.active_hours;
    }
    if (report.active_hours < previous.active_hours) {
      trendFrom = at;
      moveHours = report.active_hours;
    }
  }
  // Step 2: the newest report is the snapshot, its spelling the display spelling.
  return {
    project: report.project,
    milestone: report.milestone,
    agent: report.agent,
    active_hours: report.active_hours,
    cap_hours: report.cap_hours,
    lanes: report.lanes,
    needs_me: report.needs_me ?? null,
    first_report_at: firstReportAt,
    updated_at: at,
    last_move_at: lastMoveAt,
    move_hours: moveHours,
    trend_from: trendFrom,
  };
}

/** Step 5: the sample to store, or why none is. */
function sampleOf(
  report: Report,
  at: number,
  trendFrom: number,
  newest: SampleRecord | undefined,
): SampleRecord | "none" | "duplicate" {
  const { lanes } = report;
  const finished = finishedOf(lanes);
  const total = totalOf(lanes);
  if (report.active_hours === 0 || total === 0 || lanes.needs_terry === total) {
    return "none";
  }
  const duplicate =
    newest !== undefined &&
    at - newest.at < DUPLICATE_SECONDS &&
    newest.at >= trendFrom &&
    newest.active_hours === report.active_hours &&
    newest.finished === finished &&
    newest.total === total &&
    newest.needs_terry === lanes.needs_terry;
  if (duplicate) {
    return "duplicate";
  }
  return { at, active_hours: report.active_hours, finished, total, needs_terry: lanes.needs_terry };
}
