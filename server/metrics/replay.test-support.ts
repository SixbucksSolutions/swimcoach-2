// Test code: replays a golden fixture's reports into the records `store` keeps, with api.md 4.4's rules for a sample
// that is "none" or a duplicate, a move, and hours that go down. `store` owns those rules for the running service.
import type { Lanes } from "../../shared/contract.ts";
import type { MilestoneRecord, SampleRecord, TrackedMilestone } from "../records.ts";

/** One report of a fixture (contract/fixtures/README.md, "Format"). */
export interface FixtureSample {
  readonly at_hours: number;
  readonly active_hours: number;
  readonly cap_hours?: number;
  readonly lanes: Lanes;
}

export interface Fixture {
  readonly name: string;
  readonly description: string;
  readonly cap_hours: number;
  readonly samples: readonly FixtureSample[];
  readonly expected: Readonly<Record<string, unknown>>;
}

/** One report to replay: its time, hours, cap and lanes. */
export interface ReplayReport {
  readonly at: number;
  readonly active_hours: number;
  readonly cap_hours: number;
  readonly lanes: Lanes;
  readonly needs_me?: string;
}

function sumLanes(lanes: Lanes): number {
  return lanes.ready_for_work + lanes.in_progress + lanes.needs_terry + lanes.ready_for_review + lanes.completed;
}

function sameLanes(a: Lanes, b: Lanes): boolean {
  return (
    a.ready_for_work === b.ready_for_work &&
    a.in_progress === b.in_progress &&
    a.needs_terry === b.needs_terry &&
    a.ready_for_review === b.ready_for_review &&
    a.completed === b.completed
  );
}

/** api.md 4.4 over a series of reports for one milestone, oldest first. */
export function replay(reports: readonly ReplayReport[], project = "replay", milestone = "M1"): TrackedMilestone {
  let record: MilestoneRecord | null = null;
  const samples: SampleRecord[] = [];
  for (const report of reports) {
    const at = report.at;
    let last_move_at = at;
    let move_hours = report.active_hours;
    let trend_from = at;
    let first_report_at = at;
    if (record !== null) {
      first_report_at = record.first_report_at;
      last_move_at = record.last_move_at;
      move_hours = record.move_hours;
      trend_from = record.trend_from;
      if (!sameLanes(record.lanes, report.lanes)) {
        last_move_at = at;
        move_hours = report.active_hours;
      }
      if (report.active_hours < record.active_hours) {
        move_hours = report.active_hours;
        trend_from = at;
      }
    }
    record = {
      project,
      milestone,
      agent: "claude",
      active_hours: report.active_hours,
      cap_hours: report.cap_hours,
      lanes: report.lanes,
      needs_me: report.needs_me ?? null,
      first_report_at,
      updated_at: at,
      last_move_at,
      move_hours,
      trend_from,
    };
    const total = sumLanes(report.lanes);
    const sample: SampleRecord = {
      at,
      active_hours: report.active_hours,
      finished: report.lanes.ready_for_review + report.lanes.completed,
      total,
      needs_terry: report.lanes.needs_terry,
    };
    if (report.active_hours === 0 || total === 0 || report.lanes.needs_terry === total) {
      continue;
    }
    const newest = samples.at(-1);
    const duplicate =
      newest !== undefined &&
      at - newest.at < 60 &&
      newest.at >= trend_from &&
      newest.active_hours === sample.active_hours &&
      newest.finished === sample.finished &&
      newest.total === sample.total &&
      newest.needs_terry === sample.needs_terry;
    if (!duplicate) {
      samples.push(sample);
    }
  }
  if (record === null) {
    throw new Error("Nothing to replay.");
  }
  return { record, samples };
}

/** The first report's time in every replay: 2026-11-13, as the state examples use. */
export const REPLAY_START = 1_794_573_043;

/** A fixture's reports, each received `at_hours` after the first. */
export function fixtureReports(fixture: Fixture, start = REPLAY_START): ReplayReport[] {
  return fixture.samples.map((sample) => ({
    at: start + sample.at_hours * 3600,
    active_hours: sample.active_hours,
    cap_hours: sample.cap_hours ?? fixture.cap_hours,
    lanes: sample.lanes,
  }));
}
