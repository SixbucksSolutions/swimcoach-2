// The command against the real service, read back over HTTP (contract/cli.md sections 2 to 4, api.md
// sections 4 to 6). This MAY be Terry's own board: every project is "zz acceptance <run>", and no
// report has a card in Needs Terry or an ask, which would sound his iPad.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { findMilestone, type MilestoneState, stateOf } from "../../api/cases/helpers.ts";
import { checkClockFreeWrite } from "../../api/guard.ts";
import { describeRun, expectFailure, expectJson, expectSuccess } from "../expect.ts";
import { flagsOf, type Report } from "../flags.ts";
import type { CaseContext, CliCase, Run } from "../types.ts";

function reportFor(cli: CaseContext, milestone: string, extra: Partial<Report> = {}): Report {
  return {
    agent: "claude",
    project: cli.service.api.project(),
    milestone,
    active_hours: 1.85,
    cap_hours: 4,
    lanes: {
      ready_for_work: 2,
      in_progress: 1,
      needs_terry: 0,
      ready_for_review: 6,
      completed: 5,
    },
    ...extra,
  };
}

/** Sends a report to the real service with flags, after the check every suite's write passes. */
function send(cli: CaseContext, report: Report, ...more: readonly string[]): Promise<Run> {
  checkClockFreeWrite({ body: report });
  return cli.run(["report", ...flagsOf(report), "--config", cli.service.config, ...more]);
}

function stop(cli: CaseContext, milestone: string, ...more: readonly string[]): Promise<Run> {
  const project = cli.service.api.project();
  const { config } = cli.service;
  return cli.run(["stop", "-p", project, "-m", milestone, "-c", config, ...more]);
}

/** The milestone as the board lists it, or undefined. */
async function onBoard(cli: CaseContext, milestone: string): Promise<MilestoneState | undefined> {
  const { api } = cli.service;
  return findMilestone(await stateOf(api), api.project(), milestone);
}

/** Proves that the board holds exactly what the report said. */
async function expectOnBoard(cli: CaseContext, report: Report): Promise<void> {
  const entry = await onBoard(cli, report.milestone);
  assert.ok(entry !== undefined, `${report.milestone} is on the board`);
  const { agent, project, milestone, active_hours, cap_hours, lanes, needs_me } = entry;
  const listed = { agent, project, milestone, active_hours, cap_hours, lanes, needs_me };
  assert.deepEqual(listed, { ...report, needs_me: report.needs_me ?? null });
}

const serviceCases: CliCase[] = [
  {
    id: "CLI-070",
    title: "A report lands on the real board, the next one replaces it, and stop removes it",
    cites: "cli.md 2, 3; coverage.md C28",
    async run(cli) {
      const milestone = `Gr${String.fromCharCode(0xf6, 0xdf)}e 1/2`;
      const first = reportFor(cli, milestone);
      expectSuccess(await send(cli, first), milestone);
      await expectOnBoard(cli, first);
      const lanes = { ...first.lanes, in_progress: 0, completed: 6 };
      const second = { ...first, agent: "codex", active_hours: 2.1, cap_hours: 4.5, lanes };
      expectSuccess(await send(cli, second), milestone);
      await expectOnBoard(cli, second);
      expectSuccess(await stop(cli, milestone), milestone);
      assert.equal(await onBoard(cli, milestone), undefined, "Stopped");
    },
  },
  {
    id: "CLI-071",
    title: "The same report twice exits 0 twice, and the second is a duplicate",
    cites: "cli.md 4: a duplicate counts; api.md 4.4",
    async run(cli) {
      const { api } = cli.service;
      const report = reportFor(cli, "duplicate");
      const first = expectJson(await send(cli, report, "--json"));
      const second = expectJson(await send(cli, report, "--json"));
      for (const body of [first, second]) {
        api.expectSchema("report.schema.json#/$defs/reportResponse", body);
      }
      assert.deepEqual([first.added, first.sample], [true, "stored"], "The first report");
      assert.deepEqual([second.added, second.sample], [false, "duplicate"], "The second report");
      const stopped = expectJson(await stop(cli, "duplicate", "--json"));
      api.expectSchema("report.schema.json#/$defs/stopResponse", stopped);
    },
  },
  {
    id: "CLI-072",
    title: "A mistyped stop exits 3 and leaves the card, and a second stop exits 3",
    cites: "cli.md 3, 4",
    async run(cli) {
      expectSuccess(await send(cli, reportFor(cli, "typo")), "typo");
      expectFailure(await stop(cli, "tpyo"), 3);
      assert.ok((await onBoard(cli, "typo")) !== undefined, "The real card is still there");
      expectSuccess(await stop(cli, "typo"), "typo");
      expectFailure(await stop(cli, "typo"), 3);
    },
  },
  {
    id: "CLI-073",
    title: "--dry-run changes nothing on the real board",
    cites: "cli.md 1",
    async run(cli) {
      const { needs_me: _none, ...report } = reportFor(cli, "dry run");
      assert.deepEqual(expectJson(await send(cli, report, "--dry-run")), report);
      assert.equal(await onBoard(cli, "dry run"), undefined, "Nothing landed");
    },
  },
  {
    id: "CLI-074",
    title: "A wrong secret exits 5, and nothing lands",
    cites: "cli.md 4; api.md 2",
    async run(cli) {
      const { url } = cli.service;
      const config = await cli.write("wrong secret.json", cli.keys(url));
      const report = reportFor(cli, "wrong secret");
      const run = await cli.run(["report", ...flagsOf(report), "--config", config]);
      expectFailure(run, 5);
      assert.equal(await onBoard(cli, "wrong secret"), undefined, "Nothing landed");
    },
  },
  {
    id: "CLI-075",
    title: "The real service's own refusal exits 4 with its message",
    cites: "cli.md 4, 6: POST <url>/api/...; api.md 3: any other path is 404 not_found",
    localOnly: "It would copy a real token into a temporary file.",
    async run(cli) {
      const { config, api } = cli.service;
      const keys = JSON.parse(await readFile(config, "utf8")) as { url: string };
      const elsewhere = { ...keys, url: `${keys.url}/nowhere` };
      const path = await cli.write("elsewhere.json", elsewhere);
      const run = await cli.run(["stop", "-p", api.project(), "-m", "refused", "-c", path]);
      const reply = await api.request("POST", "/nowhere/api/2026-12-15/stop", { body: {} });
      const { message } = reply.body as { message: string };
      assert.equal(reply.status, 404, "The service refuses the path");
      assert.ok(
        expectFailure(run, 4).some((line) => line.includes(message)),
        `"${message}" in ${describeRun(run)}`,
      );
    },
  },
];

export { serviceCases };
