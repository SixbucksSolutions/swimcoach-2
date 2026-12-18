// The carry-over's proof between two local 1.0 services (2.0's plan, turn 2, S07). RFC 2119 keywords; the capitals
// are load-bearing.
//
//   node tools/carry-over/prove-v1.ts [--v1 <1.0 checkout>]
//
// Starts two of 1.0's local services from a checkout of 1.0 (/home/ubuntu/swimcoach by default), through its
// tools/local-service/run.ts, which this script runs and never reads. The source has the test clock on, so that its
// milestones get histories: trends, asks, finished, silent, stalled, late. The target has it off, as production does,
// so a carry-over that sent the test clock's header would be refused there. It then runs run.ts as Terry's keeper
// would, and checks that the target shows what 2.0 MUST show after the swap. It needs 1.0's checkout and its npm
// packages, so CI cannot run it. Exit 0 when every check passed, 1 when one failed.
import { spawn } from "node:child_process";
import type { ChildProcess } from "node:child_process";
import { readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import process from "node:process";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { readConfig } from "../../shared/config.ts";
import type { CliConfig } from "../../shared/config.ts";
import { REPORT_PATH, STATE_PATH, STOP_PATH, milestoneKey } from "../../shared/contract.ts";
import type { Lanes, Milestone, Report, StateBody } from "../../shared/contract.ts";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const RUN = join(ROOT, "tools/carry-over/run.ts");

const { values } = parseArgs({ options: { v1: { type: "string", default: "/home/ubuntu/swimcoach" } } });
const V1 = resolve(values.v1);

let failures = 0;
function check(ok: boolean, words: string): void {
  process.stdout.write(`${ok ? "PASS" : "FAIL"} ${words}\n`);
  if (!ok) {
    failures += 1;
  }
}

interface V1Service {
  readonly child: ChildProcess;
  readonly path: string;
  readonly config: CliConfig;
}

/** Starts 1.0's local service and resolves once it prints its Ready line. */
function start(testClock: boolean): Promise<V1Service> {
  const child = spawn(process.execPath, ["tools/local-service/run.ts", ...(testClock ? ["--test-clock"] : [])], {
    cwd: V1,
    stdio: ["ignore", "pipe", "pipe"],
  });
  return new Promise((resolveStart, rejectStart) => {
    let out = "";
    let err = "";
    child.stderr.on("data", (chunk: Buffer) => {
      err += chunk.toString("utf8");
    });
    child.stdout.on("data", (chunk: Buffer) => {
      out += chunk.toString("utf8");
      const ready = /^Ready\. Config file: (.+)$/mu.exec(out);
      if (ready?.[1] !== undefined) {
        const path = ready[1].trim();
        const read = readConfig(new Uint8Array(readFileSync(path)));
        if (!read.ok) {
          rejectStart(new Error(`1.0's config file ${path} cannot be used: ${read.problem.kind}`));
          return;
        }
        resolveStart({ child, path, config: read.config });
      }
    });
    child.on("exit", (code) => rejectStart(new Error(`1.0's local service exited ${String(code)}: ${out}${err}`)));
  });
}

async function stopService(service: V1Service): Promise<void> {
  if (service.child.exitCode !== null) {
    return;
  }
  const exited = new Promise((resolveExit) => service.child.once("exit", resolveExit));
  service.child.kill("SIGTERM");
  await exited;
}

async function request(
  service: V1Service,
  method: "GET" | "POST",
  path: string,
  body?: unknown,
  at?: number,
): Promise<{ status: number; json: unknown }> {
  const headers: Record<string, string> = {
    "CF-Access-Client-Id": service.config.access_client_id,
    "CF-Access-Client-Secret": service.config.access_client_secret,
  };
  if (body !== undefined) {
    headers["Content-Type"] = "application/json";
  }
  if (at !== undefined) {
    headers["Swimcoach-Test-Now"] = String(at);
  }
  const response = await fetch(`${service.config.url}${path}`, {
    method,
    headers,
    redirect: "manual",
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  return { status: response.status, json: (await response.json()) as unknown };
}

async function state(service: V1Service): Promise<StateBody> {
  const { status, json } = await request(service, "GET", STATE_PATH);
  if (status !== 200) {
    throw new Error(`GET state answered ${String(status)}: ${JSON.stringify(json)}`);
  }
  return json as StateBody;
}

async function report(service: V1Service, body: Report, at?: number): Promise<void> {
  const { status, json } = await request(service, "POST", REPORT_PATH, body, at);
  if (status !== 200) {
    throw new Error(`A seed report answered ${String(status)}: ${JSON.stringify(json)} for ${JSON.stringify(body)}`);
  }
}

function carry(...argv: string[]): Promise<{ code: number | null; out: string; err: string }> {
  const child = spawn(process.execPath, [RUN, ...argv], { cwd: ROOT, stdio: ["ignore", "pipe", "pipe"] });
  let out = "";
  let err = "";
  child.stdout.on("data", (chunk: Buffer) => {
    out += chunk.toString("utf8");
  });
  child.stderr.on("data", (chunk: Buffer) => {
    err += chunk.toString("utf8");
  });
  return new Promise((resolveRun) => child.on("close", (code) => resolveRun({ code, out, err })));
}

function show(label: string, run: { code: number | null; out: string; err: string }): void {
  process.stdout.write(`\n${label}: exit ${String(run.code)}\n`);
  for (const line of `${run.out}${run.err}`.split("\n").filter((entry) => entry !== "")) {
    process.stdout.write(`  ${line}\n`);
  }
  process.stdout.write("\n");
}

const L = (ready: number, doing: number, terry: number, review: number, done: number): Lanes => ({
  ready_for_work: ready,
  in_progress: doing,
  needs_terry: terry,
  ready_for_review: review,
  completed: done,
});

/** The source's milestones: each a list of [seconds before now, report], oldest first. */
function scenarios(): [number, Report][][] {
  const claude = "claude" as const;
  const codex = "codex" as const;
  const steady: [number, Report][] = [];
  for (let step = 0; step <= 10; step += 1) {
    steady.push([
      150 * 60 - step * 900 + 60,
      {
        agent: claude,
        project: "Carry Alpha",
        milestone: "T01",
        active_hours: 0.25 * step,
        cap_hours: 8,
        lanes: L(10 - step, 1, 0, 1, step),
      },
    ]);
  }
  const late: [number, Report][] = [];
  for (let step = 0; step <= 10; step += 1) {
    late.push([
      150 * 60 - step * 900 + 60,
      {
        agent: codex,
        project: "Carry Late",
        milestone: "Q3",
        active_hours: 1 + 0.25 * step,
        cap_hours: 4,
        lanes: L(18 - Math.floor(step / 5), 2, 0, 0, Math.floor(step / 5)),
      },
    ]);
  }
  // Ahead of time, then no lane move for 50 active minutes: stalled, while the call is still on time.
  const stalled: [number, Report][] = [];
  for (let step = 0; step <= 12; step += 1) {
    stalled.push([
      120 * 60 - step * 600 + 60,
      {
        agent: claude,
        project: "Carry Stalled",
        milestone: "Q2",
        active_hours: step / 6,
        cap_hours: 10,
        lanes: L(9 - Math.min(step, 7), 1, 0, 0, Math.min(step, 7)),
      },
    ]);
  }
  const stale: [number, Report][] = [
    [90 * 60, { agent: codex, project: "Carry Stale", milestone: "Q1", active_hours: 1, cap_hours: 4, lanes: L(4, 1, 0, 0, 1) }],
    [40 * 60, { agent: codex, project: "Carry Stale", milestone: "Q1", active_hours: 1.5, cap_hours: 4, lanes: L(3, 1, 0, 1, 1) }],
  ];
  const one = (report: Report, ago = 120): [number, Report][] => [[ago, report]];
  return [
    steady,
    late,
    stalled,
    stale,
    one({ agent: codex, project: "carry alpha", milestone: "t02", active_hours: 2, cap_hours: 5, lanes: L(1, 1, 2, 0, 3) }),
    one({
      agent: claude,
      project: "Carry Beta",
      milestone: "M12",
      active_hours: 1,
      cap_hours: 3,
      lanes: L(1, 0, 1, 1, 2),
      needs_me: "Look at the iPad and say whether the dots sit right.",
    }),
    one({
      agent: codex,
      project: "Carry Beta",
      milestone: "M13",
      active_hours: 1,
      cap_hours: 3,
      lanes: L(1, 0, 1, 1, 2),
      needs_me: "1 ticket in Needs Terry",
    }),
    one({
      agent: claude,
      project: "Carry Done",
      milestone: "T09",
      active_hours: 5.5,
      cap_hours: 6,
      lanes: L(0, 0, 0, 2, 6),
      needs_me: "Mark the epic Completed.",
    }),
    one({ agent: claude, project: "Carry Done", milestone: "T10", active_hours: 7, cap_hours: 6, lanes: L(0, 0, 0, 0, 9) }),
    one({ agent: codex, project: "Carry Small", milestone: "S1", active_hours: 3, cap_hours: 2, lanes: L(1, 0, 0, 0, 1) }),
    one({ agent: codex, project: "Carry Small", milestone: "S2", active_hours: 0.5, cap_hours: 2, lanes: L(0, 1, 0, 0, 0) }),
    one({ agent: claude, project: "Carry Small", milestone: "S3", active_hours: 0.5, cap_hours: 2, lanes: L(1, 1, 0, 0, 0) }, 40 * 60),
    one({ agent: claude, project: "Carry Empty", milestone: "Z0", active_hours: 0, cap_hours: 1, lanes: L(0, 0, 0, 0, 0) }),
    one({
      agent: claude,
      project: `Carry / Ünïcode 🏊 ${"x".repeat(64 - [..."Carry / Ünïcode 🏊 "].length)}`,
      milestone: `🏊${"m".repeat(31)}`,
      active_hours: 167.5,
      cap_hours: 168,
      lanes: L(999, 0, 0, 0, 1),
      needs_me: `Ask 🏊 ${"a".repeat(200 - 6)}`,
    }),
  ];
}

/** What 2.0 MUST show for a milestone after the swap: the source's fields, and a verdict from one fresh report. */
function expectedVerdict(source: Milestone): { color: string; reason: string } {
  if (source.total > 0 && source.finished === source.total) {
    return { color: "done", reason: "done" };
  }
  if (source.needs_me !== null) {
    return { color: "red", reason: "needs_terry" };
  }
  if (source.mode === "count_and_time") {
    return source.active_hours > source.cap_hours
      ? { color: "yellow", reason: "over_budget" }
      : { color: "green", reason: "under_budget" };
  }
  return { color: "gray", reason: "too_early" };
}

const CARRIED = ["project", "milestone", "agent", "active_hours", "cap_hours", "lanes", "needs_me", "finished", "total", "mode"] as const;

/** Checks a carried board against the source's, and prints the table of verdicts before and after. */
function compare(label: string, after: StateBody, to: StateBody, carriedAt: number): void {
  check(to.milestones.length === after.milestones.length, `${label}: the target holds every milestone (${String(to.milestones.length)})`);
  check(to.feed === "live", `${label}: the target's feed is live (${to.feed})`);
  check(
    to.last_report_at !== null && to.last_report_at >= carriedAt,
    `${label}: the target's last_report_at is the carry-over's time (${String(to.last_report_at)})`,
  );
  process.stdout.write(`\n${label}:\n\n| Milestone | 1.0 before | 2.0 after, as it MUST be | Asks |\n| --- | --- | --- | --- |\n`);
  for (const was of after.milestones) {
    const name = `${was.project} ${was.milestone}`;
    const now2 = to.milestones.find((entry) => milestoneKey(entry.project, entry.milestone) === milestoneKey(was.project, was.milestone));
    if (now2 === undefined) {
      check(false, `${label}: ${name} arrived`);
      continue;
    }
    for (const field of CARRIED) {
      check(JSON.stringify(now2[field]) === JSON.stringify(was[field]), `${label}: ${name}: ${field} is ${JSON.stringify(was[field])}`);
    }
    for (const metric of ["work", "clock", "rtr"] as const) {
      check(
        JSON.stringify(now2.metrics[metric]) === JSON.stringify(was.metrics[metric]),
        `${label}: ${name}: metrics.${metric} is ${JSON.stringify(was.metrics[metric])}`,
      );
    }
    const expected = expectedVerdict(was);
    check(
      now2.color === expected.color && now2.reason === expected.reason,
      `${label}: ${name}: ${now2.color}/${now2.reason}, as 2.0 MUST show after the swap`,
    );
    check(
      now2.first_report_at === now2.updated_at &&
        now2.last_move_at === now2.updated_at &&
        now2.updated_at >= carriedAt &&
        now2.active_minutes_since_move === 0 &&
        !now2.stale &&
        !now2.stalled &&
        now2.metrics.trend === null &&
        now2.spark.length <= 1,
      `${label}: ${name}: its history, staleness and stall start again at the carry-over`,
    );
    const short = name.length > 40 ? `${name.slice(0, 37)}...` : name;
    const ask = was.needs_me === null ? "None" : was.needs_me === now2.needs_me ? "Same" : "DIFFERENT";
    process.stdout.write(`| ${short} | ${was.color}/${was.reason} | ${now2.color}/${now2.reason} | ${ask} |\n`);
  }
  process.stdout.write("\n");
  check(
    after.milestones.filter((entry) => entry.needs_me !== null).length === to.milestones.filter((entry) => entry.needs_me !== null).length,
    `${label}: every ask arrived`,
  );
  check(
    after.milestones.filter((entry) => entry.color === "done").length === to.milestones.filter((entry) => entry.color === "done").length,
    `${label}: every finished milestone arrived finished`,
  );
  check(
    JSON.stringify(after.milestones.map((entry) => `${entry.project} ${entry.milestone}`)) ===
      JSON.stringify(to.milestones.map((entry) => `${entry.project} ${entry.milestone}`)),
    `${label}: the target lists them in the source's order`,
  );
}

/** How many milestones the source holds. */
const SEEDED = 14;

async function prove(source: V1Service, target: V1Service, second: V1Service): Promise<void> {
  process.stdout.write(
    `Source: 1.0 at ${source.config.url}, test clock on. Target: 1.0 at ${target.config.url}, test clock off. ` +
      `Hop 2's target: 1.0 at ${second.config.url}, test clock off.\n`,
  );
  const now = Math.floor(Date.now() / 1000);
  for (const history of scenarios()) {
    for (const [ago, body] of history) {
      await report(source, body, now - ago);
    }
  }
  const from = await state(source);
  check(from.milestones.length === SEEDED, `The source holds ${String(SEEDED)} milestones (${String(from.milestones.length)})`);
  check(
    from.milestones.some((entry) => entry.mode === "count_and_time" && entry.reason === "silent"),
    "The source shows a silent card in count_and_time mode",
  );
  const verdicts = new Set(from.milestones.map((entry) => entry.reason));
  for (const reason of ["done", "needs_terry", "silent", "stalled", "running_late", "on_time", "over_budget", "under_budget"]) {
    check(verdicts.has(reason as Milestone["reason"]), `The source shows a ${reason} card`);
  }

  const dry = await carry("--from", source.path, "--to", target.path, "--dry-run");
  show("Dry run", dry);
  check(dry.code === 0, "The dry run exits 0");
  check((await state(target)).milestones.length === 0, "The dry run sent nothing: the target is still empty");

  const carriedAt = Math.floor(Date.now() / 1000);
  const real = await carry("--from", source.path, "--to", target.path);
  show("Carry-over", real);
  check(real.code === 0, "The carry-over exits 0");
  check(
    real.out.split("\n").filter((line) => line.startsWith("Sent ")).length === SEEDED,
    `It says it sent ${String(SEEDED)} reports, one per milestone`,
  );

  const to = await state(target);
  const after = await state(source);
  compare("One hop", after, to, carriedAt);

  // Turn 8 carries in two hops (README.md, "At the swap"): from production's 1.0 to a local 1.0 before the deploy,
  // then from that local service to 2.0 after it. The target above is that local service.
  const hopStart = Math.floor(Date.now() / 1000);
  const hop2 = await carry("--from", target.path, "--to", second.path);
  show("Hop 2, from the local service to the third", hop2);
  check(hop2.code === 0, "Hop 2 exits 0");
  check(
    hop2.out.split("\n").filter((line) => line.startsWith("Sent ")).length === SEEDED,
    `Hop 2 says it sent ${String(SEEDED)} reports`,
  );
  const two = await state(second);
  compare("Two hops", after, two, hopStart);
  for (const one of to.milestones) {
    const twice = two.milestones.find((entry) => milestoneKey(entry.project, entry.milestone) === milestoneKey(one.project, one.milestone));
    check(
      twice !== undefined &&
        CARRIED.every((field) => JSON.stringify(twice[field]) === JSON.stringify(one[field])) &&
        twice.color === one.color &&
        twice.reason === one.reason,
      `${one.project} ${one.milestone}: two hops give the same fields and verdict as one`,
    );
  }

  const again = await carry("--from", source.path, "--to", target.path);
  show("Again, without --skip-existing", again);
  check(again.code === 1, "A second run is refused, exit 1");
  check(!again.out.includes("Sending ") && again.err.startsWith(`Refused: the target already holds ${String(SEEDED)} milestones`), "It says it sent nothing");
  const unchanged = await state(target);
  check(
    JSON.stringify(unchanged.milestones.map((entry) => entry.updated_at)) === JSON.stringify(to.milestones.map((entry) => entry.updated_at)),
    "The target is unchanged",
  );

  // An agent reports to 2.0 after the swap, and one milestone is missing from the target.
  const newer: Report = { agent: "claude", project: "CARRY ALPHA", milestone: "t01", active_hours: 2.75, cap_hours: 8, lanes: L(0, 1, 0, 1, 11) };
  await report(target, newer);
  const stopped = await request(target, "POST", STOP_PATH, { project: "Carry Beta", milestone: "M12" });
  check(stopped.status === 200, "Carry Beta M12 stopped on the target");
  const skip = await carry("--from", source.path, "--to", target.path, "--skip-existing");
  show("With --skip-existing", skip);
  check(skip.code === 0, "With --skip-existing it exits 0");
  check(
    skip.out.split("\n").filter((line) => line.startsWith("Sent ")).length === 1 && skip.out.includes(` of ${String(SEEDED)}: {"agent":"claude","project":"Carry Beta","milestone":"M12"`),
    "It sent only Carry Beta M12",
  );
  const last = await state(target);
  const alpha = last.milestones.find((entry) => milestoneKey(entry.project, entry.milestone) === milestoneKey("Carry Alpha", "T01"));
  check(alpha?.project === "CARRY ALPHA" && alpha.active_hours === 2.75, "The agent's newer report of Carry Alpha T01 was kept");
  check(last.milestones.length === SEEDED, `The target holds all ${String(SEEDED)} again`);
}

const services: V1Service[] = [];
try {
  for (const testClock of [true, false, false]) {
    services.push(await start(testClock));
  }
  const [source, target, second] = services as [V1Service, V1Service, V1Service];
  await prove(source, target, second);
} catch (error) {
  check(false, `The proof ran to its end: ${error instanceof Error ? error.message : String(error)}`);
} finally {
  for (const service of services) {
    await stopService(service);
  }
}
process.stdout.write(failures === 0 ? "\nEvery check passed.\n" : `\n${String(failures)} checks failed.\n`);
process.exitCode = failures === 0 ? 0 : 1;
