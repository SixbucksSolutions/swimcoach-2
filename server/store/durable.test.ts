// The store inside a real Durable Object: Wrangler's local runtime runs durable-proof/worker.ts, whose class Board is
// declared through `exports` with SQLite storage and no migrations, as the repository's wrangler.jsonc declares it.
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, describe, test } from "node:test";
import type { Report } from "../../shared/contract.ts";
import type { TrackedMilestone } from "../records.ts";
import type { ProofCall } from "./durable-proof/worker.ts";

process.env.WRANGLER_SEND_METRICS = "false";
const { unstable_startWorker } = await import("wrangler");

type ProofWorker = Awaited<ReturnType<typeof unstable_startWorker>>;

const CONFIG = join(import.meta.dirname, "durable-proof", "wrangler.jsonc");
const T0 = 1_794_573_043.25;

const REPORT: Report = {
  agent: "codex",
  project: "FGA \uD800",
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
    assert.ok(tables.includes("milestones") && tables.includes("samples"), tables.join(", "));
    assert.deepEqual(await call(running(), { method: "read" }), []);
  });

  test("A report, a duplicate, a step back in time, a stop and a clean-up", async () => {
    const proof = running();
    assert.deepEqual(await call(proof, { method: "report", report: REPORT, at: T0 }), {
      kind: "stored",
      project: "FGA \uD800",
      milestone: "M12",
      received_at: T0,
      added: true,
      sample: "stored",
    });
    const again = (await call(proof, {
      method: "report",
      report: { ...REPORT, project: "fga \uD800" },
      at: T0 + 30,
    })) as { readonly sample: string; readonly added: boolean };
    assert.equal(again.sample, "duplicate");
    assert.equal(again.added, false);
    assert.deepEqual(await call(proof, { method: "report", report: REPORT, at: T0 + 29 }), {
      kind: "clock_went_backward",
    });
    await call(proof, { method: "report", report: { ...REPORT, milestone: "Gone" }, at: T0 });
    assert.deepEqual(await call(proof, { method: "stop", request: { project: "FGA \uD800", milestone: "GONE" } }), {
      kind: "stopped",
      project: "FGA \uD800",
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
    assert.equal(tracked?.record.project, "FGA \uD800");
    assert.equal(tracked?.record.needs_me, "Approve the demo");
    assert.equal(tracked?.record.first_report_at, T0);
    assert.deepEqual(tracked?.samples, [
      { at: T0 + 15 * 86_400, active_hours: 3, finished: 3, total: 8, needs_terry: 1 },
    ]);
  });

  test("The adapter's transaction is all or nothing", async () => {
    const proof = running();
    const before = await call(proof, { method: "read" });
    assert.equal(await call(proof, { method: "failPartWay" }), "Part way");
    assert.deepEqual(await call(proof, { method: "read" }), before);
  });

  test("The object started again finds its board as it was", async () => {
    const before = await call(running(), { method: "read" });
    await running().dispose();
    worker = undefined;
    worker = await start(persist);
    assert.deepEqual(await call(running(), { method: "read" }), before);
  });
});
