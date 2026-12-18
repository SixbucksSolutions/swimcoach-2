// The command line, parsed by Commander (cli.md 1). Every usage line, help page and parse error is Commander's; this
// file gives it the descriptions as parameters, adds the three value checks to its per-value hook, and words the two
// parse errors that state a business rule: why there is no --url, and that a command is required.
import { readFileSync } from "node:fs";
import { Command, CommanderError, InvalidArgumentError, type Option } from "commander";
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

export interface ReportOptions extends CommonOptions {
  readonly agent?: string;
  readonly project?: string;
  readonly milestone?: string;
  readonly activeHours?: string;
  readonly capHours?: string;
  readonly readyForWork?: string;
  readonly inProgress?: string;
  readonly needsTerry?: string;
  readonly readyForReview?: string;
  readonly completed?: string;
  readonly needsMe?: string;
  readonly file?: string;
}

export interface StopOptions extends CommonOptions {
  readonly project: string;
  readonly milestone: string;
}

/** A report's field flags, in the order of cli.md 2's table: each flag, its option key and its report field. */
export const FIELD_FLAGS = [
  ["--agent", "agent", "agent"],
  ["--project", "project", "project"],
  ["--milestone", "milestone", "milestone"],
  ["--active-hours", "activeHours", "active_hours"],
  ["--cap-hours", "capHours", "cap_hours"],
  ["--ready-for-work", "readyForWork", "ready_for_work"],
  ["--in-progress", "inProgress", "in_progress"],
  ["--needs-terry", "needsTerry", "needs_terry"],
  ["--ready-for-review", "readyForReview", "ready_for_review"],
  ["--completed", "completed", "completed"],
] as const;

const VERSION = (JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8")) as { version: string })
  .version;

const NO_URL = "The flag --url does not exist; the service address comes only from the config file.";
const NO_COMMAND = "Give a command: report or stop. Run swimcoach help for the commands.";
const EXIT_CODES =
  "Exit codes: 0 success, 1 unexpected failure, 2 usage or validation error, 3 not tracked, 4 refused by the server, " +
  "5 authentication failed, 6 config file problem, 7 server unreachable or failed.";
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
  valueFlag(report, "-a, --agent <codex|claude>", "The agent sending the report");
  valueFlag(report, "-p, --project <name>", "The project, 1 to 64 characters");
  valueFlag(report, "-m, --milestone <name>", "The milestone, 1 to 32 characters");
  valueFlag(report, "-u, --active-hours <hours>", "Hours of agent time used so far, 0 to 168");
  valueFlag(report, "-b, --cap-hours <hours>", "The time budget in hours, over 0 and at most 168");
  valueFlag(report, "-w, --ready-for-work <n>", "Cards in Ready For Work, 0 to 999");
  valueFlag(report, "-i, --in-progress <n>", "Cards in In progress, 0 to 999");
  valueFlag(report, "-t, --needs-terry <n>", "Cards in Needs Terry, 0 to 999");
  valueFlag(report, "-r, --ready-for-review <n>", "Cards in Ready For Review, 0 to 999");
  valueFlag(report, "-d, --completed <n>", "Cards in Completed, 0 to 999");
  valueFlag(report, "-q, --needs-me <sentence>", "Optional. One sentence of 1 to 200 characters: what Terry must do");
  const file = valueFlag(
    report,
    "-f, --file <path|->",
    "Read the whole report as JSON from a file, or - for standard input",
  );
  file.conflicts([...FIELD_FLAGS.map(([, key]) => key), "needsMe"]);
  commonFlags(report);
  report.addHelpText("after", `\n${REPORT_NOTES}`).action((options: ReportOptions) => {
    parsed = { kind: "report", options };
  });

  const stop = program.command("stop").description("Stop tracking one milestone and delete its history");
  valueFlag(stop, "-p, --project <name>", "The project, 1 to 64 characters").makeOptionMandatory();
  valueFlag(stop, "-m, --milestone <name>", "The milestone, 1 to 32 characters").makeOptionMandatory();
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
    if (error.exitCode === 0) {
      return { kind: "exit", code: 0 };
    }
    if (error.code === "commander.help") {
      // Commander asks for help when no command, or no known one after help, was given.
      stderr(`${NO_COMMAND}\n`);
    }
    return { kind: "exit", code: 2 };
  }
  return parsed ?? { kind: "exit", code: 2 };
}
