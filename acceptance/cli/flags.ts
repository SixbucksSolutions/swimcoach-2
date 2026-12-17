// The report's flags (contract/cli.md sections 1 and 2), written out here from the contract: a
// command that swaps two of them MUST fail, so nothing about them comes from the command itself.

interface Lanes {
  readonly ready_for_work: number;
  readonly in_progress: number;
  readonly needs_terry: number;
  readonly ready_for_review: number;
  readonly completed: number;
}

interface Report {
  readonly agent: string;
  readonly project: string;
  readonly milestone: string;
  readonly active_hours: number;
  readonly cap_hours: number;
  readonly lanes: Lanes;
  readonly needs_me?: string;
}

/** A flag's two forms and the value the report gives it. */
type Field = readonly [long: string, short: string, value: (report: Report) => unknown];

const REQUIRED: readonly Field[] = [
  ["--agent", "-a", (r) => r.agent],
  ["--project", "-p", (r) => r.project],
  ["--milestone", "-m", (r) => r.milestone],
  ["--active-hours", "-u", (r) => r.active_hours],
  ["--cap-hours", "-b", (r) => r.cap_hours],
  ["--ready-for-work", "-w", (r) => r.lanes.ready_for_work],
  ["--in-progress", "-i", (r) => r.lanes.in_progress],
  ["--needs-terry", "-t", (r) => r.lanes.needs_terry],
  ["--ready-for-review", "-r", (r) => r.lanes.ready_for_review],
  ["--completed", "-d", (r) => r.lanes.completed],
];
const FIELDS: readonly Field[] = [...REQUIRED, ["--needs-me", "-q", (r) => r.needs_me]];

/** Every number differs from every other, so a swapped pair of flags changes the body. */
const REPORT: Report = {
  agent: "codex",
  project: "localswim V2",
  milestone: "T06",
  active_hours: 1.85,
  cap_hours: 4,
  lanes: {
    ready_for_work: 2,
    in_progress: 1,
    needs_terry: 3,
    ready_for_review: 6,
    completed: 5,
  },
  needs_me: "Confirm the T06 demo build on your phone.",
};

/** How a flag and its value are written: one word or two. */
type Form = (long: string, short: string, value: string) => string[];

function longForm(long: string, _short: string, value: string): string[] {
  return [long, value];
}

function shortForm(_long: string, short: string, value: string): string[] {
  return [short, value];
}

/** The report's flags in one form, leaving out every field the report does not have. */
function flagsOf(report: Report, form: Form = longForm): string[] {
  return FIELDS.flatMap(([long, short, value]) => {
    const given = value(report);
    if (given === undefined) {
      return [];
    }
    return form(long, short, String(given));
  });
}

/** The long-form flags with one value replaced, whatever it is. */
function flagsWith(flag: string, value: string): string[] {
  return flagsOf(REPORT, (long, _short, own) => {
    if (long === flag) {
      return [long, value];
    }
    return [long, own];
  });
}

/** The long-form flags without some of them. */
function flagsWithout(...flags: readonly string[]): string[] {
  return flagsOf(REPORT, (long, _short, value) => {
    if (flags.includes(long)) {
      return [];
    }
    return [long, value];
  });
}

export type { Form, Report };
export { FIELDS, flagsOf, flagsWith, flagsWithout, longForm, REPORT, REQUIRED, shortForm };
