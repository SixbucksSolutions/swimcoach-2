import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { type ConfigProblem, readConfig } from "./config.ts";

/** Each expectation is 1.0's, from running 1.0's command on the same file (localswim #0124). */

const GOOD = { url: "https://swimcoach.example//", access_client_id: "id.access", access_client_secret: "secret" };

function bytes(text: string): Uint8Array {
  return new TextEncoder().encode(text);
}

function problemOf(text: string | Uint8Array | null): ConfigProblem | undefined {
  const read = readConfig(typeof text === "string" ? bytes(text) : text);
  return read.ok ? undefined : read.problem;
}

describe("readConfig", () => {
  test("a good file gives its three keys, the url's slashes at its end dropped, and ignores unknown keys", () => {
    assert.deepEqual(readConfig(bytes(JSON.stringify({ ...GOOD, other: 1 }))), {
      ok: true,
      config: { url: "https://swimcoach.example", access_client_id: "id.access", access_client_secret: "secret" },
    });
  });

  test("up to two leading byte order marks are read; a third, or one after whitespace, is not valid JSON", () => {
    for (const marks of ["\uFEFF", "\uFEFF\uFEFF"]) {
      assert.equal(readConfig(bytes(`${marks}${JSON.stringify(GOOD)}`)).ok, true, JSON.stringify(marks));
    }
    assert.deepEqual(problemOf(`\uFEFF\uFEFF\uFEFF${JSON.stringify(GOOD)}`), { kind: "not_json" });
    assert.deepEqual(problemOf(`\uFEFF \uFEFF${JSON.stringify(GOOD)}`), { kind: "not_json" });
  });

  test("a file that cannot be read, is not UTF-8, not JSON or not an object", () => {
    assert.deepEqual(problemOf(null), { kind: "unreadable" });
    assert.deepEqual(problemOf(new Uint8Array([0x7b, 0xff, 0x7d])), { kind: "not_utf8" });
    assert.deepEqual(problemOf("{"), { kind: "not_json" });
    for (const text of ["[]", "null", "1", '"url"']) {
      assert.deepEqual(problemOf(text), { kind: "not_object" }, text);
    }
  });

  test("names every key that is absent, not a string or empty, in order, before the url is checked", () => {
    const cases: [Record<string, unknown>, string[]][] = [
      [{}, ["url", "access_client_id", "access_client_secret"]],
      [{ url: "", access_client_id: "", access_client_secret: "" }, ["url", "access_client_id", "access_client_secret"]],
      [{ url: GOOD.url }, ["access_client_id", "access_client_secret"]],
      [{ access_client_secret: "s" }, ["url", "access_client_id"]],
      [{ ...GOOD, url: "" }, ["url"]],
      [{ ...GOOD, url: 5 }, ["url"]],
      [{ ...GOOD, access_client_id: null }, ["access_client_id"]],
      [{ ...GOOD, access_client_secret: "" }, ["access_client_secret"]],
      [{ url: "ftp://x", access_client_secret: "s" }, ["access_client_id"]],
      [{ url: "nope", access_client_id: "", access_client_secret: "s" }, ["access_client_id"]],
    ];
    for (const [file, keys] of cases) {
      assert.deepEqual(problemOf(JSON.stringify(file)), { kind: "missing_keys", keys }, JSON.stringify(file));
    }
  });

  test("a url that is present but does not parse, or is not http: or https:, is bad_url", () => {
    for (const url of ["ftp://x", "nope", " ", "/", "///", "mailto:t@example.com"]) {
      assert.deepEqual(problemOf(JSON.stringify({ ...GOOD, url })), { kind: "bad_url" }, url);
    }
    for (const url of ["http://127.0.0.1:9", "HTTPS://Swimcoach.example/"]) {
      assert.equal(readConfig(bytes(JSON.stringify({ ...GOOD, url }))).ok, true, url);
    }
  });
});
