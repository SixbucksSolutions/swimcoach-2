// The request the command sends, and every way contract/cli.md section 1 lets an agent write the flags.
import assert from "node:assert/strict";
import { eachSeries } from "../../api/cases/helpers.ts";
import { REPORT_PATH, STOP_PATH } from "../../api/transport.ts";
import { describeRun, expectJson, expectRequests, expectSuccess, linesOf } from "../expect.ts";
import { FIELDS, type Form, flagsOf, longForm, REPORT, type Report, shortForm } from "../flags.ts";
import type { CaseContext, CliCase } from "../types.ts";

/** Sends these flags and proves that exactly this body arrived, once. */
async function sends(cli: CaseContext, flags: readonly string[], body: unknown): Promise<void> {
  const stub = await cli.stub();
  const run = await cli.run(["report", ...flags, "--config", stub.config]);
  expectSuccess(run, (body as Report).milestone);
  const bodies = expectRequests(stub, REPORT_PATH, cli.secret);
  assert.deepEqual(bodies, [body], `The body sent by ${describeRun(run)}`);
}

function equalsForm(long: string, _short: string, value: string): string[] {
  return [`${long}=${value}`];
}

function attachedForm(_long: string, short: string, value: string): string[] {
  return [`${short}${value}`];
}

/** Every way in turn, so each sits beside the others in one command. */
const WAYS: readonly Form[] = [shortForm, equalsForm, longForm, attachedForm];

const { needs_me: _ask, ...NO_ASK } = REPORT;

/** The ways to write `stop`, each with the word for its milestone. */
const STOPS = [
  ["--project", "a/b C", "--milestone", "M12"],
  ["-p", "a/b C", "-m", "M12"],
  ["-pa/b C", "-mM12"],
  ["--milestone=M12", "--project=a/b C"],
];

const HELP: [args: string[], flags: (readonly [string, string])[]][] = [
  [["report", "--help"], FIELDS.map(([long, short]) => [long, short] as const)],
  [["report", "-h"], [["--file", "-f"]]],
  [["help", "report"], [["--file", "-f"]]],
  [
    ["stop", "--help"],
    [
      ["--project", "-p"],
      ["--milestone", "-m"],
    ],
  ],
  [["help", "stop"], [["--project", "-p"]]],
];
const COMMON = [
  ["--config", "-c"],
  ["--dry-run", "-n"],
  ["--json", "-j"],
  ["--help", "-h"],
] as const;
const HELP_LINE = /^\s*(?:\p{Lu}|-|(?:swimcoach|report|stop|help)\b)/u;

async function helpLines(cli: CaseContext, args: readonly string[]): Promise<string[]> {
  const run = await cli.run(args);
  assert.equal(run.code, 0, `Exit 0 from ${describeRun(run)}`);
  const lines = linesOf(run.stdout);
  assert.ok(lines.length > 0, `Help on stdout from ${describeRun(run)}`);
  for (const line of lines) {
    assert.match(line, HELP_LINE, "A help line starts with a capital, a flag or a command name");
  }
  return lines;
}

const formCases: CliCase[] = [
  {
    id: "CLI-040",
    title: "report sends one POST to the dated path with the contract's headers and exact body",
    cites: "cli.md 2, 6: no field of its own, no timestamp, no Swimcoach-Test-Now",
    run: (cli) => sends(cli, flagsOf(REPORT), REPORT),
  },
  {
    id: "CLI-041",
    title: "Without --needs-me the report has no needs_me",
    cites: "cli.md 2: leave the flag out when there is no ask",
    run: (cli) => sends(cli, flagsOf(NO_ASK), NO_ASK),
  },
  {
    id: "CLI-042",
    title: "Every short form does what its long form does",
    cites: "cli.md 1: the table of short forms",
    run: (cli) => sends(cli, flagsOf(REPORT, shortForm), REPORT),
  },
  {
    id: "CLI-043",
    title: "A value may follow an equals sign, be attached to a short form, and all may be mixed",
    cites: "cli.md 1",
    async run(cli) {
      await sends(cli, flagsOf(REPORT, equalsForm), REPORT);
      await sends(cli, flagsOf(REPORT, attachedForm), REPORT);
      let next = 0;
      const mixed = flagsOf(REPORT, (long, short, value) => {
        next += 1;
        return (WAYS[next % WAYS.length] ?? longForm)(long, short, value);
      });
      await sends(cli, mixed, REPORT);
    },
  },
  {
    id: "CLI-044",
    title: "Names and the sentence arrive exactly as given",
    cites: "cli.md 2: never trimmed, case-folded or repaired; report.schema.json: lengths",
    async run(cli) {
      const accented = `Gr${String.fromCharCode(0xf6, 0xdf)}e e${String.fromCharCode(0x3_01)}`;
      const reports: Report[] = [
        { ...REPORT, project: "fGa  V2", milestone: accented },
        {
          ...REPORT,
          project: "p".repeat(64),
          milestone: "m".repeat(32),
          needs_me: "s".repeat(200),
        },
        // A shell could change these. The suite's own quoting keeps them (quote.ts).
        {
          ...REPORT,
          needs_me: 'Say "yes" to 100% & <50%>, or %PATH% \\ $HOME ^ it\'s !important!',
        },
        { ...REPORT, project: "C:\\dir\\", needs_me: "-5 C in the lab: close the window." },
      ];
      await eachSeries(reports, (report) => sends(cli, flagsOf(report), report));
    },
  },
  {
    id: "CLI-045",
    title: "The smallest and the largest numbers the contract allows are sent as numbers",
    cites: "cli.md 2: the table of values",
    async run(cli) {
      const small = { ready_for_work: 0, in_progress: 0, needs_terry: 0, ready_for_review: 0 };
      const least = { ...NO_ASK, active_hours: 0, cap_hours: 0.01 };
      const most = { ...NO_ASK, active_hours: 168, cap_hours: 168 };
      const reports: Report[] = [
        { ...least, lanes: { ...small, completed: 999 } },
        { ...most, lanes: { ...REPORT.lanes, ready_for_work: 999, completed: 0 } },
      ];
      await eachSeries(reports, (report) => sends(cli, flagsOf(report), report));
    },
  },
  {
    id: "CLI-046",
    title: "stop sends one POST with the two names, in every form",
    cites: "cli.md 1, 3, 6",
    run: (cli) =>
      eachSeries(STOPS, async (flags) => {
        const stub = await cli.stub();
        expectSuccess(await cli.run(["stop", ...flags, "-c", stub.config]), "M12");
        const bodies = expectRequests(stub, STOP_PATH, cli.secret);
        assert.deepEqual(bodies, [{ project: "a/b C", milestone: "M12" }]);
      }),
  },
  {
    id: "CLI-047",
    title: "--json and -j print the server's body, and switches may be bundled",
    cites: "cli.md 1: instead of the one-line summary; -nj",
    async run(cli) {
      const stub = await cli.stub();
      const send = ["report", ...flagsOf(REPORT), "-c", stub.config];
      await eachSeries(["--json", "-j"], async (flag) => {
        const body = expectJson(await cli.run([...send, flag]));
        assert.equal(body.sample, "stored", "The server's own field");
        cli.service.api.expectSchema("report.schema.json#/$defs/reportResponse", body);
      });
      assert.equal(stub.seen.length, 2, "Both were sent");
      const stopped = await cli.run(["stop", "-p", "FGA", "-m", "M12", "-j", "-c", stub.config]);
      assert.deepEqual(expectJson(stopped), { ok: true, project: "FGA", milestone: "M12" });
      await eachSeries(["-nj", "-jn"], async (flags) => {
        assert.deepEqual(expectJson(await cli.run([...send, flags])), REPORT);
      });
      assert.equal(stub.seen.length, 3, "A bundled --dry-run sends nothing");
    },
  },
  {
    id: "CLI-048",
    title: "Help is printed on stdout with exit 0, with every flag beside its short form",
    cites: "cli.md 1: the synopsis, the table of short forms, help lines never wrap",
    async run(cli) {
      await eachSeries(HELP, async ([args, flags]) => {
        const lines = await helpLines(cli, args);
        for (const [long, short] of [...flags, ...COMMON]) {
          const beside = new RegExp(`(?<![\\w-])${short}\\b.*${long}(?![\\w-])`, "u");
          assert.ok(
            lines.some((line) => beside.test(line)),
            `${short} beside ${long} in: ${lines.join("\n")}`,
          );
        }
      });
      await eachSeries([["help"], ["--help"], ["-h"]], async (args) => {
        const text = (await helpLines(cli, args)).join("\n");
        assert.match(text, /\breport\b.*\bstop\b/su, "The two commands");
      });
    },
  },
  {
    id: "CLI-049",
    title: "--version and -v print the version with exit 0, whatever follows",
    cites: "cli.md 1",
    async run(cli) {
      const stub = await cli.stub();
      const stop = ["stop", "-p", "FGA", "-m", "M12", "-c", stub.config];
      const printed: string[] = [];
      await eachSeries([["--version"], ["-v"], ["--version", ...stop]], async (args) => {
        const run = await cli.run(args);
        assert.equal(run.code, 0, `Exit 0 from ${describeRun(run)}`);
        assert.match(run.stdout, /\d/u, "A version has a number");
        printed.push(run.stdout);
      });
      assert.equal(new Set(printed).size, 1, `The same version each time: ${printed.join("")}`);
      assert.equal(stub.contacts(), 0, "Nothing is sent");
    },
  },
  {
    id: "CLI-050",
    title: "A switch given twice means what it means once, in either form or both",
    cites: "cli.md 1: only a flag that takes a value is refused when given twice",
    async run(cli) {
      const stub = await cli.stub();
      const send = ["report", ...flagsOf(REPORT), "-c", stub.config];
      const stop = ["stop", "-p", "FGA", "-m", "M12", "-c", stub.config];
      await eachSeries([["-n", "-n"], ["--dry-run", "-n"], ["-nn"]], async (twice) => {
        assert.deepEqual(expectJson(await cli.run([...send, ...twice])), REPORT);
        const body = { project: "FGA", milestone: "M12" };
        assert.deepEqual(expectJson(await cli.run([...stop, ...twice])), body);
      });
      assert.equal(stub.contacts(), 0, "A --dry-run given twice sends nothing");
      await eachSeries([["-j", "-j"], ["--json", "-j"], ["-jj"]], async (twice) => {
        assert.equal(expectJson(await cli.run([...send, ...twice])).sample, "stored");
      });
      assert.equal(stub.seen.length, 3, "With --json twice each report is sent once");
    },
  },
];

export { formCases };
