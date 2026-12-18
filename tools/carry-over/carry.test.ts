// The carry-over's own tests (docs/design.md, section 4.4): node:test between two stand-in services, each a small
// HTTP server on 127.0.0.1 that answers the state and takes reports as api.md says, with a token of its own.
import assert from "node:assert/strict";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import type { IncomingHttpHeaders, Server } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, describe, it } from "node:test";
import { REPORT_PATH, STATE_PATH, milestoneKey, needsMeSentence } from "../../shared/contract.ts";
import type { Lanes, Report } from "../../shared/contract.ts";
import { EXIT_FAILED, EXIT_OK, EXIT_USAGE, TIMEOUT_MS, readMilestones, reportOf, runCarry } from "./carry.ts";
import type { Carried } from "./carry.ts";

interface Seen {
  readonly method: string;
  readonly url: string;
  readonly headers: IncomingHttpHeaders;
  readonly body: string;
}

/** A stand-in service: a board of milestones kept as the last report of each, and every request it saw. */
class StandIn {
  readonly seen: Seen[] = [];
  readonly board = new Map<string, Report>();
  /** When set, a report gets this answer instead. */
  refuse: { readonly status: number; readonly body: unknown } | null = null;
  /** Called before each state answer, so a test can play an agent reporting during the run. */
  onState: (() => void) | null = null;
  /** When set, every answer is this status with an empty body. */
  status: number | null = null;
  /** When set, no request is ever answered. */
  hang = false;
  /** When set, a report's answer starts and its body never ends. */
  stallReport = false;
  url = "";
  readonly id: string;
  readonly secret: string;
  private readonly server: Server;

  constructor(id: string, secret: string) {
    this.id = id;
    this.secret = secret;
    this.server = createServer((request, response) => {
      const chunks: Buffer[] = [];
      request.on("data", (chunk: Buffer) => chunks.push(chunk));
      request.on("end", () => {
        const body = Buffer.concat(chunks).toString("utf8");
        this.seen.push({ method: request.method ?? "", url: request.url ?? "", headers: request.headers, body });
        if (this.hang) {
          return;
        }
        if (this.status !== null) {
          response.writeHead(this.status);
          response.end();
          return;
        }
        const send = (status: number, json: unknown): void => {
          response.writeHead(status, { "Content-Type": "application/json" });
          response.end(JSON.stringify(json));
        };
        if (request.headers["cf-access-client-id"] !== this.id || request.headers["cf-access-client-secret"] !== this.secret) {
          send(403, { forbidden: true });
          return;
        }
        if (request.headers["swimcoach-test-now"] !== undefined) {
          send(400, { ok: false, error: "test_clock_disabled", message: "The test clock is off." });
          return;
        }
        if (request.method === "GET" && request.url === STATE_PATH) {
          this.onState?.();
          send(200, this.state());
          return;
        }
        if (request.method === "POST" && request.url === REPORT_PATH) {
          if (this.stallReport) {
            response.writeHead(200, { "Content-Type": "application/json" });
            response.write('{"ok": true, ');
            return;
          }
          if (this.refuse !== null) {
            send(this.refuse.status, this.refuse.body);
            return;
          }
          const report = JSON.parse(body) as Report;
          const key = milestoneKey(report.project, report.milestone);
          const added = !this.board.has(key);
          this.board.set(key, report);
          send(200, {
            ok: true,
            project: report.project,
            milestone: report.milestone,
            received_at: 1800000000,
            added,
            sample: "stored",
          });
          return;
        }
        send(404, { ok: false, error: "not_found", message: "No such path." });
      });
    });
  }

  /** The state body's milestones, with needs_me as api.md 6.4 gives it, and fields no report carries. */
  state(): unknown {
    const milestones = [...this.board.values()].map((report) => ({
      ...report,
      needs_me: report.needs_me ?? needsMeSentence(report.lanes.needs_terry),
      first_report_at: 1800000000,
      updated_at: 1800000000,
      color: "green",
      spark: [[1800000000, 1]],
    }));
    return { now: 1800000000, last_report_at: null, feed: "live", milestones };
  }

  async listen(): Promise<void> {
    await new Promise<void>((resolve) => this.server.listen(0, "127.0.0.1", resolve));
    this.url = `http://127.0.0.1:${String((this.server.address() as AddressInfo).port)}`;
  }

  async close(): Promise<void> {
    this.server.closeAllConnections();
    await new Promise<void>((resolve) => this.server.close(() => resolve()));
  }

  reset(): void {
    this.seen.length = 0;
    this.board.clear();
    this.refuse = null;
    this.onState = null;
    this.status = null;
    this.hang = false;
    this.stallReport = false;
  }
}

const lanes = (ready: number, doing: number, terry: number, review: number, done: number): Lanes => ({
  ready_for_work: ready,
  in_progress: doing,
  needs_terry: terry,
  ready_for_review: review,
  completed: done,
});

const SEED: readonly Report[] = [
  { agent: "claude", project: "FGA", milestone: "T04", active_hours: 3.25, cap_hours: 8, lanes: lanes(2, 1, 0, 1, 4) },
  {
    agent: "codex",
    project: "localswim V2",
    milestone: "M12",
    active_hours: 1,
    cap_hours: 4,
    lanes: lanes(0, 1, 2, 0, 3),
  },
  {
    agent: "claude",
    project: "Ask / Ünïcode 🏊",
    milestone: "S1",
    active_hours: 0.5,
    cap_hours: 2,
    lanes: lanes(0, 0, 1, 0, 0),
    needs_me: "Look at the iPad and say whether the dots sit right.",
  },
  {
    agent: "codex",
    project: "Echo",
    milestone: "E1",
    active_hours: 2,
    cap_hours: 2,
    lanes: lanes(0, 0, 1, 0, 2),
    needs_me: "1 ticket in Needs Terry",
  },
  {
    agent: "claude",
    project: "Done",
    milestone: "D9",
    active_hours: 6,
    cap_hours: 6,
    lanes: lanes(0, 0, 0, 0, 5),
    needs_me: "Mark the epic Completed.",
  },
];

describe("the carry-over between two stand-in services", () => {
  const from = new StandIn("from-id", "from-secret-value");
  const to = new StandIn("to-id", "to-secret-value");
  let folder = "";
  let fromConfig = "";
  let toConfig = "";

  before(async () => {
    await from.listen();
    await to.listen();
    folder = mkdtempSync(join(tmpdir(), "carry-test-"));
    fromConfig = join(folder, "from.json");
    toConfig = join(folder, "to.json");
    writeFileSync(
      fromConfig,
      JSON.stringify({ url: `${from.url}/`, access_client_id: from.id, access_client_secret: from.secret }),
    );
    writeFileSync(toConfig, JSON.stringify({ url: to.url, access_client_id: to.id, access_client_secret: to.secret }));
  });

  after(async () => {
    await from.close();
    await to.close();
    rmSync(folder, { recursive: true, force: true });
  });

  function seed(): void {
    from.reset();
    to.reset();
    for (const report of SEED) {
      from.board.set(milestoneKey(report.project, report.milestone), report);
    }
  }

  /** Every timeout the carry-over asked for, and the signal each run's requests get. */
  const timeouts: number[] = [];
  let signal = (ms: number): AbortSignal => AbortSignal.timeout(ms);

  async function run(...argv: string[]): Promise<{ code: number; out: string; err: string }> {
    let out = "";
    let err = "";
    const code = await runCarry({
      argv,
      stdout: (text) => {
        out += text;
      },
      stderr: (text) => {
        err += text;
      },
      readFile: async (path) => {
        const { readFile } = await import("node:fs/promises");
        return new Uint8Array(await readFile(path));
      },
      fetch: globalThis.fetch,
      timeout: (ms) => {
        timeouts.push(ms);
        return signal(ms);
      },
    });
    return { code, out, err };
  }

  it("sends every milestone, as the agent last sent it, and says exactly what it sent", async () => {
    seed();
    const { code, out, err } = await run("--from", fromConfig, "--to", toConfig);
    assert.equal(err, "");
    assert.equal(code, EXIT_OK);
    assert.equal(to.board.size, SEED.length);
    for (const report of SEED) {
      const sent = to.board.get(milestoneKey(report.project, report.milestone));
      const expected: Report =
        report.needs_me === needsMeSentence(report.lanes.needs_terry)
          ? (({ needs_me: _dropped, ...rest }) => rest)(report)
          : report;
      assert.deepEqual(sent, expected);
      assert.ok(out.includes(JSON.stringify(expected)), `The output shows ${report.project}'s body`);
    }
    assert.deepEqual(
      (to.state() as { milestones: { needs_me: string | null }[] }).milestones.map((entry) => entry.needs_me),
      (from.state() as { milestones: { needs_me: string | null }[] }).milestones.map((entry) => entry.needs_me),
      "Every ask arrives as the source shows it",
    );
    assert.match(out, /^From: http:\/\/127\.0\.0\.1:\d+ \(.*from\.json\), 5 milestones\.$/mu);
    assert.match(out, /^To: http:\/\/127\.0\.0\.1:\d+ \(.*to\.json\), 0 milestones\.$/mu);
    assert.match(out, /^Done: 5 reports sent to http:\/\/127\.0\.0\.1:\d+, 0 skipped\.$/mu);
    for (const line of out.split("\n").filter((entry) => entry !== "")) {
      assert.match(line, /^[A-Z]/u, `A line starts with a capital: ${line}`);
    }
  });

  it("sends each token only to its own url, sends no test clock, and prints no secret", async () => {
    seed();
    const { code, out, err } = await run("--from", fromConfig, "--to", toConfig);
    assert.equal(code, EXIT_OK);
    assert.ok(from.seen.length > 0 && to.seen.length > 0);
    for (const seen of from.seen) {
      assert.equal(seen.headers["cf-access-client-secret"], from.secret);
      assert.equal(seen.method, "GET");
    }
    for (const seen of to.seen) {
      assert.equal(seen.headers["cf-access-client-secret"], to.secret);
    }
    for (const seen of [...from.seen, ...to.seen]) {
      assert.equal(seen.headers["swimcoach-test-now"], undefined);
    }
    for (const seen of to.seen.filter((entry) => entry.method === "POST")) {
      assert.equal(seen.headers["content-type"], "application/json");
    }
    assert.ok(!(out + err).includes(from.secret) && !(out + err).includes(to.secret));
  });

  it("refuses a target that already holds a milestone, and sends nothing", async () => {
    seed();
    to.board.set(milestoneKey("FGA", "T04"), { ...SEED[0]!, active_hours: 4 });
    const { code, err } = await run("--from", fromConfig, "--to", toConfig);
    assert.equal(code, EXIT_FAILED);
    assert.match(err, /^Refused: the target already holds 1 milestone, and nothing was sent\.$/mu);
    assert.match(err, /^Held by the target: "FGA T04"\.$/mu);
    assert.equal(to.seen.filter((entry) => entry.method === "POST").length, 0);
    assert.equal(to.board.size, 1);
  });

  it("with --skip-existing, sends the rest and keeps what the target holds, whatever its case", async () => {
    seed();
    const newer: Report = { ...SEED[0]!, project: "fga", milestone: "t04", active_hours: 4 };
    to.board.set(milestoneKey("fga", "t04"), newer);
    const { code, out } = await run("--from", fromConfig, "--to", toConfig, "--skip-existing");
    assert.equal(code, EXIT_OK);
    assert.equal(to.board.size, SEED.length);
    assert.deepEqual(to.board.get(milestoneKey("FGA", "T04")), newer);
    assert.match(out, /^Skipped 1 of 5: "FGA T04", which the target already holds\.$/mu);
    assert.match(out, /^Done: 4 reports sent to .*, 1 skipped\.$/mu);
  });

  it("keeps a report that reaches the target while it runs, whatever its case", async () => {
    seed();
    const late: Report = { ...SEED[4]!, project: "DONE", milestone: "d9", active_hours: 7 };
    let reads = 0;
    to.onState = () => {
      reads += 1;
      if (reads === 3) {
        to.board.set(milestoneKey(late.project, late.milestone), late);
      }
    };
    const { code, out } = await run("--from", fromConfig, "--to", toConfig);
    assert.equal(code, EXIT_OK);
    assert.deepEqual(to.board.get(milestoneKey(late.project, late.milestone)), late);
    assert.match(out, /^Skipped \d of 5: "Done D9", which reached the target while this ran\.$/mu);
  });

  it("with --dry-run, shows every body and sends nothing", async () => {
    seed();
    const { code, out } = await run("--from", fromConfig, "--to", toConfig, "--dry-run");
    assert.equal(code, EXIT_OK);
    assert.equal(to.seen.filter((entry) => entry.method === "POST").length, 0);
    assert.equal(to.board.size, 0);
    assert.equal(out.split("\n").filter((line) => line.startsWith("Would send ")).length, SEED.length);
    assert.match(out, /^Dry run: 5 reports would be sent, 0 skipped, nothing sent\.$/mu);
  });

  it("stops at the first report the target refuses, and says what it sent", async () => {
    seed();
    let posts = 0;
    to.onState = () => {
      if (posts === 2) {
        to.refuse = {
          status: 400,
          body: {
            ok: false,
            error: "invalid_report",
            message: "The report is not valid.",
            problems: [{ path: "/project", message: "Project is too long." }],
          },
        };
      }
    };
    const originalSet = to.board.set.bind(to.board);
    to.board.set = (key, value) => {
      posts += 1;
      return originalSet(key, value);
    };
    const { code, out, err } = await run("--from", fromConfig, "--to", toConfig).finally(() => {
      to.board.set = originalSet;
    });
    assert.equal(code, EXIT_FAILED);
    assert.equal(out.split("\n").filter((line) => line.startsWith("Sent ")).length, 2);
    assert.match(err, /^Refused 3 of 5: HTTP 400\. invalid_report: The report is not valid\. \/project: Project/mu);
    assert.match(err, /^Stopped after 2 reports sent and 0 skipped; 2 not tried\.$/mu);
  });

  it("calls a 403 or a redirect an authentication failure, and names the file, not the secret", async () => {
    seed();
    const wrong = join(folder, "wrong.json");
    writeFileSync(wrong, JSON.stringify({ url: to.url, access_client_id: to.id, access_client_secret: "nope" }));
    const refused = await run("--from", fromConfig, "--to", wrong);
    assert.equal(refused.code, EXIT_FAILED);
    assert.match(refused.err, /\(--to\) was refused as unauthenticated \(HTTP 403\)\. Check the token in .*wrong\.json\./u);

    const login = createServer((_request, response) => {
      response.writeHead(302, { Location: "https://team.cloudflareaccess.com/cdn-cgi/access/login" });
      response.end();
    });
    await new Promise<void>((resolve) => login.listen(0, "127.0.0.1", resolve));
    const redirect = join(folder, "redirect.json");
    writeFileSync(
      redirect,
      JSON.stringify({
        url: `http://127.0.0.1:${String((login.address() as AddressInfo).port)}`,
        access_client_id: "a",
        access_client_secret: "b",
      }),
    );
    const redirected = await run("--from", redirect, "--to", toConfig);
    login.close();
    assert.equal(redirected.code, EXIT_FAILED);
    assert.match(redirected.err, /\(--from\) was refused as unauthenticated \(HTTP 302\)/u);
  });

  it("calls a 401 an authentication failure, as Access's own answers are", async () => {
    seed();
    to.status = 401;
    const { code, err } = await run("--from", fromConfig, "--to", toConfig);
    assert.equal(code, EXIT_FAILED);
    assert.match(err, /^GET http:\/\/127\.0\.0\.1:\d+\/api\/2026-12-15\/state \(--to\) was refused as unauthenticated \(HTTP 401\)\./mu);
  });

  it("gives every request 15 seconds, and stops when one runs out", { timeout: 5000 }, async () => {
    seed();
    timeouts.length = 0;
    to.hang = true;
    signal = () => AbortSignal.timeout(50);
    const { code, err } = await run("--from", fromConfig, "--to", toConfig).finally(() => {
      signal = (ms: number) => AbortSignal.timeout(ms);
    });
    assert.equal(TIMEOUT_MS, 15_000);
    assert.deepEqual(timeouts, [TIMEOUT_MS, TIMEOUT_MS], "The source's state and the target's, each with the timeout");
    assert.equal(code, EXIT_FAILED);
    assert.match(err, /^GET http:\/\/127\.0\.0\.1:\d+\/api\/2026-12-15\/state \(--to\) did not complete: /mu);
    assert.equal(to.board.size, 0);
  });

  it("calls a report whose answer stops partway not known, with what was sent, skipped and not tried", { timeout: 5000 }, async () => {
    seed();
    to.stallReport = true;
    signal = () => AbortSignal.timeout(100);
    const { code, out, err } = await run("--from", fromConfig, "--to", toConfig).finally(() => {
      signal = (ms: number) => AbortSignal.timeout(ms);
    });
    assert.equal(code, EXIT_FAILED);
    assert.match(out, /^Sending 1 of 5: /mu);
    assert.match(err, /^POST http:\/\/127\.0\.0\.1:\d+\/api\/2026-12-15\/report \(--to\) did not complete: /mu);
    assert.match(err, /^Whether the target stored report 1 of 5 is not known\.$/mu);
    assert.match(err, /^Stopped after 0 reports sent and 0 skipped; 4 not tried\.$/mu);
  });

  it("refuses two files that name the same service", async () => {
    seed();
    const same = join(folder, "same.json");
    writeFileSync(same, JSON.stringify({ url: `${from.url}//`, access_client_id: "x", access_client_secret: "y" }));
    const { code, err } = await run("--from", fromConfig, "--to", same);
    assert.equal(code, EXIT_USAGE);
    assert.match(err, /^The --from and --to config files name the same service, http:\/\/127\.0\.0\.1:\d+\.$/mu);
    assert.equal(from.seen.length, 0);
  });

  it("words each config problem through readConfig, and a bad command line", async () => {
    seed();
    const cases: [string, string | null, RegExp][] = [
      ["missing.json", null, /It is missing or cannot be read\./u],
      ["array.json", "[]", /It is not a JSON object\./u],
      ["text.json", "url=", /It is not JSON\./u],
      ["ftp.json", JSON.stringify({ url: "ftp://x", access_client_id: "a", access_client_secret: "b" }), /"url" is not/u],
      ["nokey.json", JSON.stringify({ url: "http://x" }), /It has no non-empty string "access_client_id", "access_client_secret"\./u],
    ];
    for (const [name, content, words] of cases) {
      const path = join(folder, name);
      if (content !== null) {
        writeFileSync(path, content);
      }
      const { code, err } = await run("--from", fromConfig, "--to", path);
      assert.equal(code, EXIT_USAGE, name);
      assert.match(err, new RegExp(`^The --to config file .*${name} cannot be used\\. `, "mu"));
      assert.match(err, words);
    }
    assert.equal((await run("--from", fromConfig)).code, EXIT_USAGE);
    assert.equal((await run("--from", fromConfig, "--to", toConfig, "--url", "http://x")).code, EXIT_USAGE);
    assert.equal(from.seen.length, 0);
  });
});

describe("reportOf", () => {
  const base: Carried = {
    agent: "claude",
    project: "P",
    milestone: "M",
    active_hours: 1,
    cap_hours: 2,
    lanes: lanes(1, 0, 2, 0, 0),
    needs_me: null,
  };

  it("leaves out needs_me when it is null or the server's own sentence, and keeps any other", () => {
    assert.equal("needs_me" in reportOf(base), false);
    assert.equal("needs_me" in reportOf({ ...base, needs_me: "2 tickets in Needs Terry" }), false);
    assert.equal(reportOf({ ...base, needs_me: "1 ticket in Needs Terry" }).needs_me, "1 ticket in Needs Terry");
    assert.equal(reportOf({ ...base, needs_me: "Say yes." }).needs_me, "Say yes.");
  });

  it("carries nothing a report cannot", () => {
    const read = readMilestones({
      milestones: [{ ...base, first_report_at: 1, color: "red", metrics: {}, spark: [], lanes: { ...base.lanes, x: 1 } }],
    });
    assert.ok(read.ok);
    const report = reportOf(read.milestones[0]!);
    assert.deepEqual(Object.keys(report), ["agent", "project", "milestone", "active_hours", "cap_hours", "lanes"]);
    assert.deepEqual(Object.keys(report.lanes), [
      "ready_for_work",
      "in_progress",
      "needs_terry",
      "ready_for_review",
      "completed",
    ]);
  });

  it("refuses a body that is not a state body", () => {
    assert.equal(readMilestones([]).ok, false);
    assert.equal(readMilestones({ milestones: [base] }).ok, true);
    assert.equal(readMilestones({ milestones: [{ ...base, project: 1 }] }).ok, false);
    assert.equal(readMilestones({ milestones: [{ ...base, milestone: 1 }] }).ok, false);
    assert.equal(readMilestones({ milestones: [{ ...base, active_hours: "1" }] }).ok, false);
    assert.equal(readMilestones({ milestones: [{ ...base, cap_hours: "2" }] }).ok, false);
    assert.equal(readMilestones({ milestones: [{ ...base, agent: "gpt" }] }).ok, false);
    assert.equal(readMilestones({ milestones: [{ ...base, lanes: { completed: 1 } }] }).ok, false);
    assert.equal(readMilestones({ milestones: [{ ...base, needs_me: 3 }] }).ok, false);
  });
});
