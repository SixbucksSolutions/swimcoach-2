// The command typed into a shell as an agent types it (contract/cli.md section 7): cmd and PowerShell on
// Windows, sh anywhere else. The lines are the contract's own examples, read from it.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { eachSeries } from "../../api/cases/helpers.ts";
import { REPORT_PATH, STOP_PATH } from "../../api/transport.ts";
import { WINDOWS } from "../command.ts";
import { expectRequests, expectSuccess } from "../expect.ts";
import type { CliCase, Shell } from "../types.ts";

const CONTRACT = new URL("../../../contract/cli.md", import.meta.url);
const EXAMPLE = /^```bat\r?\n(?<line>swimcoach .*)\r?\n```$/gmu;

/** What each of section 7's examples MUST send, in order. */
const EXPECTED = [
  {
    path: REPORT_PATH,
    body: {
      agent: "codex",
      project: "localswim V2",
      milestone: "T06",
      active_hours: 1.85,
      cap_hours: 4,
      lanes: {
        ready_for_work: 2,
        in_progress: 1,
        needs_terry: 0,
        ready_for_review: 3,
        completed: 1,
      },
    },
  },
  {
    path: REPORT_PATH,
    body: {
      agent: "claude",
      project: "FGA",
      milestone: "M12",
      active_hours: 3.1,
      cap_hours: 4,
      lanes: {
        ready_for_work: 0,
        in_progress: 1,
        needs_terry: 1,
        ready_for_review: 4,
        completed: 0,
      },
      needs_me: "Confirm the M12 demo build on your phone.",
    },
  },
  { path: STOP_PATH, body: { project: "FGA", milestone: "M12" } },
];

function shells(): Shell[] {
  if (WINDOWS) {
    return ["cmd", "powershell"];
  }
  return ["sh"];
}

const PIPED = JSON.stringify(EXPECTED[0]?.body);

/** A report piped into `report --file -`, as each shell writes it. */
function pipeLine(shell: Shell, config: string): string {
  const command = `swimcoach report --file - --config "${config}"`;
  if (shell === "cmd") {
    return `echo ${PIPED}| ${command}`;
  }
  if (shell === "powershell") {
    return `@'\r\n${PIPED}\r\n'@ | ${command}`;
  }
  return `printf '%s\\n' '${PIPED}' | ${command}`;
}

const shellCases: CliCase[] = [
  {
    id: "CLI-080",
    title: "The contract's examples, typed into a shell, send what they say",
    cites: "cli.md 7: names with spaces in double quotes",
    async run(cli) {
      const examples = [...readFileSync(CONTRACT, "utf8").matchAll(EXAMPLE)].map(
        ([, line]) => line,
      );
      assert.equal(examples.length, EXPECTED.length, "The examples in contract/cli.md section 7");
      await eachSeries(shells(), async (shell) => {
        await eachSeries(EXPECTED, async ({ path, body }, index) => {
          const stub = await cli.stub();
          const line = `${examples[index]} --config "${stub.config}"`;
          expectSuccess(await cli.type(shell, line), body.milestone);
          assert.deepEqual(expectRequests(stub, path, cli.secret), [body], `${shell}: ${line}`);
        });
      });
    },
  },
  {
    id: "CLI-081",
    title: "A report piped into --file - in a shell is sent unchanged",
    cites: "cli.md 2, 7",
    run: (cli) =>
      eachSeries(shells(), async (shell) => {
        const stub = await cli.stub();
        expectSuccess(await cli.type(shell, pipeLine(shell, stub.config)), "T06");
        assert.deepEqual(expectRequests(stub, REPORT_PATH, cli.secret), [JSON.parse(PIPED)]);
      }),
  },
  {
    id: "CLI-082",
    title: "A failure's exit code reaches the shell",
    cites: "cli.md 4, 7",
    run: (cli) =>
      eachSeries(shells(), async (shell) => {
        const run = await cli.type(shell, 'swimcoach stop --project "localswim V2"');
        assert.equal(run.code, 2, `${shell} sees exit 2`);
      }),
  },
];

export { shellCases };
