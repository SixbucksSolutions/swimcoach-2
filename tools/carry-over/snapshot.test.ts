// The swap's record's own tests (docs/design.md, section 4.4): node:test, with the files and the service stood in for
// in memory.
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { STATE_PATH } from "../../shared/contract.ts";
import { EXIT_FAILED, EXIT_OK, EXIT_USAGE, KEPT_FIELDS, runRecord } from "./snapshot.ts";

const URL_BASE = "https://board.example.test";
const CONFIG = JSON.stringify({ url: URL_BASE, access_client_id: "id-1", access_client_secret: "secret-1" });

interface Run {
  readonly code: number;
  readonly stdout: string;
  readonly stderr: string;
  readonly written: Map<string, Uint8Array>;
  readonly requests: { readonly url: string; readonly init: RequestInit }[];
}

interface Setup {
  readonly files?: Record<string, string>;
  readonly answer?: { readonly status: number; readonly body: string };
  readonly existing?: readonly string[];
}

async function run(argv: readonly string[], setup: Setup = {}): Promise<Run> {
  const files = new Map(Object.entries(setup.files ?? {}));
  const written = new Map<string, Uint8Array>();
  const requests: { url: string; init: RequestInit }[] = [];
  let stdout = "";
  let stderr = "";
  const code = await runRecord({
    argv,
    stdout: (text) => {
      stdout += text;
    },
    stderr: (text) => {
      stderr += text;
    },
    readFile: async (path) => {
      const text = files.get(path);
      if (text === undefined) {
        throw new Error(`ENOENT: ${path}`);
      }
      return new TextEncoder().encode(text);
    },
    writeNewFile: async (path, bytes) => {
      if (files.has(path) || written.has(path) || (setup.existing ?? []).includes(path)) {
        throw new Error(`EEXIST: ${path}`);
      }
      written.set(path, bytes);
    },
    fetch: (async (url: string, init: RequestInit) => {
      requests.push({ url, init });
      const answer = setup.answer ?? { status: 200, body: JSON.stringify(board([milestone()])) };
      return new Response(answer.body, { status: answer.status });
    }) as typeof fetch,
    timeout: () => new AbortController().signal,
  });
  return { code, stdout, stderr, written, requests };
}

function milestone(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    project: "FGA",
    milestone: "M12",
    agent: "claude",
    active_hours: 3.1,
    cap_hours: 4,
    lanes: { ready_for_work: 0, in_progress: 1, needs_terry: 1, ready_for_review: 4, completed: 0 },
    needs_me: "Confirm the M12 demo build on your phone.",
    first_report_at: 1797500000,
    updated_at: 1797540000,
    last_move_at: 1797530000,
    active_minutes_since_move: 12,
    finished: 4,
    total: 6,
    stale: false,
    stalled: false,
    mode: "ratio",
    color: "red",
    reason: "needs_terry",
    metrics: {
      work: 0.8,
      clock: 0.775,
      rtr: 1.032258064516129,
      too_early: false,
      trend: { minutes: 58 },
      trend_bin: "flat",
      projection_hours: 3.9,
      chance_on_time: 0.7,
      call: "on_time",
    },
    spark: [[1797530000, 1.1]],
    ...overrides,
  };
}

function board(milestones: readonly Record<string, unknown>[], lastReportAt: number | null = 1797540000): unknown {
  return { now: 1797547729, last_report_at: lastReportAt, feed: "live", thresholds: {}, milestones };
}

const second = milestone({ project: "localswim V2", milestone: "T06", agent: "codex", needs_me: null });

describe("record.ts save", () => {
  it("writes the state body byte for byte, and prints the count and times but never the address", async () => {
    const body = `${JSON.stringify(board([milestone(), second]), null, 1)}\n`;
    const result = await run(["save", "--config", "cli.json", "--out", "h1.json"], {
      files: { "cli.json": CONFIG },
      answer: { status: 200, body },
    });
    assert.equal(result.code, EXIT_OK, result.stderr);
    assert.equal(new TextDecoder().decode(result.written.get("h1.json")), body);
    assert.equal(
      result.stdout,
      "Saved h1.json: 2 milestones, newest report 1797540000 (2026-12-17T20:40:00Z), " +
        "now 1797547729 (2026-12-17T22:48:49Z).\n",
    );
    assert.equal(result.stderr, "");
    assert.ok(!result.stdout.includes("example.test"));
  });

  it("sends the token to the config's own address, and no test clock header", async () => {
    const result = await run(["save", "--config", "cli.json", "--out", "h1.json"], { files: { "cli.json": CONFIG } });
    assert.equal(result.requests.length, 1);
    const [request] = result.requests;
    assert.equal(request?.url, `${URL_BASE}${STATE_PATH}`);
    assert.equal(request?.init.method, "GET");
    assert.equal(request?.init.redirect, "manual");
    const headers = new Headers(request?.init.headers);
    assert.equal(headers.get("CF-Access-Client-Id"), "id-1");
    assert.equal(headers.get("CF-Access-Client-Secret"), "secret-1");
    assert.equal(headers.get("Swimcoach-Test-Now"), null);
  });

  it("says none for a board with no report", async () => {
    const result = await run(["save", "--config", "cli.json", "--out", "h1.json"], {
      files: { "cli.json": CONFIG },
      answer: { status: 200, body: JSON.stringify(board([], null)) },
    });
    assert.equal(result.code, EXIT_OK);
    assert.match(result.stdout, /^Saved h1\.json: 0 milestones, newest report none, now 1797547729 /u);
  });

  it("never writes over a file that is there already", async () => {
    const result = await run(["save", "--config", "cli.json", "--out", "h1.json"], {
      files: { "cli.json": CONFIG },
      existing: ["h1.json"],
    });
    assert.equal(result.code, EXIT_USAGE);
    assert.equal(result.stdout, "");
    assert.match(result.stderr, /^h1\.json could not be written, and nothing was saved: EEXIST/u);
  });

  it("saves nothing when the service does not answer 200", async () => {
    for (const status of [302, 403, 404, 500]) {
      const result = await run(["save", "--config", "cli.json", "--out", "h1.json"], {
        files: { "cli.json": CONFIG },
        answer: { status, body: "{}" },
      });
      assert.equal(result.code, EXIT_FAILED);
      assert.equal(result.written.size, 0);
      assert.equal(
        result.stderr,
        `GET ${STATE_PATH} of the service in cli.json answered HTTP ${String(status)}, and nothing was saved.\n`,
      );
    }
  });

  it("saves nothing when the body is not a state body", async () => {
    for (const body of ["not json", "[]", JSON.stringify({ milestones: [{ project: "FGA" }] })]) {
      const result = await run(["save", "--config", "cli.json", "--out", "h1.json"], {
        files: { "cli.json": CONFIG },
        answer: { status: 200, body },
      });
      assert.equal(result.code, EXIT_FAILED, body);
      assert.equal(result.written.size, 0);
      assert.match(result.stderr, /did not answer a state body/u);
    }
  });

  it("refuses a config file it cannot use, and a command line without both flags", async () => {
    const missing = await run(["save", "--config", "none.json", "--out", "h1.json"]);
    assert.equal(missing.code, EXIT_USAGE);
    assert.equal(missing.stderr, "The config file none.json cannot be used. It is missing or cannot be read.\n");
    assert.equal(missing.requests.length, 0);
    for (const argv of [["save"], ["save", "--config", "cli.json"], ["save", "--url", "x", "--out", "y"]]) {
      const result = await run(argv, { files: { "cli.json": CONFIG } });
      assert.equal(result.code, EXIT_USAGE, argv.join(" "));
      assert.equal(result.requests.length, 0);
    }
  });
});

describe("record.ts compare", () => {
  const files = (before: unknown, after: unknown): Record<string, string> => ({
    "before.json": JSON.stringify(before),
    "after.json": JSON.stringify(after),
  });

  it("matches when every kept field and the order are the same, whatever starts again", async () => {
    const restarted = milestone({
      first_report_at: 1797550000,
      updated_at: 1797550000,
      last_move_at: 1797550000,
      active_minutes_since_move: 0,
      color: "gray",
      reason: "too_early",
      spark: [],
      metrics: {
        work: 0.8,
        clock: 0.775,
        rtr: 1.032258064516129,
        too_early: true,
        trend: null,
        trend_bin: null,
        projection_hours: null,
        chance_on_time: null,
        call: null,
      },
    });
    const result = await run(["compare", "before.json", "after.json"], {
      files: files(board([milestone(), second]), board([restarted, second], 1797550000)),
    });
    assert.equal(result.code, EXIT_OK, result.stdout);
    assert.equal(
      result.stdout,
      [
        "Newest report: 1797540000 (2026-12-17T20:40:00Z) then 1797550000 (2026-12-17T23:26:40Z).",
        "Compared 2 milestones with 2: 2 the same, 0 differ, 0 missing, 0 extra; the order is the same.",
        "Match: every kept field of every milestone, and the order.",
        "",
      ].join("\n"),
    );
  });

  it("says the newest report is the same when it is", async () => {
    const result = await run(["compare", "before.json", "after.json"], {
      files: files(board([milestone()]), board([milestone()])),
    });
    assert.equal(result.code, EXIT_OK);
    assert.match(result.stdout, /^Newest report: the same, 1797540000 \(2026-12-17T20:40:00Z\)\.\n/u);
  });

  it("names every kept field that differs", async () => {
    for (const path of KEPT_FIELDS) {
      const changed = structuredClone(milestone());
      const [first, last] = path;
      if (last === undefined) {
        const others: Record<string, unknown> = { agent: "codex", needs_me: null, mode: "count_and_time" };
        changed[first as string] = (first as string) in others ? others[first as string] : 99;
      } else {
        (changed[first as string] as Record<string, unknown>)[last] = 99;
      }
      // A changed name is a different milestone; its spelling is compared only when the key matches.
      if (first === "project" || first === "milestone") {
        continue;
      }
      const result = await run(["compare", "before.json", "after.json"], {
        files: files(board([milestone()]), board([changed])),
      });
      assert.equal(result.code, EXIT_FAILED, path.join("."));
      assert.match(result.stdout, new RegExp(`^Differs: "FGA M12": ${path.join("\\.")} `, "u"), path.join("."));
      assert.match(result.stdout, /1 differ, 0 missing, 0 extra/u);
      assert.match(result.stdout, /\nNo match\.\n$/u);
    }
  });

  it("compares the spelling of a name whose key matches", async () => {
    const result = await run(["compare", "before.json", "after.json"], {
      files: files(board([milestone()]), board([milestone({ project: "fga" })])),
    });
    assert.equal(result.code, EXIT_FAILED);
    assert.match(result.stdout, /^Differs: "FGA M12": project "FGA" then "fga"\.\n/u);
  });

  it("names a milestone missing from the second board, and one that only it holds", async () => {
    const result = await run(["compare", "before.json", "after.json"], {
      files: files(board([milestone()]), board([second])),
    });
    assert.equal(result.code, EXIT_FAILED);
    assert.match(result.stdout, /^Missing: "FGA M12" is in before\.json and not in after\.json\.\n/u);
    assert.match(result.stdout, /\nExtra: "localswim V2 T06" is in after\.json and not in before\.json\.\n/u);
    assert.match(result.stdout, /0 the same, 0 differ, 1 missing, 1 extra/u);
  });

  it("fails when the order differs", async () => {
    const result = await run(["compare", "before.json", "after.json"], {
      files: files(board([milestone(), second]), board([second, milestone()])),
    });
    assert.equal(result.code, EXIT_FAILED);
    assert.match(result.stdout, /2 the same, 0 differ, 0 missing, 0 extra; the order is different\.\nNo match\.\n$/u);
  });

  it("refuses a file that is not a saved state body, and a command line it cannot read", async () => {
    const notState = await run(["compare", "before.json", "after.json"], { files: files(board([milestone()]), []) });
    assert.equal(notState.code, EXIT_USAGE);
    assert.match(notState.stderr, /^after\.json is not a state body\./u);
    const missing = await run(["compare", "before.json", "gone.json"], { files: files(board([]), board([])) });
    assert.equal(missing.code, EXIT_USAGE);
    assert.equal(missing.stderr, "gone.json cannot be read as a JSON file.\n");
    for (const argv of [["compare"], ["compare", "a"], ["compare", "a", "b", "c"], [], ["load"]]) {
      const result = await run(argv);
      assert.equal(result.code, EXIT_USAGE, argv.join(" "));
      assert.match(result.stderr, /^Usage: node tools\/carry-over\/record\.ts save/u);
    }
  });
});
