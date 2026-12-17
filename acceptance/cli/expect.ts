// What the cases check, in contract/cli.md's terms: exit codes, output rules, the one request.
import assert from "node:assert/strict";
import { isRecord, parseJson } from "../api/json.ts";
import type { CaseContext, Run, StubService } from "./types.ts";

const LINE_END = /\r?\n/u;
const CAPITAL = /^\p{Lu}/u;
const JSON_TYPE = /^application\/json(?:; *charset=utf-8)?$/iu;

/** The lines of a stream that hold anything. */
function linesOf(text: string): string[] {
  return text.split(LINE_END).filter((line) => line.trim() !== "");
}

function describeRun(run: Run): string {
  return `${run.label}\nstdout: ${run.stdout}\nstderr: ${run.stderr}`;
}

/** Section 4: success is one line on stdout that starts with a capital and names the milestone. */
function expectSuccess(run: Run, milestone: string): void {
  assert.equal(run.code, 0, `Exit 0 from ${describeRun(run)}`);
  const lines = linesOf(run.stdout);
  assert.equal(lines.length, 1, `One line on stdout from ${describeRun(run)}`);
  assert.match(lines[0] ?? "", CAPITAL, "The line starts with a capital");
  assert.ok(lines[0]?.includes(milestone), `The line names ${milestone}: ${lines[0]}`);
}

/** Section 4: an error has its exit code and goes to stderr, each line starting with a capital. */
function expectFailure(run: Run, code: number): string[] {
  assert.equal(run.code, code, `Exit ${code} from ${describeRun(run)}`);
  assert.equal(run.stdout, "", `Nothing on stdout from ${describeRun(run)}`);
  const lines = linesOf(run.stderr);
  assert.ok(lines.length > 0, `An error on stderr from ${describeRun(run)}`);
  for (const line of lines) {
    assert.match(line, CAPITAL, `Each error line starts with a capital: ${line}`);
  }
  return lines;
}

/** Exit 0, and stdout is one JSON document, which is returned. */
function expectJson(run: Run): Record<string, unknown> {
  assert.equal(run.code, 0, `Exit 0 from ${describeRun(run)}`);
  const body = parseJson(run.stdout);
  assert.ok(isRecord(body), `A JSON object on stdout from ${describeRun(run)}`);
  return body;
}

/** The bodies the stand-in got, which MUST all be whole POSTs to this path (section 6). */
function expectRequests(stub: StubService, path: string, secret: string): unknown[] {
  return stub.seen.map((seen) => {
    assert.equal(`${seen.method} ${seen.path}`, `POST ${path}`);
    assert.match(seen.headers["content-type"] ?? "", JSON_TYPE, "Content-Type");
    assert.equal(seen.headers["cf-access-client-id"], "cli-suite.access", "CF-Access-Client-Id");
    assert.ok(seen.headers["cf-access-client-secret"] === secret, "CF-Access-Client-Secret");
    assert.equal(seen.headers["swimcoach-test-now"], undefined, "No Swimcoach-Test-Now");
    const { "cf-access-client-secret": _own, ...others } = seen.headers;
    assert.ok(
      !JSON.stringify([seen.body, others]).includes(secret),
      "The secret travels only in its own header",
    );
    return parseJson(seen.body);
  });
}

/** Runs a command that MUST be refused with exit 2 and MUST NOT reach the service beside it. */
async function expectRefused(
  cli: CaseContext,
  stub: StubService,
  args: readonly string[],
  stdin?: string | Uint8Array,
): Promise<string[]> {
  const run = await cli.run([...args, "--config", stub.config], { stdin });
  assert.equal(stub.contacts(), 0, `Nothing is sent by ${describeRun(run)}`);
  return expectFailure(run, 2);
}

export {
  describeRun,
  expectFailure,
  expectJson,
  expectRefused,
  expectRequests,
  expectSuccess,
  linesOf,
};
