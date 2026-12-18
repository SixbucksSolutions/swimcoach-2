// The store inside a real Durable Object: Wrangler's local runtime runs durable-proof/worker.ts, whose class Board is
// declared through `exports` with SQLite storage and no migrations, as the repository's wrangler.jsonc declares it.
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, describe, test } from "node:test";
import type { Report, StateBody } from "../../shared/contract.ts";
import type { TrackedMilestone } from "../records.ts";
import type { ProofCall, Stored } from "./durable-proof/worker.ts";
import { V1_T0 } from "./version-1.test-support.ts";

process.env.WRANGLER_SEND_METRICS = "false";
const { unstable_startWorker } = await import("wrangler");

type ProofWorker = Awaited<ReturnType<typeof unstable_startWorker>>;

const CONFIG = join(import.meta.dirname, "durable-proof", "wrangler.jsonc");
const T0 = 1_794_573_043.25;
const V1_OBJECT = "swimcoach-store-proof-v1";
/** An object that only holds a planted version-1 board, never opened, to compare the real Board's with. */
const V1_REFERENCE = "swimcoach-store-proof-v1-reference";

const REPORT: Report = {
  agent: "codex",
  project: "FGA",
  milestone: "M12",
  active_hours: 2.5,
  cap_hours: 8,
  lanes: { ready_for_work: 3, in_progress: 1, needs_terry: 1, ready_for_review: 1, completed: 2 },
  needs_me: "Approve the demo",
};

async function start(persist: string): Promise<ProofWorker> {
  const worker = await unstable_startWorker({
    config: CONFIG,
    dev: { server: { hostname: "127.0.0.1", port: 0 }, inspector: false, persist, logLevel: "warn" },
  });
  await worker.ready;
  return worker;
}

async function call(worker: ProofWorker, body: ProofCall): Promise<unknown> {
  const response = await worker.fetch("http://127.0.0.1/", { method: "POST", body: JSON.stringify(body) });
  assert.equal(response.status, 200, await response.clone().text());
  return response.json();
}

describe("The store in a Durable Object declared through exports, with no migration", () => {
  const persist = mkdtempSync(join(tmpdir(), "swimcoach-store-"));
  let worker: ProofWorker | undefined;

  before(async () => {
    worker = await start(persist);
  });

  after(async () => {
    await worker?.dispose();
    rmSync(persist, { recursive: true, force: true });
  });

  function running(): ProofWorker {
    assert.ok(worker !== undefined);
    return worker;
  }

  test("A new object makes its own tables", async () => {
    const tables = (await call(running(), { method: "tables" })) as string[];
    assert.ok(tables.includes("sc2_milestones") && tables.includes("sc2_samples"), tables.join(", "));
    assert.ok(!tables.includes("milestones") && !tables.includes("samples"), tables.join(", "));
    assert.deepEqual(await call(running(), { method: "read" }), []);
  });

  test("A report, a duplicate, a step back in time, a stop and a clean-up", async () => {
    const proof = running();
    assert.deepEqual(await call(proof, { method: "report", report: REPORT, at: T0 }), {
      kind: "stored",
      project: "FGA",
      milestone: "M12",
      received_at: T0,
      added: true,
      sample: "stored",
    });
    const again = (await call(proof, {
      method: "report",
      report: { ...REPORT, project: "fga" },
      at: T0 + 30,
    })) as { readonly sample: string; readonly added: boolean };
    assert.equal(again.sample, "duplicate");
    assert.equal(again.added, false);
    assert.deepEqual(await call(proof, { method: "report", report: REPORT, at: T0 + 29 }), {
      kind: "clock_went_backward",
    });
    await call(proof, { method: "report", report: { ...REPORT, milestone: "Gone" }, at: T0 });
    assert.deepEqual(await call(proof, { method: "stop", request: { project: "FGA", milestone: "GONE" } }), {
      kind: "stopped",
      project: "FGA",
      milestone: "Gone",
    });
    assert.deepEqual(await call(proof, { method: "stop", request: { project: "FGA", milestone: "Gone" } }), {
      kind: "not_tracked",
    });
    await call(proof, { method: "report", report: { ...REPORT, active_hours: 3 }, at: T0 + 15 * 86_400 });
    assert.equal(await call(proof, { method: "prune", now: T0 + 15 * 86_400 }), 1);

    const board = (await call(proof, { method: "read" })) as TrackedMilestone[];
    assert.equal(board.length, 1);
    const [tracked] = board;
    assert.equal(tracked?.record.project, "FGA");
    assert.equal(tracked?.record.needs_me, "Approve the demo");
    assert.equal(tracked?.record.first_report_at, T0);
    assert.deepEqual(tracked?.samples, [
      { at: T0 + 15 * 86_400, active_hours: 3, finished: 3, total: 8, needs_terry: 1 },
    ]);
  });

  test("A lone surrogate in a name, as 1.0 does it", async () => {
    const proof = running();
    const surrogate = "p x\uD800y";
    const threeFffd = "p x\uFFFD\uFFFD\uFFFDy";
    const sent = (await call(proof, {
      method: "report",
      report: { ...REPORT, project: surrogate, milestone: "Z1", needs_me: "Ask \uDC00 now" },
      at: T0,
    })) as { readonly project: string; readonly added: boolean };
    assert.equal(sent.project, surrogate, "The response echoes the name as sent");
    assert.equal(sent.added, true);
    const duplicate = (await call(proof, {
      method: "report",
      report: { ...REPORT, project: "P X\uD800Y", milestone: "z1", needs_me: "Ask \uDC00 now" },
      at: T0 + 1,
    })) as { readonly sample: string; readonly added: boolean };
    assert.equal(duplicate.added, false);
    assert.equal(duplicate.sample, "duplicate");

    const named = (board: TrackedMilestone[]) =>
      board.filter((tracked) => tracked.record.milestone.toLowerCase() === "z1");
    const alone = named((await call(proof, { method: "read" })) as TrackedMilestone[]);
    assert.equal(alone.length, 1);
    assert.equal(alone[0]?.record.project, "P X\uFFFD\uFFFD\uFFFDY", "Read back with three U+FFFD");
    assert.equal(alone[0]?.record.needs_me, "Ask \uFFFD\uFFFD\uFFFD now");
    assert.deepEqual(alone[0]?.samples, [], "Its samples are found by its key as read back: none");

    await call(proof, { method: "report", report: { ...REPORT, project: threeFffd, milestone: "Z1", active_hours: 7 }, at: T0 });
    const both = named((await call(proof, { method: "read" })) as TrackedMilestone[]);
    assert.equal(both.length, 2, "The two names are two milestones");
    for (const tracked of both) {
      assert.deepEqual(
        tracked.samples.map((sample) => sample.active_hours),
        [7],
      );
    }

    assert.deepEqual(await call(proof, { method: "stop", request: { project: surrogate, milestone: "Z1" } }), {
      kind: "stopped",
      project: "P X\uFFFD\uFFFD\uFFFDY",
      milestone: "z1",
    });
    const left = named((await call(proof, { method: "read" })) as TrackedMilestone[]);
    assert.deepEqual(
      left.map((tracked) => [tracked.record.project, tracked.samples.length]),
      [[threeFffd, 1]],
    );
    const again = (await call(proof, {
      method: "report",
      report: { ...REPORT, project: surrogate, milestone: "Z1" },
      at: T0 + 2,
    })) as { readonly sample: string; readonly added: boolean };
    assert.ok(again.added && again.sample === "stored", "The stop took the surrogate milestone's own samples");
    await call(proof, { method: "stop", request: { project: surrogate, milestone: "Z1" } });
    await call(proof, { method: "stop", request: { project: threeFffd, milestone: "Z1" } });
  });

  test("The adapter's transaction is all or nothing", async () => {
    const proof = running();
    const before = await call(proof, { method: "read" });
    assert.equal(await call(proof, { method: "failPartWay" }), "Part way");
    assert.deepEqual(await call(proof, { method: "read" }), before);
  });

  test("Beside another class's milestones and samples tables, the store works and leaves them as they were", async () => {
    const proof = running();
    const object = "swimcoach-store-proof-foreign";
    assert.equal(await call(proof, { object, method: "plant" }), "Planted");
    const before = (await call(proof, { object, method: "foreign" })) as {
      readonly milestones: unknown[];
      readonly samples: unknown[];
    };
    assert.equal(before.milestones.length, 1);
    assert.equal(before.samples.length, 1);

    assert.deepEqual(await call(proof, { object, method: "read" }), [], "The foreign milestone is not on 2.0's board");
    assert.deepEqual(await call(proof, { object, method: "report", report: REPORT, at: T0 }), {
      kind: "stored",
      project: "FGA",
      milestone: "M12",
      received_at: T0,
      added: true,
      sample: "stored",
    });
    await call(proof, { object, method: "report", report: { ...REPORT, milestone: "Gone" }, at: T0 });
    assert.deepEqual(await call(proof, { object, method: "stop", request: { project: "FGA", milestone: "Gone" } }), {
      kind: "stopped",
      project: "FGA",
      milestone: "Gone",
    });
    await call(proof, { object, method: "report", report: { ...REPORT, active_hours: 3 }, at: T0 + 15 * 86_400 });
    assert.equal(await call(proof, { object, method: "prune", now: T0 + 15 * 86_400 }), 1);
    const board = (await call(proof, { object, method: "read" })) as TrackedMilestone[];
    assert.deepEqual(
      board.map((tracked) => [tracked.record.milestone, tracked.samples.map((sample) => sample.active_hours)]),
      [["M12", [3]]],
    );

    assert.deepEqual(await call(proof, { object, method: "foreign" }), before, "The foreign tables are as they were");
    assert.deepEqual(await call(proof, { object, method: "own" }), [
      "sc2_milestones",
      "sc2_samples",
      "sc2_samples_by_at",
      "sc2_samples_by_key",
      "sc2_schema",
    ]);
  });

  test("A version-1 board holding rows, made before versions, opens unchanged and is never rebuilt", async () => {
    const proof = running();
    const object = V1_OBJECT;
    assert.equal(await call(proof, { object, method: "plantV1" }), "Planted");
    const before = (await call(proof, { object, method: "stored" })) as Stored;
    assert.equal(before.version, 0, "No sc2_schema yet");
    assert.equal(before.milestones.length, 2);
    assert.equal(before.samples.length, 3);

    const board = (await call(proof, { object, method: "read" })) as TrackedMilestone[];
    assert.deepEqual(
      board.map((tracked) => [tracked.record.project, tracked.samples.length]).sort(),
      [
        ["FGA", 2],
        ["Wren", 1],
      ],
    );
    assert.equal(await call(proof, { object, method: "opened" }), 0, "The store opened a board with no version");
    const after = (await call(proof, { object, method: "stored" })) as Stored;
    assert.deepEqual({ ...after, version: 0 }, before, "Its tables, indexes and rows are as they were");
    assert.equal(after.version, 1);
    assert.deepEqual(await call(proof, { object, method: "own" }), [
      "sc2_milestones",
      "sc2_samples",
      "sc2_samples_by_at",
      "sc2_samples_by_key",
      "sc2_schema",
    ]);
  });

  test("The api part's own Board migrates a version-1 board holding rows through its constructor", async () => {
    const proof = running();
    assert.equal(await call(proof, { object: V1_REFERENCE, method: "plantV1" }), "Planted");
    const planted = (await call(proof, { object: V1_REFERENCE, method: "stored" })) as Stored;
    assert.equal(planted.version, 0);

    const real = (await call(proof, { method: "realStored" })) as Stored;
    assert.deepEqual({ ...real, version: 0 }, planted, "Its tables, indexes and rows are as they were planted");
    assert.equal(real.version, 1);
    const state = (await call(proof, { method: "realState", now: V1_T0 + 3600 })) as StateBody;
    assert.deepEqual(
      state.milestones.map((milestone) => [milestone.project, milestone.finished, milestone.total]),
      [
        ["FGA", 3, 8],
        ["Wren", 5, 5],
      ],
    );
  });

  test("The object started again finds its board as it was, and its second open runs no migration", async () => {
    const before = await call(running(), { method: "read" });
    const v1Before = await call(running(), { object: V1_OBJECT, method: "stored" });
    const realBefore = await call(running(), { method: "realStored" });
    await running().dispose();
    worker = undefined;
    worker = await start(persist);
    assert.deepEqual(await call(running(), { method: "read" }), before);
    assert.equal(await call(running(), { object: V1_OBJECT, method: "opened" }), 1, "Opened at the latest version");
    assert.deepEqual(await call(running(), { object: V1_OBJECT, method: "stored" }), v1Before);
    assert.deepEqual(await call(running(), { method: "realStored" }), realBefore, "The real Board's board too");
  });
});
