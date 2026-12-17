// Runs exactly the suite cases that the parts claim (docs/design.md, section 4.5).
//
// RFC 2119 keywords; the capitals are load-bearing.
//
//   node ci/run-claims.ts [--claims <dir>] [--plan]
//
// Each part's card writes ci/claims/<part>.json, and only that card. With no claims file, no suite runs and the step
// passes. --plan prints the commands and runs none. Exit 0 when every claimed case passed, 1 when a command failed,
// 2 when a claims file cannot be used.
import { spawnSync } from "node:child_process";
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import process from "node:process";
import { pathToFileURL } from "node:url";
import { parseArgs } from "node:util";

/** One part's claims, or all of them merged. */
export interface Claims {
  /** Case ids of acceptance/api/cases/, such as "API-010". */
  readonly api: readonly string[];
  /** Ledger rows, such as "UX-058". A browser case runs when every row it proves is claimed. */
  readonly ui: readonly string[];
  /** The whole command suite. */
  readonly cli: boolean;
  /** The whole live suite. */
  readonly live: boolean;
}

/** One command to run from the repository's root. */
export interface Step {
  readonly title: string;
  readonly argv: readonly string[];
}

const KEYS = ["api", "ui", "cli", "live"] as const;
const API_ID = /^API-\d{3}$/u;
const UX_ID = /^UX-\d{3}$/u;

/** A claims file that cannot be used. */
export class ClaimsError extends Error {}

function ids(file: string, key: "api" | "ui", value: unknown, pattern: RegExp): readonly string[] {
  if (!Array.isArray(value)) {
    throw new ClaimsError(`${file}: "${key}" MUST be an array of ids.`);
  }
  for (const id of value) {
    if (typeof id !== "string" || !pattern.test(id)) {
      throw new ClaimsError(`${file}: "${key}" holds ${JSON.stringify(id)}, which is not an id of that suite.`);
    }
  }
  return value as readonly string[];
}

function flag(file: string, key: "cli" | "live", value: unknown): boolean {
  if (typeof value !== "boolean") {
    throw new ClaimsError(`${file}: "${key}" MUST be true or false.`);
  }
  return value;
}

/** Reads one claims file's text. Every key is required, and no other is allowed. */
export function parseClaims(file: string, text: string): Claims {
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    throw new ClaimsError(`${file}: not JSON.`);
  }
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    throw new ClaimsError(`${file}: MUST be a JSON object.`);
  }
  const record = value as Record<string, unknown>;
  for (const key of Object.keys(record)) {
    if (!(KEYS as readonly string[]).includes(key)) {
      throw new ClaimsError(`${file}: unknown key "${key}".`);
    }
  }
  for (const key of KEYS) {
    if (!(key in record)) {
      throw new ClaimsError(`${file}: "${key}" is missing.`);
    }
  }
  return {
    api: ids(file, "api", record.api, API_ID),
    ui: ids(file, "ui", record.ui, UX_ID),
    cli: flag(file, "cli", record.cli),
    live: flag(file, "live", record.live),
  };
}

/** All parts' claims as one. An id claimed twice runs once. */
export function mergeClaims(all: readonly Claims[]): Claims {
  const sorted = (lists: readonly (readonly string[])[]): readonly string[] => [...new Set(lists.flat())].sort();
  return {
    api: sorted(all.map((claims) => claims.api)),
    ui: sorted(all.map((claims) => claims.ui)),
    cli: all.some((claims) => claims.cli),
    live: all.some((claims) => claims.live),
  };
}

/** A cases module for the API suite's --cases: the claimed cases, and an error for an id the suite does not hold. */
export function apiCasesModule(suiteCases: string, claimed: readonly string[]): string {
  return [
    `import { cases as all } from ${JSON.stringify(pathToFileURL(suiteCases).href)};`,
    `const claimed = ${JSON.stringify(claimed)};`,
    "const missing = claimed.filter((id) => !all.some((entry) => entry.id === id));",
    "if (missing.length > 0) {",
    '  throw new Error(`Claimed API cases the suite does not hold: ${missing.join(", ")}`);',
    "}",
    "export const cases = all.filter((entry) => claimed.includes(entry.id));",
    "",
  ].join("\n");
}

/** A cases module for the browser suite's --cases: each case whose rows are all claimed. */
export function uiCasesModule(suiteCases: string, claimed: readonly string[]): string {
  return [
    `import { cases as all } from ${JSON.stringify(pathToFileURL(suiteCases).href)};`,
    `const claimed = new Set(${JSON.stringify(claimed)});`,
    "export const cases = all.filter((entry) => entry.ids.every((id) => claimed.has(id)));",
    "",
  ].join("\n");
}

/** The commands for these claims, given where the two cases modules are written. None when nothing is claimed. */
export function planSteps(claims: Claims, modules: { readonly api: string; readonly ui: string }): readonly Step[] {
  const steps: Step[] = [];
  const local = ["node", "tools/local-service/run.ts"];
  const command = ["--command", "node", "--command", "command/main.ts"];
  if (claims.api.length === 0 && claims.ui.length === 0 && !claims.cli && !claims.live) {
    return steps;
  }
  steps.push({ title: "The page's build", argv: ["npm", "run", "build"] });
  if (claims.api.length > 0) {
    const api = ["node", "acceptance/api/run.ts", "--cases", modules.api, "--suite"];
    steps.push({ title: "The API suite's claimed cases, full", argv: [...local, "--test-clock", "--", ...api, "full"] });
    steps.push({ title: "The API suite's claimed cases, clock-free", argv: [...local, "--", ...api, "clock-free"] });
  }
  if (claims.cli) {
    steps.push({ title: "The command suite", argv: [...local, "--", "node", "acceptance/cli/run.ts", ...command] });
  }
  if (claims.ui.length > 0 || claims.live) {
    steps.push({
      title: "WebKit for the browser suites",
      argv: ["npx", "--prefix", "acceptance", "playwright", "install", "--with-deps", "webkit"],
    });
  }
  if (claims.ui.length > 0) {
    const ui = ["node", "acceptance/ui/run.ts", "--local", "dist/page", "--cases", modules.ui];
    steps.push({ title: "The browser suite's claimed cases", argv: ui });
  }
  if (claims.live) {
    steps.push({ title: "The live suite", argv: [...local, "--", "node", "acceptance/live/run.ts", ...command] });
  }
  return steps;
}

/** Every claims file in `dir`, by name, merged. A missing folder is no claims. */
export function readClaims(dir: string): { readonly files: readonly string[]; readonly claims: Claims } {
  let names: string[];
  try {
    names = readdirSync(dir).filter((name) => name.endsWith(".json")).sort();
  } catch {
    names = [];
  }
  const parsed = names.map((name) => parseClaims(join(dir, name), readFileSync(join(dir, name), "utf8")));
  return { files: names, claims: mergeClaims(parsed) };
}

function main(): number {
  const { values } = parseArgs({ options: { claims: { type: "string" }, plan: { type: "boolean" } } });
  let read: ReturnType<typeof readClaims>;
  try {
    read = readClaims(resolve(values.claims ?? "ci/claims"));
  } catch (error) {
    if (error instanceof ClaimsError) {
      process.stderr.write(`${error.message}\n`);
      return 2;
    }
    throw error;
  }
  const work = mkdtempSync(join(tmpdir(), "swimcoach-claims-"));
  try {
    const modules = { api: join(work, "api-cases.mjs"), ui: join(work, "ui-cases.mjs") };
    const steps = planSteps(read.claims, modules);
    if (steps.length === 0) {
      process.stdout.write("No claims yet: no suite runs.\n");
      return 0;
    }
    process.stdout.write(`Claims files: ${read.files.join(", ")}.\n`);
    writeFileSync(modules.api, apiCasesModule(resolve("acceptance/api/cases/index.ts"), read.claims.api));
    writeFileSync(modules.ui, uiCasesModule(resolve("acceptance/ui/cases/index.ts"), read.claims.ui));
    for (const step of steps) {
      process.stdout.write(`${step.title}: ${step.argv.join(" ")}\n`);
      if (values.plan === true) {
        continue;
      }
      const [program, ...args] = step.argv;
      const result = spawnSync(program ?? "", args, { stdio: "inherit" });
      if (result.status !== 0) {
        process.stderr.write(`Failed: ${step.title}.\n`);
        return 1;
      }
    }
    return 0;
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
}

if (import.meta.main) {
  process.exitCode = main();
}
