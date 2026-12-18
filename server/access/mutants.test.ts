// Shows that the sign-in check's tests fail when any one of its rules is broken (localswim #0122's proof).
//
// Each mutant is check.ts with one rule broken by one replacement. check.test.ts runs where it is, in a process of its
// own, and mutant-hook.test-support.ts serves the broken source in place of check.ts, so every import resolves as it
// does for the real file; mutant-reporter.test-support.ts counts its tests. A mutant's tests MUST fail, and MUST still run: a copy that does not load proves nothing.
// The source with no change MUST pass, or a mutant's failures prove nothing either.
//
// The text to replace is found whatever the spacing and line breaks between its tokens, so reformatting check.ts
// breaks no mutant; renaming what a mutant names still does, and the mutant is then written again. The tests are
// counted from node:test's own events, never from a reporter's words.

import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import assert from "node:assert/strict";
import { pathToFileURL } from "node:url";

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

const here = import.meta.dirname;
const checkUrl = pathToFileURL(join(here, "check.ts")).href;
const source = readFileSync(join(here, "check.ts"), "utf8");

const WORD = /^[\p{L}\p{N}_$]/u;

/**
 * The text to replace as a pattern that allows any spacing and line breaks between its tokens: some space between two
 * words, none or any between a word and a mark.
 */
function pattern(find: string): RegExp {
  const tokens = find.match(/[\p{L}\p{N}_$]+|\S/gu) ?? [];
  const parts = tokens.map((token, index) => {
    const escaped = token.replace(/[.*+?^${}()|[\]\\/]/gu, "\\$&");
    if (index === 0) {
      return escaped;
    }
    const previous = tokens[index - 1] ?? "";
    return `${WORD.test(previous) && WORD.test(token) ? "\\s+" : "\\s*"}${escaped}`;
  });
  return new RegExp(parts.join(""), "gu");
}

function count(text: string, find: string): number {
  return [...text.matchAll(pattern(find))].length;
}

/** Runs check.test.ts against check.ts with `find` replaced by `replace`, or as it is when `find` is empty. */
function runMutant(find: string, replace: string): { failed: number; passed: number } {
  const broken = find === "" ? source : source.replace(new RegExp(pattern(find).source, "u"), () => replace);
  // A test run started inside another one reports to it, not as itself, unless this is cleared.
  const env: Record<string, string | undefined> = {
    ...process.env,
    SWIMCOACH_MUTANT_URL: checkUrl,
    SWIMCOACH_MUTANT_SOURCE: broken,
  };
  delete env.NODE_TEST_CONTEXT;
  const result = spawnSync(
    process.execPath,
    [
      "--import",
      pathToFileURL(join(here, "mutant-hook.test-support.ts")).href,
      "--test-reporter",
      pathToFileURL(join(here, "mutant-reporter.test-support.ts")).href,
      "--test-reporter-destination",
      "stdout",
      "--test",
      join(here, "check.test.ts"),
    ],
    { encoding: "utf8", env },
  );
  const line = result.stdout.trim().split("\n").at(-1) ?? "";
  try {
    return JSON.parse(line) as { failed: number; passed: number };
  } catch {
    assert.fail(`The run wrote no counts: ${result.stdout}${result.stderr}`);
  }
}

test("The code as it is passes its tests", () => {
  const result = runMutant("", "");
  assert.equal(result.failed, 0);
  assert.ok(result.passed > 0, "No test ran");
});

test("The mutant hook serves the source it is given", () => {
  const result = runMutant("export const ASSERTION_HEADER", "throw new Error();\nexport const ASSERTION_HEADER");
  assert.equal(result.passed, 0, "A check.ts that throws as it loads MUST run no test");
});

test("The text to replace is found whatever its spacing", () => {
  assert.equal(count("if (!(exp >\n    nowSeconds)) {", "if (!(exp > nowSeconds)) {"), 1);
  assert.equal(count("const  x = 1;", "const x = 1;"), 1);
  assert.equal(count("constx = 1;", "const x = 1;"), 0, "Two words MUST stay apart");
});

for (const mutant of MUTANTS) {
  test(`Broken: ${mutant.rule}`, () => {
    assert.equal(count(source, mutant.find), 1, "The text to replace MUST be in check.ts exactly once");
    const result = runMutant(mutant.find, mutant.replace);
    assert.ok(result.passed > 0, "The broken copy MUST still load and run its tests");
    assert.ok(result.failed > 0, "No test failed: nothing guards this rule");
  });
}
