// Exit codes 0, 3, 4, 5 and 7 against a stand-in service (contract/cli.md section 4), the one attempt
// with its 15 s time-out, and the redirect that is never followed. Exit 2 is usage.ts, exit 6 input.ts.
import assert from "node:assert/strict";
import { once } from "node:events";
import { eachSeries } from "../../api/cases/helpers.ts";
import { describeRun, expectFailure, expectSuccess, linesOf } from "../expect.ts";
import { flagsOf, REPORT } from "../flags.ts";
import { type Answer, json, page } from "../stub.ts";
import type { CaseContext, CliCase, Run } from "../types.ts";

const STOP = ["stop", "--project", "FGA", "--milestone", "M13"];
const SEND = ["report", ...flagsOf(REPORT)];
const LOGIN = "https://team.invalid/cdn-cgi/access/login";

/** An error body of the contract's shape (api.md section 8). */
function refusal(status: number, error: string, extra: object = {}): Answer {
  return json(status, { ok: false, error, message: `The stand-in says ${error}.`, ...extra });
}

/** Runs the command against one answer and proves it made exactly one attempt. */
async function answered(cli: CaseContext, args: readonly string[], answer: Answer): Promise<Run> {
  const stub = await cli.stub(answer);
  const run = await cli.run([...args, "--config", stub.config]);
  assert.equal(stub.seen.length, 1, `One attempt by ${describeRun(run)}`);
  return run;
}

const SECONDS = 1000;
/** The time-out as the service sees it: the request's arrival to the closed connection. */
const TIMEOUT_MIN_S = 14;
const TIMEOUT_MAX_S = 18;

/** Sends to a service that never finishes its answer, and proves when the command gave up. */
async function hangs(cli: CaseContext, args: readonly string[], begin: Answer): Promise<void> {
  let waited: Promise<number> | undefined;
  const stub = await cli.stub((seen, response) => {
    const arrived = performance.now();
    waited = once(response, "close").then(() => (performance.now() - arrived) / SECONDS);
    begin(seen, response);
  });
  const run = await cli.run([...args, "--config", stub.config]);
  expectFailure(run, 7);
  assert.equal(stub.seen.length, 1, "One attempt, no retry");
  const seconds = (await waited) ?? 0;
  assert.ok(
    seconds >= TIMEOUT_MIN_S && seconds <= TIMEOUT_MAX_S,
    `The command gave up after ${seconds.toFixed(1)} s, not 15 s`,
  );
}

const PROBLEMS = [
  { path: "/cap_hours", message: "The first stand-in problem." },
  { path: "/lanes", message: "the second stand-in problem, which starts small." },
];

/** JSON a proxy or another service could send with a 4xx: none is the contract's error shape. */
const STRANGERS: readonly unknown[] = [
  {},
  [],
  "Bad request",
  { detail: "Not found" },
  { error: "not_tracked", message: "It lacks ok." },
  { ok: false, message: "It lacks an error." },
  { ok: false, error: 404, message: "Its error is a number." },
  { ok: true, error: "not_tracked", message: "It says ok." },
];

const exitCases: CliCase[] = [
  {
    id: "CLI-001",
    title: "A stop for a milestone that is not tracked exits 3 and prints the server's message",
    cites: "cli.md 3, 4: never 0, so a typo cannot pass for success",
    async run(cli) {
      const run = await answered(cli, STOP, refusal(404, "not_tracked"));
      const lines = expectFailure(run, 3);
      assert.ok(
        lines.some((line) => line.includes("The stand-in says not_tracked.")),
        `The server's message in ${describeRun(run)}`,
      );
    },
  },
  {
    id: "CLI-002",
    title: "One attempt, given up after 15 s, when the server never answers or never finishes",
    cites: "cli.md 4: a 15-second timeout, no retry, exit 7",
    async run(cli) {
      await Promise.all([
        hangs(cli, STOP, () => undefined),
        hangs(cli, SEND, (_seen, response) => {
          response.writeHead(200, { "content-type": "application/json" });
          response.write('{"ok":');
        }),
      ]);
    },
  },
  {
    id: "CLI-003",
    title: "A redirect is not followed, is contacted nowhere, and exits 5",
    cites: "cli.md 4, 6: a redirect is an Access login",
    async run(cli) {
      const target = await cli.stub();
      await eachSeries([301, 302, 303, 307, 308], async (status) => {
        const location = `${target.url}/api/2026-12-15/report`;
        expectFailure(await answered(cli, SEND, page(status, "", { location })), 5);
      });
      const location = `${target.url}/api/2026-12-15/stop`;
      expectFailure(await answered(cli, STOP, page(302, "", { location })), 5);
      assert.equal(target.contacts(), 0, "Nothing reaches the redirect's target");
      // A path on the same service too: a second request there would be a second attempt.
      expectFailure(await answered(cli, SEND, page(302, "", { location: "/login" })), 5);
      expectFailure(await answered(cli, SEND, page(302, "", { location: LOGIN })), 5);
    },
  },
  {
    id: "CLI-004",
    title: "A 401 or a 403 exits 5, and as the contract's JSON its message is printed",
    cites: "cli.md 4: authentication failed; on a server refusal, the server's message",
    async run(cli) {
      await eachSeries([401, 403], async (status) => {
        await eachSeries([SEND, STOP], async (args) => {
          const run = await answered(cli, args, refusal(status, "unauthenticated"));
          assert.ok(
            expectFailure(run, 5).some((line) =>
              line.includes("The stand-in says unauthenticated."),
            ),
            `The server's message in ${describeRun(run)}`,
          );
        });
      });
      const answers = [
        page(401, "<!doctype html><title>Sign in</title>"),
        page(403, "<!doctype html><title>Forbidden</title>"),
      ];
      await eachSeries(answers, async (answer) => {
        expectFailure(await answered(cli, SEND, answer), 5);
        expectFailure(await answered(cli, STOP, answer), 5);
      });
    },
  },
  {
    id: "CLI-005",
    title: "Any other 4xx JSON error exits 4 and prints the server's message",
    cites: "cli.md 4; api.md 8: the status and error codes",
    async run(cli) {
      const refusals: [status: number, error: string, args: string[]][] = [
        [400, "invalid_json", SEND],
        [400, "test_clock_disabled", SEND],
        [404, "not_found", SEND],
        [404, "not_found", STOP],
        [405, "method_not_allowed", STOP],
        [409, "clock_went_backward", SEND],
        [413, "body_too_large", SEND],
        [415, "unsupported_media_type", STOP],
      ];
      await eachSeries(refusals, async ([status, error, args]) => {
        const run = await answered(cli, args, refusal(status, error));
        const lines = expectFailure(run, 4);
        assert.ok(
          lines.some((line) => line.includes(`The stand-in says ${error}.`)),
          `The server's message in ${describeRun(run)}`,
        );
      });
    },
  },
  {
    id: "CLI-006",
    title: "A refusal's problems are all printed, each on its own line that starts with a capital",
    cites: "cli.md 4: the server's message and each problems entry, one sentence per line",
    async run(cli) {
      const told = ["The stand-in says ", ...PROBLEMS.map((problem) => problem.message)];
      const cases: [answer: Answer, args: string[]][] = [
        [refusal(400, "invalid_report", { problems: PROBLEMS }), SEND],
        [refusal(400, "invalid_stop", { problems: PROBLEMS }), STOP],
      ];
      await eachSeries(cases, async ([answer, args]) => {
        const run = await answered(cli, args, answer);
        const lines = expectFailure(run, 4);
        // Only the case of the first letter may change, to start a line with a capital.
        const at = told.map((text) =>
          lines.findIndex((line) => line.toLowerCase().includes(text.toLowerCase())),
        );
        assert.ok(!at.includes(-1), `Every sentence is in ${describeRun(run)}`);
        assert.equal(new Set(at).size, told.length, `One line each in ${describeRun(run)}`);
      });
    },
  },
  {
    id: "CLI-007",
    title: "A 5xx, or an answer that is not the contract's JSON, exits 7 after one attempt",
    cites: "cli.md 4: the server failed; only exit 7 is transient",
    async run(cli) {
      const broken: [answer: Answer, args: string[]][] = [
        [refusal(500, "internal"), SEND],
        [refusal(500, "internal"), STOP],
        [page(502, "<html>Bad gateway</html>"), SEND],
        [page(503, ""), STOP],
        [page(200, "<html>Welcome</html>"), SEND],
        [page(200, "<html>Welcome</html>"), STOP],
        [page(200, ""), SEND],
        [json(200, []), SEND],
        [json(200, {}), STOP],
        [json(200, { ok: true }), SEND],
        [page(404, "<html>Not found</html>"), STOP],
        [page(400, "Bad request"), SEND],
      ];
      await eachSeries(broken, async ([answer, args]) => {
        expectFailure(await answered(cli, args, answer), 7);
      });
    },
  },
  {
    id: "CLI-014",
    title: "A 4xx whose JSON is not the contract's error shape exits 7, never 3 or 4",
    cites: "cli.md 4: an object with ok false and a string error; anything else is not swimcoach's",
    async run(cli) {
      await eachSeries(STRANGERS, async (body) => {
        expectFailure(await answered(cli, SEND, json(400, body)), 7);
        expectFailure(await answered(cli, STOP, json(404, body)), 7);
      });
    },
  },
  {
    id: "CLI-008",
    title: "A connection that is refused, dropped or cut short exits 7 after one attempt",
    cites: "cli.md 4: the server could not be reached",
    async run(cli) {
      const gone = await cli.stub();
      await gone.close();
      expectFailure(await cli.run([...SEND, "--config", gone.config]), 7);
      const dropped = await answered(cli, SEND, (_seen, response) => {
        response.destroy();
      });
      expectFailure(dropped, 7);
      const short = await answered(cli, STOP, (_seen, response) => {
        response.writeHead(200, { "content-type": "application/json", "content-length": "500" });
        response.write('{"ok":true,', () => response.destroy());
      });
      expectFailure(short, 7);
    },
  },
  {
    id: "CLI-009",
    title: "A stored report, a duplicate and a stop exit 0 with one line that names the milestone",
    cites: "cli.md 4: success prints one line on stdout; a duplicate counts",
    async run(cli) {
      const { project, milestone } = REPORT;
      const stored = { ok: true, project, milestone, received_at: 1_794_573_043.5 };
      await eachSeries(["stored", "duplicate", "none"], async (sample) => {
        const answer = json(200, { ...stored, added: sample === "stored", sample });
        expectSuccess(await answered(cli, SEND, answer), milestone);
      });
      const stopped = json(200, { ok: true, project: "FGA", milestone: "M13" });
      const run = await answered(cli, STOP, stopped);
      expectSuccess(run, "M13");
      assert.equal(linesOf(run.stderr).length, 0, "A success reports no error");
    },
  },
];

export { exitCases };
