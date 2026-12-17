// Shows that the sign-in check's tests fail when any one of its rules is broken (localswim #0122's proof).
//
// Each mutant is a copy of server/access/ under dist/mutants/<nn>/ with one rule broken by one exact replacement in
// check.ts. A mutant's tests MUST fail, and MUST still run: a copy that does not load proves nothing. The copy with no
// change MUST pass, or a mutant's failures prove nothing either.

import { spawnSync } from "node:child_process";
import { copyFileSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { test } from "node:test";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";

interface Mutant {
  readonly rule: string;
  readonly find: string;
  readonly replace: string;
}

const MUTANTS: readonly Mutant[] = [
  {
    rule: "The header: read the cookie's name instead",
    find: 'ASSERTION_HEADER = "Cf-Access-Jwt-Assertion"',
    replace: 'ASSERTION_HEADER = "Cookie"',
  },
  {
    rule: "The signature: claims read without verifying",
    find: "const { payload, protectedHeader } = await compactVerify(token, keys, { algorithms: ALGORITHMS });",
    replace:
      "const { payload, protectedHeader } = await compactVerify(token, keys, { algorithms: ALGORITHMS }).catch(" +
      '() => ({ payload: new TextEncoder().encode(atob((token.split(".")[1] ?? "").replaceAll("-", "+")' +
      '.replaceAll("_", "/"))), protectedHeader: {} as { b64?: boolean } }));',
  },
  {
    rule: "The algorithm: any jose allows",
    find: "{ algorithms: ALGORITHMS }",
    replace: "{}",
  },
  {
    rule: "The algorithm: RSA's others allowed too",
    find: 'const ALGORITHMS = ["RS256"];',
    replace: 'const ALGORITHMS = ["RS256", "RS384", "RS512", "PS256"];',
  },
  {
    rule: "The payload: an unencoded one allowed",
    find: "if (protectedHeader.b64 === false) {",
    replace: "if (protectedHeader.b64 === false && false) {",
  },
  { rule: "iss: not checked", find: 'if (claim("iss") !== issuer) {', replace: "if (false) {" },
  {
    rule: "iss: any https address",
    find: 'if (claim("iss") !== issuer) {',
    replace: 'if (!String(claim("iss")).startsWith("https://")) {',
  },
  {
    rule: "aud: not checked",
    find: "if (!(audience === aud || (Array.isArray(audience) && audience.includes(aud)))) {",
    replace: "if (false) {",
  },
  {
    rule: "aud: a string that holds the tag anywhere",
    find: "audience === aud ||",
    replace: "String(audience).includes(String(aud)) ||",
  },
  {
    rule: "aud: an array member that holds the tag anywhere",
    find: "audience.includes(aud)",
    replace: "audience.some((member) => String(member).includes(String(aud)))",
  },
  {
    rule: "exp: MAY be missing",
    find: 'if (typeof exp !== "number" || !Number.isFinite(exp)) {',
    replace: "if (false) {",
  },
  { rule: "exp: MAY be past", find: "if (!(exp > nowSeconds)) {", replace: "if (false) {" },
  { rule: "exp: MAY equal now", find: "if (!(exp > nowSeconds)) {", replace: "if (!(exp >= nowSeconds)) {" },
  {
    rule: "exp: compared in whole seconds",
    find: "if (!(exp > nowSeconds)) {",
    replace: "if (!(exp > Math.floor(nowSeconds))) {",
  },
  { rule: "nbf: MAY be in the future", find: "if (nbf > nowSeconds) {", replace: "if (false) {" },
  { rule: "nbf: MUST NOT equal now", find: "if (nbf > nowSeconds) {", replace: "if (nbf >= nowSeconds) {" },
  {
    rule: "nbf: MAY be any type",
    find: 'if (typeof nbf !== "number" || !Number.isFinite(nbf)) {',
    replace: "if (false) {",
  },
  {
    rule: "The caller: MAY be empty",
    find: 'if (typeof value === "string" && value !== "") {',
    replace: 'if (typeof value === "string") {',
  },
  {
    rule: "The caller: MAY be missing",
    find: 'return fail("The assertion names no caller.");',
    replace: 'return { ok: true, caller: "" };',
  },
  {
    rule: "The caller: sub before email",
    find: 'const CALLER_CLAIMS = ["email", "common_name", "sub"] as const;',
    replace: 'const CALLER_CLAIMS = ["sub", "email", "common_name"] as const;',
  },
  {
    rule: "The team domain: any string",
    find: 'if (typeof value !== "string" || value.length === 0 || value.length > 253) {',
    replace: 'if (typeof value === "string") {\n    return true;\n  }\n  if (true) {',
  },
  {
    rule: "The team domain: capitals allowed",
    find: "const LABEL = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/u;",
    replace: "const LABEL = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/iu;",
  },
  {
    rule: "The AUD tag: any string",
    find: 'return typeof value === "string" && AUD_TAG.test(value);',
    replace: 'return typeof value === "string";',
  },
  {
    rule: "The keys: any status",
    find: "if (response.status !== 200) {",
    replace: "if (false) {",
  },
  {
    rule: "The keys: a failed fetch is kept, never tried again",
    find: "pending = undefined;",
    replace: "",
  },
  {
    rule: "The keys: fetched on every request",
    find: "let keys = held;",
    replace: "let keys: KeySet | undefined = undefined;",
  },
  {
    rule: "The keys: never fetched again for a new key",
    find: "if (!(error instanceof errors.JWKSNoMatchingKey) || fetched) {",
    replace: "if (true) {",
  },
  {
    rule: "The keys: fetched again for any failure",
    find: "if (!(error instanceof errors.JWKSNoMatchingKey) || fetched) {",
    replace: "if (fetched) {",
  },
  {
    rule: "The keys: fetched again for a new key in the check that just fetched them, the mark not set",
    find: "      fetched = true;\n",
    replace: "",
  },
  {
    rule: "The keys: fetched again for a new key in the check that just fetched them, the mark not read",
    find: "if (!(error instanceof errors.JWKSNoMatchingKey) || fetched) {",
    replace: "if (!(error instanceof errors.JWKSNoMatchingKey)) {",
  },
  {
    rule: "The keys: a status that is not 200 drops the keys held",
    find: "if (response.status !== 200) {\n",
    replace: "if (response.status !== 200) {\n        held = undefined;\n",
  },
  {
    rule: "The time: MAY be NaN",
    find: 'if (typeof nowSeconds !== "number" || !Number.isFinite(nowSeconds)) {',
    replace: "if (false) {",
  },
  {
    rule: "The check: MAY throw",
    find: "return await run(headers, nowSeconds);\n      } catch (error) {",
    replace: "return await run(headers, nowSeconds);\n      } catch (error) {\n        throw error;",
  },
];

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, "..", "..");
const source = readFileSync(join(here, "check.ts"), "utf8");

function count(text: string, find: string): number {
  return text.split(find).length - 1;
}

function tally(output: string, name: string): number {
  return Number(new RegExp(`^ℹ ${name} (\\d+)$`, "mu").exec(output)?.[1] ?? Number.NaN);
}

/** Runs the tests of a copy of server/access/ whose check.ts has `find` replaced by `replace`. */
function runCopy(index: number, find: string, replace: string): { failed: number; passed: number } {
  const folder = join(root, "dist", "mutants", String(index).padStart(2, "0"), "server", "access");
  rmSync(folder, { recursive: true, force: true });
  mkdirSync(folder, { recursive: true });
  for (const file of ["api.ts", "check.test.ts"]) {
    copyFileSync(join(here, file), join(folder, file));
  }
  writeFileSync(join(folder, "check.ts"), find === "" ? source : source.replace(find, replace));
  // A test run started inside another one reports to it, not as itself, unless this is cleared.
  const env = { ...process.env };
  delete env.NODE_TEST_CONTEXT;
  const result = spawnSync(process.execPath, ["--test", join(folder, "check.test.ts")], { encoding: "utf8", env });
  const output = `${result.stdout}${result.stderr}`;
  return { failed: tally(output, "fail"), passed: tally(output, "pass") };
}

test("The code as it is passes its tests", () => {
  const run = runCopy(0, "", "");
  assert.equal(run.failed, 0);
  assert.ok(run.passed > 0, "No test ran");
});

for (const [index, mutant] of MUTANTS.entries()) {
  test(`Broken: ${mutant.rule}`, () => {
    assert.equal(count(source, mutant.find), 1, "The text to replace MUST be in check.ts exactly once");
    const run = runCopy(index + 1, mutant.find, mutant.replace);
    assert.ok(run.passed > 0, "The broken copy MUST still load and run its tests");
    assert.ok(run.failed > 0, "No test failed: nothing guards this rule");
  });
}
