// The command line, parsed by Commander (cli.md 1). Every usage line, help page and parse error is Commander's; this
// file gives it the descriptions as parameters, adds the three value checks to its per-value hook, and words the two
// parse errors that state a business rule: why there is no --url, and that a command is required.
import { readFileSync } from "node:fs";
import { Command, CommanderError, InvalidArgumentError, type Option } from "commander";
import { LANE_KEYS, type LaneKey } from "../shared/contract.ts";
import { LIMITS } from "../shared/report-rules.ts";
import { EXIT, EXIT_CODES } from "./exit.ts";
import { capitalize } from "./words.ts";

/** What the command line asked for, once Commander has parsed it. */
export type Parsed =
  | { readonly kind: "report"; readonly options: ReportOptions }
  | { readonly kind: "stop"; readonly options: StopOptions }
  | { readonly kind: "exit"; readonly code: number };

interface CommonOptions {
  readonly config?: string;
  readonly dryRun?: true;
  readonly json?: true;
}

/** A lane's words in camel case, as Commander names the option of its flag: ready_for_work, readyForWork. */
type CamelCase<S extends string> = S extends `${infer Head}_${infer Tail}`
  ? `${Head}${Capitalize<CamelCase<Tail>>}`
  : S;

/** The option key of each of a report's field flags. */
export type FieldKey = "agent" | "project" | "milestone" | "activeHours" | "capHours" | CamelCase<LaneKey>;

export type ReportOptions = CommonOptions & { readonly [K in FieldKey]?: string } & {
  readonly needsMe?: string;
  readonly file?: string;
};

export interface StopOptions extends CommonOptions {
  readonly project: string;
  readonly milestone: string;
}

/** One field flag of a report: the flag, its letter, its value's name, its option key and report field, its help. */
export interface FieldFlag {
  readonly flag: string;
  readonly letter: string;
  readonly value: string;
  readonly key: FieldKey;
  readonly field: string;
  readonly words: string;
}

/** Each lane's flag letter and the lane's name in the help (cli.md 2). */
const LANE_FLAGS: { readonly [K in LaneKey]: { readonly letter: string; readonly lane: string } } = {
  ready_for_work: { letter: "w", lane: "Ready For Work" },
  in_progress: { letter: "i", lane: "In progress" },
  needs_terry: { letter: "t", lane: "Needs Terry" },
  ready_for_review: { letter: "r", lane: "Ready For Review" },
  completed: { letter: "d", lane: "Completed" },
};

const PROJECT_WORDS = `The project, 1 to ${String(LIMITS.project)} characters`;
const MILESTONE_WORDS = `The milestone, 1 to ${String(LIMITS.milestone)} characters`;

/** A report's field flags, in the order of cli.md 2's table, the lanes in LANE_KEYS's order. */
export const FIELD_FLAGS: readonly FieldFlag[] = [
  {
    flag: "--agent",
    letter: "a",
    value: "codex|claude",
    key: "agent",
    field: "agent",
    words: "The agent sending the report",
  },
  { flag: "--project", letter: "p", value: "name", key: "project", field: "project", words: PROJECT_WORDS },
  { flag: "--milestone", letter: "m", value: "name", key: "milestone", field: "milestone", words: MILESTONE_WORDS },
  {
    flag: "--active-hours",
    letter: "u",
    value: "hours",
    key: "activeHours",
    field: "active_hours",
    words: `Hours of agent time used so far, 0 to ${String(LIMITS.hours)}`,
  },
  {
    flag: "--cap-hours",
    letter: "b",
    value: "hours",
    key: "capHours",
    field: "cap_hours",
    words: `The time budget in hours, over 0 and at most ${String(LIMITS.hours)}`,
  },
  ...LANE_KEYS.map(
    (lane): FieldFlag => ({
      flag: `--${lane.replaceAll("_", "-")}`,
      letter: LANE_FLAGS[lane].letter,
      value: "n",
      key: laneOption(lane),
      field: lane,
      words: `Cards in ${LANE_FLAGS[lane].lane}, 0 to ${String(LIMITS.lane)}`,
    }),
  ),
];

/** The option key of a lane's flag. */
export function laneOption(lane: LaneKey): CamelCase<LaneKey> {
  return lane.replace(/_([a-z])/gu, (_, letter: string) => letter.toUpperCase()) as CamelCase<LaneKey>;
}

const VERSION = (JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8")) as { version: string })
  .version;

const NO_URL = "The flag --url does not exist; the service address comes only from the config file.";
const NO_COMMAND = "Give a command: report or stop. Run swimcoach help for the commands.";
const REPORT_NOTES = [
  "Give EITHER --file OR every field flag except --needs-me.",
  "Every report is complete: no flag has a default.",
  "Lane counts are whole numbers.",
  "Leave --needs-me out when there is no ask.",
].join("\n");
const STOP_NOTES = [
  "Run it only after Terry says the milestone is complete.",
  "A milestone that is not tracked exits 3.",
].join("\n");

/** Two dashes, or one dash and one letter: a flag, never a value (cli.md 1). */
const LOOKS_LIKE_A_FLAG = /^(?:--|-[A-Za-z]$)/u;

/**
 * Commander's per-value hook, for the three checks it has no setting for (cli.md 1). Each is refused with exit 2, in
 * Commander's own words for an invalid argument.
 */
function checkValue(value: string, previous: string | undefined): string {
  if (LOOKS_LIKE_A_FLAG.test(value)) {
    throw new InvalidArgumentError("It looks like a flag, not a value.");
  }
  if (value.startsWith("=")) {
    throw new InvalidArgumentError("A value cannot start with an equals sign (-p=FGA reads as =FGA).");
  }
  if (previous !== undefined) {
    throw new InvalidArgumentError("The flag is given twice.");
  }
  return value;
}

const COMMANDER_UNKNOWN_OPTION = (Command.prototype as unknown as { unknownOption(this: Command, flag: string): never })
  .unknownOption;

/** Commander, with no --url: that flag is refused in words that say why (cli.md 5). */
class SwimcoachCommand extends Command {
  override createCommand(name?: string): SwimcoachCommand {
    return new SwimcoachCommand(name);
  }

  /** Replaces Commander's own, which its type declarations leave out, for the one flag that has a reason. */
  unknownOption(flag: string): never {
    if (flag === "--url" || flag.startsWith("--url=")) {
      this.error(NO_URL, { code: "swimcoach.url" });
    }
    return COMMANDER_UNKNOWN_OPTION.call(this, flag);
  }
}

function valueFlag(command: Command, flags: string, description: string): Option {
  const option = command.createOption(flags, description).argParser(checkValue);
  command.addOption(option);
  return option;
}

function commonFlags(command: Command): void {
  valueFlag(command, "-c, --config <path>", "Read this config file instead of the default");
  command.option("-n, --dry-run", "Validate and print the JSON body; send nothing and read no config");
  command.option("-j, --json", "Print the server's JSON response instead of the one-line summary");
  command.helpOption("-h, --help", "Show help for this command");
}

/**
 * Parses one command line. Help and the version go to `stdout`, Commander's errors to `stderr` without their
 * "error: " and with a capital, and each ends the command with an exit code.
 */
export async function parse(
  argv: readonly string[],
  stdout: (text: string) => void,
  stderr: (text: string) => void,
): Promise<Parsed> {
  let parsed: Parsed | undefined;
  const program = new SwimcoachCommand("swimcoach");
  program
    .description("Put a milestone's status on Terry's phone.")
    .version(`swimcoach ${VERSION}`, "-v, --version", "Print the version")
    .helpOption("-h, --help", "Show help")
    .helpCommand("help [command]", "Show help for a command")
    .addHelpText("after", `\n${EXIT_CODES}`)
    .showSuggestionAfterError(false)
    .exitOverride()
    .configureHelp({ helpWidth: Number.MAX_SAFE_INTEGER })
    .configureOutput({
      writeOut: stdout,
      // Only help asked for by a mistake reaches here, and NO_COMMAND replaces it.
      writeErr: () => undefined,
      outputError: (text) => {
        stderr(capitalize(text.replace(/^error: /u, "")));
      },
    });

  const report = program.command("report").description("Send one complete status report");
  for (const field of FIELD_FLAGS) {
    valueFlag(report, `-${field.letter}, ${field.flag} <${field.value}>`, field.words);
  }
  valueFlag(
    report,
    "-q, --needs-me <sentence>",
    `Optional. One sentence of 1 to ${String(LIMITS.needs_me)} characters: what Terry must do`,
  );
  const file = valueFlag(
    report,
    "-f, --file <path|->",
    "Read the whole report as JSON from a file, or - for standard input",
  );
  file.conflicts([...FIELD_FLAGS.map((field) => field.key), "needsMe"]);
  commonFlags(report);
  report.addHelpText("after", `\n${REPORT_NOTES}`).action((options: ReportOptions) => {
    parsed = { kind: "report", options };
  });

  const stop = program.command("stop").description("Stop tracking one milestone and delete its history");
  valueFlag(stop, "-p, --project <name>", PROJECT_WORDS).makeOptionMandatory();
  valueFlag(stop, "-m, --milestone <name>", MILESTONE_WORDS).makeOptionMandatory();
  commonFlags(stop);
  stop.addHelpText("after", `\n${STOP_NOTES}`).action((options: StopOptions) => {
    parsed = { kind: "stop", options };
  });

  try {
    await program.parseAsync([...argv], { from: "user" });
  } catch (error) {
    if (!(error instanceof CommanderError)) {
      throw error;
    }
    if (error.exitCode === EXIT.ok) {
      return { kind: "exit", code: EXIT.ok };
    }
    if (error.code === "commander.help") {
      // Commander asks for help when no command, or no known one after help, was given.
      stderr(`${NO_COMMAND}\n`);
    }
    return { kind: "exit", code: EXIT.usage };
  }
  return parsed ?? { kind: "exit", code: EXIT.usage };
}
