import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, it } from "node:test";
import { apiCasesModule, ClaimsError, mergeClaims, parseClaims, planSteps, readClaims } from "./run-claims.ts";

const MODULES = { api: "/work/api-cases.mjs", ui: "/work/ui-cases.mjs" };
const NONE = { api: [], ui: [], cli: false, live: false };

describe("The claims runner", () => {
  it("Reads a claims file with every key", () => {
    const text = '{ "api": ["API-010"], "ui": ["UX-058"], "cli": false, "live": true }';
    assert.deepEqual(parseClaims("a.json", text), { api: ["API-010"], ui: ["UX-058"], cli: false, live: true });
  });

  it("Refuses a missing key, an unknown key, a malformed id and a flag that is not a boolean", () => {
    const bad = [
      '{ "api": [], "ui": [], "cli": false }',
      '{ "api": [], "ui": [], "cli": false, "live": false, "browser": [] }',
      '{ "api": ["api-010"], "ui": [], "cli": false, "live": false }',
      '{ "api": [], "ui": ["UX-58"], "cli": false, "live": false }',
      '{ "api": [], "ui": [], "cli": "yes", "live": false }',
      '{ "api": "API-010", "ui": [], "cli": false, "live": false }',
      "[]",
      "{",
    ];
    for (const text of bad) {
      assert.throws(() => parseClaims("bad.json", text), ClaimsError, text);
    }
  });

  it("Merges parts' claims, an id claimed twice once", () => {
    const merged = mergeClaims([
      { api: ["API-011", "API-010"], ui: ["UX-058"], cli: false, live: false },
      { api: ["API-010"], ui: [], cli: true, live: false },
    ]);
    assert.deepEqual(merged, { api: ["API-010", "API-011"], ui: ["UX-058"], cli: true, live: false });
  });

  it("Plans no step when nothing is claimed", () => {
    assert.deepEqual(planSteps(NONE, MODULES), []);
    assert.deepEqual(planSteps(mergeClaims([]), MODULES), []);
  });

  it("Plans the API suite's two tiers through the local service, after the build", () => {
    const steps = planSteps({ ...NONE, api: ["API-010"] }, MODULES);
    assert.deepEqual(
      steps.map((step) => step.argv.join(" ")),
      [
        "npm run build",
        "node tools/local-service/run.ts --test-clock -- node acceptance/api/run.ts --cases /work/api-cases.mjs --suite full",
        "node tools/local-service/run.ts -- node acceptance/api/run.ts --cases /work/api-cases.mjs --suite clock-free",
      ],
    );
  });

  it("Plans WebKit before the browser and live suites, and the command suite through the local service", () => {
    const steps = planSteps({ api: [], ui: ["UX-058"], cli: true, live: true }, MODULES).map((step) => step.argv[1]);
    assert.deepEqual(steps, ["run", "tools/local-service/run.ts", "--prefix", "acceptance/ui/run.ts", "tools/local-service/run.ts"]);
  });

  it("Writes an API cases module that fails on an id the suite does not hold", async () => {
    const dir = mkdtempSync(join(tmpdir(), "claims-test-"));
    try {
      const suite = join(dir, "suite.mjs");
      writeFileSync(suite, 'export const cases = [{ id: "API-010" }, { id: "API-011" }];\n');
      writeFileSync(join(dir, "good.mjs"), apiCasesModule(suite, ["API-011"]));
      writeFileSync(join(dir, "bad.mjs"), apiCasesModule(suite, ["API-011", "API-999"]));
      const good = (await import(join(dir, "good.mjs"))) as { cases: { id: string }[] };
      assert.deepEqual(good.cases, [{ id: "API-011" }]);
      await assert.rejects(import(join(dir, "bad.mjs")), /API-999/u);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("Reads no claims from a missing or empty folder, and passes with no suite run", () => {
    const dir = mkdtempSync(join(tmpdir(), "claims-test-"));
    try {
      assert.deepEqual(readClaims(join(dir, "absent")).claims, NONE);
      const run = spawnSync("node", ["ci/run-claims.ts", "--claims", dir], { encoding: "utf8" });
      assert.equal(run.status, 0);
      assert.equal(run.stdout, "No claims yet: no suite runs.\n");
      writeFileSync(join(dir, "bad.json"), "{}");
      const refused = spawnSync("node", ["ci/run-claims.ts", "--claims", dir], { encoding: "utf8" });
      assert.equal(refused.status, 2);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
