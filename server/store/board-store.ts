// The board's storage: what a report and a stop do to the stored milestones and samples, and the 14-day clean-up
// (contract/api.md 4.3, 4.4, 5, 9's 409 and 10; docs/design.md section 2.5).
//
// RFC 2119 keywords; the capitals are load-bearing.
//
// The tables have a version, and migrations.ts brings an older board's tables to this build's version when the store
// opens, as one transaction (docs/design.md section 2.5). A change to the tables MUST be a new migration there, so
// that an existing board keeps its rows. The move to the `sc2_` names below (localswim #0137) came before versions:
// 2.0 had kept no board anyone needs. Its only data was test writes on swimcoach-test, in an object those foreign
// tables had already made unusable.
//
// Every table and index the store makes MUST have a name that starts with `sc2_`, and the store MUST NOT read, change
// or drop any other. For a moment after a deploy, another version's class can still run in 2.0's object and make its
// own tables there (localswim #0137: on swimcoach-test, 1.0's class made tables under the plain names this store used,
// and `CREATE TABLE IF NOT EXISTS` then kept them). The prefix keeps such tables apart from 2.0's.
//
// Names are stored as plain text, and a name that holds a lone surrogate MUST come out as 1.0's does (the architect,
// 2026-12-17: 2.0 matches 1.0 here, and the contract's "stored spelling" goes to Terry). The report schema accepts a
// lone surrogate (contract/README.md). A Durable Object's SQLite stores it as its three raw bytes, compares those bytes
// exactly, and reads them back as three U+FFFD. 1.0, asked through its local service, behaves the same way:
//
// - A report, a duplicate check and a stop find the milestone and its samples by the key the request gives, bytes
//   intact. The report's response echoes the name as sent.
// - read() finds each milestone's samples by its key as read back. So a milestone whose name held a lone surrogate
//   reads the samples of the milestone whose name holds three U+FFFD in its place, or none. A stop's response and the
//   state show the name as read back.
//
// This MUST NOT be "fixed" here alone: it is 1.0's behavior, kept on purpose. sql-node.test-support.ts stores text the
// Durable Object's way, so the tests over node:sqlite see the same.
import type { Agent, Lanes, Report, SampleResult, StopRequest } from "../../shared/contract.ts";
import { LANE_KEYS, milestoneKey } from "../../shared/contract.ts";
import { finishedOf, lanesFrom, totalOf } from "../../shared/lanes.ts";
import type { MilestoneRecord, SampleRecord, TrackedMilestone } from "../records.ts";
import type { ReportOutcome, Sql, SqlRow, SqlValue, StopOutcome } from "./api.ts";
import { migrate } from "./migrations.ts";

/** Samples received more than this many seconds before `now` are deleted (api.md 10). */
export const RETENTION_SECONDS = 14 * 24 * 60 * 60;

/** A sample this close to the newest one, with the same picture, is a duplicate (api.md 4.4 step 5). */
export const DUPLICATE_SECONDS = 60;

/** The columns of sc2_milestones that the store reads and writes, the lanes in LANE_KEYS's order. */
const MILESTONE_FIELDS = [
  "key",
  "project",
  "milestone",
  "agent",
  "active_hours",
  "cap_hours",
  ...LANE_KEYS,
  "needs_me",
  "first_report_at",
  "updated_at",
  "last_move_at",
  "move_hours",
  "trend_from",
] as const;

type MilestoneField = (typeof MILESTONE_FIELDS)[number];

const MILESTONE_COLUMNS = MILESTONE_FIELDS.join(", ");

const MILESTONE_PLACES = MILESTONE_FIELDS.map(() => "?").join(", ");

const SAMPLE_COLUMNS = "key, at, active_hours, finished, total, needs_terry";

function textOf(row: SqlRow, column: string): string {
  const value = row[column];
  if (typeof value !== "string") {
    throw new Error(`The stored ${column} is not text.`);
  }
  return value;
}

function numberOf(row: SqlRow, column: string): number {
  const value = row[column];
  if (typeof value !== "number") {
    throw new Error(`The stored ${column} is not a number.`);
  }
  return value;
}

function agentOf(row: SqlRow): Agent {
  const value = row.agent;
  if (value !== "codex" && value !== "claude") {
    throw new Error("The stored agent is not codex or claude.");
  }
  return value;
}

function toMilestone(row: SqlRow): { readonly key: string; readonly record: MilestoneRecord } {
  const needsMe = row.needs_me;
  return {
    key: textOf(row, "key"),
    record: {
      project: textOf(row, "project"),
      milestone: textOf(row, "milestone"),
      agent: agentOf(row),
      active_hours: numberOf(row, "active_hours"),
      cap_hours: numberOf(row, "cap_hours"),
      lanes: lanesFrom((lane) => numberOf(row, lane)),
      needs_me: needsMe === null || needsMe === undefined ? null : textOf(row, "needs_me"),
      first_report_at: numberOf(row, "first_report_at"),
      updated_at: numberOf(row, "updated_at"),
      last_move_at: numberOf(row, "last_move_at"),
      move_hours: numberOf(row, "move_hours"),
      trend_from: numberOf(row, "trend_from"),
    },
  };
}

function toSample(row: SqlRow): SampleRecord {
  return {
    at: numberOf(row, "at"),
    active_hours: numberOf(row, "active_hours"),
    finished: numberOf(row, "finished"),
    total: numberOf(row, "total"),
    needs_terry: numberOf(row, "needs_terry"),
  };
}

function lanesDiffer(before: Lanes, after: Lanes): boolean {
  return LANE_KEYS.some((lane) => before[lane] !== after[lane]);
}

/** The key column's value for a (project, milestone): api.md 4.3's key. */
function keyOf(project: string, milestone: string): string {
  return milestoneKey(project, milestone);
}

export class BoardStore {
  readonly #sql: Sql;

  /**
   * Makes the tables when they are missing, and brings an older board's tables to this build's version
   * (migrations.ts). Throws, and writes nothing, when the board's tables are newer than this build knows.
   */
  constructor(sql: Sql) {
    this.#sql = sql;
    migrate(sql);
  }

  /** api.md 4.4 at time `at`, as one atomic step; or nothing at all when `at` is before the milestone's updated_at. */
  report(report: Report, at: number): ReportOutcome {
    return this.#sql.transaction(() => this.#report(report, at));
  }

  #report(report: Report, at: number): ReportOutcome {
    const sql = this.#sql;
    const key = keyOf(report.project, report.milestone);
    const found = sql.exec(`SELECT ${MILESTONE_COLUMNS} FROM sc2_milestones WHERE key = ?`, key)[0];
    const previous = found === undefined ? undefined : toMilestone(found).record;
    if (previous !== undefined && at < previous.updated_at) {
      return { kind: "clock_went_backward" };
    }

    // Steps 1, 3 and 4. A report that both moves a lane and lowers the hours is measured from itself either way.
    let firstReportAt = at;
    let lastMoveAt = at;
    let moveHours = report.active_hours;
    let trendFrom = at;
    if (previous !== undefined) {
      firstReportAt = previous.first_report_at;
      lastMoveAt = previous.last_move_at;
      moveHours = previous.move_hours;
      trendFrom = previous.trend_from;
      if (lanesDiffer(previous.lanes, report.lanes)) {
        lastMoveAt = at;
        moveHours = report.active_hours;
      }
      if (report.active_hours < previous.active_hours) {
        trendFrom = at;
        moveHours = report.active_hours;
      }
    }

    // Step 2: the newest report is the snapshot, its spelling the display spelling.
    const lanes = report.lanes;
    const values: { readonly [F in MilestoneField]: SqlValue } = {
      key,
      project: report.project,
      milestone: report.milestone,
      agent: report.agent,
      active_hours: report.active_hours,
      cap_hours: report.cap_hours,
      ...lanes,
      needs_me: report.needs_me ?? null,
      first_report_at: firstReportAt,
      updated_at: at,
      last_move_at: lastMoveAt,
      move_hours: moveHours,
      trend_from: trendFrom,
    };
    sql.exec(
      `INSERT OR REPLACE INTO sc2_milestones (${MILESTONE_COLUMNS}) VALUES (${MILESTONE_PLACES})`,
      ...MILESTONE_FIELDS.map((field) => values[field]),
    );

    // Step 5.
    const finished = finishedOf(lanes);
    const total = totalOf(lanes);
    let sample: SampleResult;
    if (report.active_hours === 0 || total === 0 || lanes.needs_terry === total) {
      sample = "none";
    } else {
      const newestRow = sql.exec(
        `SELECT ${SAMPLE_COLUMNS} FROM sc2_samples WHERE key = ? ORDER BY id DESC LIMIT 1`,
        key,
      )[0];
      const newest = newestRow === undefined ? undefined : toSample(newestRow);
      const duplicate =
        newest !== undefined &&
        at - newest.at < DUPLICATE_SECONDS &&
        newest.at >= trendFrom &&
        newest.active_hours === report.active_hours &&
        newest.finished === finished &&
        newest.total === total &&
        newest.needs_terry === lanes.needs_terry;
      if (duplicate) {
        sample = "duplicate";
      } else {
        sql.exec(
          `INSERT INTO sc2_samples (${SAMPLE_COLUMNS}) VALUES (?, ?, ?, ?, ?, ?)`,
          key,
          at,
          report.active_hours,
          finished,
          total,
          lanes.needs_terry,
        );
        sample = "stored";
      }
    }

    return {
      kind: "stored",
      project: report.project,
      milestone: report.milestone,
      received_at: at,
      added: previous === undefined,
      sample,
    };
  }

  /** api.md 5, as one atomic step. */
  stop(request: StopRequest): StopOutcome {
    const sql = this.#sql;
    return sql.transaction((): StopOutcome => {
      const key = keyOf(request.project, request.milestone);
      const found = sql.exec(`SELECT ${MILESTONE_COLUMNS} FROM sc2_milestones WHERE key = ?`, key)[0];
      if (found === undefined) {
        return { kind: "not_tracked" };
      }
      const { record } = toMilestone(found);
      sql.exec("DELETE FROM sc2_samples WHERE key = ?", key);
      sql.exec("DELETE FROM sc2_milestones WHERE key = ?", key);
      return { kind: "stopped", project: record.project, milestone: record.milestone };
    });
  }

  /** Every tracked milestone with all its samples, in no particular order. */
  read(): TrackedMilestone[] {
    const sql = this.#sql;
    // Each milestone's samples are found by its key as read back, as 1.0 finds them (see the top of this file).
    return sql.transaction(() =>
      sql.exec(`SELECT ${MILESTONE_COLUMNS} FROM sc2_milestones`).map((row) => {
        const { key, record } = toMilestone(row);
        const samples = sql.exec(`SELECT ${SAMPLE_COLUMNS} FROM sc2_samples WHERE key = ? ORDER BY id`, key).map(toSample);
        return { record, samples };
      }),
    );
  }

  /** Deletes the samples received more than 14 days before `now` (api.md 10). Returns how many. */
  prune(now: number): number {
    const sql = this.#sql;
    const before = now - RETENTION_SECONDS;
    return sql.transaction(() => {
      const counted = sql.exec("SELECT count(*) AS n FROM sc2_samples WHERE at < ?", before)[0];
      const count = counted === undefined ? 0 : numberOf(counted, "n");
      if (count > 0) {
        sql.exec("DELETE FROM sc2_samples WHERE at < ?", before);
      }
      return count;
    });
  }
}
