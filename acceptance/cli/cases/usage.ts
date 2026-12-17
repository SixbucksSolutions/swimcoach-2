// Exit 2: commands the command line MUST refuse before anything is sent (contract/cli.md sections 1, 2
// and 5). Each runs with a working config file, so a command that sent one after all would be seen.
import assert from "node:assert/strict";
import { eachSeries } from "../../api/cases/helpers.ts";
import { expectFailure, expectRefused } from "../expect.ts";
import { FIELDS, flagsOf, flagsWith, flagsWithout, REPORT, REQUIRED } from "../flags.ts";
import type { CaseContext, CliCase } from "../types.ts";

const SEND = ["report", ...flagsOf(REPORT)];
const STOP = ["stop", "--project", "FGA", "--milestone", "M13"];

/** Every one of these command lines is refused and none is sent. */
async function refuseAll(cli: CaseContext, lines: readonly (readonly string[])[]): Promise<void> {
  const stub = await cli.stub();
  await eachSeries(lines, async (args) => {
    await expectRefused(cli, stub, args);
  });
}

/** Whether a line names a flag, and not a longer one that starts with it. */
function names(line: string, flag: string): boolean {
  return new RegExp(`${flag}(?![\\w-])`, "u").test(line);
}

/** Numbers to JavaScript and to most languages, and not to the contract: digits, or digits.digits. */
const ODD_HOURS = [".5", "5.", "1e1"];
const NOT_HOURS = ["1.5h", "+1", "-1", "1,5", "1,000.5", "two", "", "NaN", "168.01", "169"];
const NOT_COUNTS = ["2.0", "1.5", "+1", "-1", "1,000", "two", "", "1000"];
const COUNT_FLAGS = [
  "--ready-for-work",
  "--in-progress",
  "--needs-terry",
  "--ready-for-review",
  "--completed",
];

const usageCases: CliCase[] = [
  {
    id: "CLI-020",
    title: "Each required flag that is missing is refused and named, never sent as a zero",
    cites: "cli.md 2: every flag except --needs-me is required, and none has a default",
    async run(cli) {
      const stub = await cli.stub();
      await eachSeries(REQUIRED, async ([flag]) => {
        const lines = await expectRefused(cli, stub, ["report", ...flagsWithout(flag)]);
        assert.ok(
          lines.some((line) => names(line, flag)),
          `${flag} is named in: ${lines.join("\n")}`,
        );
      });
    },
  },
  {
    id: "CLI-021",
    title: "Every missing flag is named in one message",
    cites: "cli.md 2",
    async run(cli) {
      const stub = await cli.stub();
      const all = REQUIRED.map(([flag]) => flag);
      await eachSeries([all, ["--needs-terry", "--completed"]], async (missing) => {
        const lines = await expectRefused(cli, stub, ["report", ...flagsWithout(...missing)]);
        assert.ok(
          lines.some((line) => missing.every((flag) => names(line, flag))),
          `${missing.join(", ")} in one line of: ${lines.join("\n")}`,
        );
      });
    },
  },
  {
    id: "CLI-022",
    title: "stop without its project, its milestone or both is refused",
    cites: "cli.md 3: both flags are required",
    run: (cli) =>
      refuseAll(cli, [["stop"], ["stop", "--project", "FGA"], ["stop", "--milestone", "M13"]]),
  },
  {
    id: "CLI-023",
    title: "--url is refused in both forms, and neither address is contacted",
    cites: "cli.md 1, 5: an injected --url would send the secret to another host",
    async run(cli) {
      const stub = await cli.stub();
      const other = await cli.stub();
      const lines = [
        [...SEND, "--url", other.url],
        [...SEND, `--url=${other.url}`],
        [...STOP, "--url", other.url],
        [...STOP, `--url=${other.url}`],
      ];
      await eachSeries(lines, async (args) => {
        const told = await expectRefused(cli, stub, args);
        assert.ok(
          told.some((line) => line.includes("--url")),
          `--url is named in: ${told.join("\n")}`,
        );
      });
      assert.equal(other.contacts(), 0, "Nothing reaches the address after --url");
    },
  },
  {
    id: "CLI-024",
    title: "An unknown flag, a shortened one, a stray word and another command's flag are refused",
    cites: "cli.md 1: unknown flags and stray arguments",
    run: (cli) =>
      refuseAll(cli, [
        [...SEND, "--estimate-hours", "3"],
        [...SEND, "--received-at", "1794573043"],
        [...SEND, "-x"],
        [...SEND, "extra"],
        ["report", ...flagsWithout("--project"), "--proj", "FGA"],
        [...STOP, "--agent", "codex"],
        [...STOP, "-t", "0"],
        [...STOP, "--file", "report.json"],
        [...STOP, "extra"],
      ]),
  },
  {
    id: "CLI-025",
    title: "No command, and a command that does not exist, are refused",
    cites: "cli.md 1, 4: a command is required, and there is no create command",
    async run(cli) {
      expectFailure(await cli.run([]), 2);
      await refuseAll(cli, [["create", "--project", "FGA", "--milestone", "M13"], ["start"]]);
    },
  },
  {
    id: "CLI-026",
    title: "A flag without its value is refused, and so is a value that is itself a flag",
    cites: "cli.md 1: two dashes, or one dash and one letter",
    async run(cli) {
      const stub = await cli.stub();
      const ask = ["report", ...flagsWithout("--needs-me")];
      const run = await cli.run([...STOP, "--config", stub.config, "-c"]);
      expectFailure(run, 2);
      await eachSeries(
        [
          [...ask, "-q", "-n"],
          [...ask, "--needs-me", "-n"],
          [...ask, "--needs-me", "--dry-run"],
          [...ask, "--needs-me=--dry-run"],
          ["report", ...flagsWith("--project", "-x")],
          ["stop", "--milestone", "M13", "--project", "--json"],
          ["stop", "-m", "M13", "-p"],
        ],
        async (args) => {
          await expectRefused(cli, stub, args);
        },
      );
    },
  },
  {
    id: "CLI-027",
    title: "A value that starts with an equals sign is refused",
    cites: "cli.md 1: -p=FGA reads as =FGA",
    run: (cli) =>
      refuseAll(cli, [
        ["stop", "-p=FGA", "-m", "M13"],
        ["stop", "-p", "=FGA", "-m", "M13"],
        ["stop", "--project", "=FGA", "-m", "M13"],
        ["stop", "--project==FGA", "-m", "M13"],
        ["report", ...flagsWithout("--needs-terry"), "-t=0"],
      ]),
  },
  {
    id: "CLI-028",
    title: "A flag given twice is refused, in either form, with the same value or another",
    cites: "cli.md 1",
    async run(cli) {
      await refuseAll(cli, [
        [...STOP, "--project", "FGA"],
        [...STOP, "-p", "Other"],
        [...STOP, "--milestone=M14"],
        ["stop", "-p", "FGA", "-pOther", "-m", "M13"],
        [...SEND, "-d", "5"],
        [...SEND, "--needs-terry", "0"],
      ]);
      const [one, two] = [await cli.stub(), await cli.stub()];
      expectFailure(await cli.run([...STOP, "-c", one.config, "--config", two.config]), 2);
      const file = await cli.write("report.json", REPORT);
      await expectRefused(cli, one, ["report", "-f", file, "--file", file]);
      assert.equal(one.contacts() + two.contacts(), 0, "Nothing is sent to either service");
    },
  },
  {
    id: "CLI-029",
    title: "Hours and counts that are not plain numbers in range are refused",
    cites: "cli.md 2: no unit, separator or sign; .5, 5. and 1e1 are refused; a lane is 2, not 2.0",
    run: (cli) =>
      refuseAll(cli, [
        ...[...NOT_HOURS, ...ODD_HOURS].map((value) => [
          "report",
          ...flagsWith("--active-hours", value),
        ]),
        ...["0", "1h", "240", ...ODD_HOURS].map((value) => [
          "report",
          ...flagsWith("--cap-hours", value),
        ]),
        ...NOT_COUNTS.map((value) => ["report", ...flagsWith("--ready-for-work", value)]),
        ...COUNT_FLAGS.slice(1).map((flag) => ["report", ...flagsWith(flag, "2.0")]),
      ]),
  },
  {
    id: "CLI-030",
    title: "A name or a sentence the schema refuses is refused, never trimmed or repaired",
    cites: "cli.md 2; report.schema.json: lengths, edge whitespace, the two agents",
    run: (cli) =>
      refuseAll(cli, [
        ["report", ...flagsWith("--agent", "claude-code")],
        ["report", ...flagsWith("--agent", "Codex")],
        ["report", ...flagsWith("--project", "")],
        ["report", ...flagsWith("--project", " FGA")],
        ["report", ...flagsWith("--project", `FGA${String.fromCharCode(0xa0)}`)],
        ["report", ...flagsWith("--project", "p".repeat(65))],
        ["report", ...flagsWith("--milestone", "T06 ")],
        ["report", ...flagsWith("--milestone", "m".repeat(33))],
        ["report", ...flagsWith("--needs-me", "")],
        ["report", ...flagsWith("--needs-me", "s".repeat(201))],
        ["stop", "--project", "FGA ", "--milestone", "M13"],
        ["stop", "--project", "FGA", "--milestone", ""],
      ]),
  },
  {
    id: "CLI-031",
    title: "--file with any field flag is refused, and both flags are named",
    cites: "cli.md 1, 2",
    async run(cli) {
      const stub = await cli.stub();
      const file = await cli.write("report.json", REPORT);
      await eachSeries(FIELDS, async ([flag, short, value]) => {
        const given = String(value(REPORT));
        const told = await expectRefused(cli, stub, ["report", "--file", file, flag, given]);
        assert.ok(
          told.some((line) => names(line, "--file") && names(line, flag)),
          `--file and ${flag} are named in: ${told.join("\n")}`,
        );
        await expectRefused(cli, stub, ["report", short, given, "-f", file]);
      });
    },
  },
  {
    id: "CLI-032",
    title: "A --file report that is not a whole, valid report is refused",
    cites: "cli.md 2: a UTF-8 JSON file, validated against report.schema.json before sending",
    async run(cli) {
      const stub = await cli.stub();
      const { lanes } = REPORT;
      const { completed: _completed, ...fourLanes } = lanes;
      const { cap_hours: _cap, ...noCap } = REPORT;
      const bodies = [
        "",
        // A byte that UTF-8 never holds. Read loosely, it would arrive as a replacement character.
        Buffer.from(
          JSON.stringify({ ...REPORT, project: `FGA${String.fromCharCode(0xff)}` }),
          "latin1",
        ),
        JSON.stringify({ ...REPORT, cap_hours: 240 }),
        JSON.stringify({ ...REPORT, milestone: "T06 " }),
        "not JSON",
        JSON.stringify(REPORT).slice(0, -1),
        JSON.stringify([REPORT]),
        JSON.stringify(noCap),
        JSON.stringify({ ...REPORT, lanes: fourLanes }),
        JSON.stringify({ ...REPORT, lanes: { ...lanes, backlog: 3 } }),
        JSON.stringify({ ...REPORT, lanes: { ...lanes, completed: "5" } }),
        JSON.stringify({ ...REPORT, lanes: { ...lanes, completed: 5.5 } }),
        JSON.stringify({ ...REPORT, estimate_hours: 3 }),
        JSON.stringify({ ...REPORT, received_at: 1_794_573_043 }),
        JSON.stringify({ ...REPORT, project: "FGA\nT04" }),
        JSON.stringify({ ...REPORT, needs_me: null }),
      ];
      await eachSeries(bodies, async (body) => {
        const file = await cli.write("bad report.json", body);
        await expectRefused(cli, stub, ["report", "--file", file]);
        await expectRefused(cli, stub, ["report", "--file", "-"], body);
      });
      await expectRefused(cli, stub, ["report", "--file", "no such report.json"]);
    },
  },
  {
    id: "CLI-033",
    title: "--dry-run refuses what a real run refuses",
    cites: "cli.md 1, 4: validate and print; exit 0 only for a valid body",
    run: (cli) =>
      refuseAll(cli, [
        ["report", "--dry-run", ...flagsWithout("--completed")],
        ["report", "--dry-run", ...flagsWith("--cap-hours", "240")],
        ["stop", "--dry-run", "--project", "FGA"],
      ]),
  },
];

export { usageCases };
