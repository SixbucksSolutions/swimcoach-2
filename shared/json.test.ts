// shared/json.ts's own tests: decodeUtf8 behaves exactly as the reading it replaced, in readConfig and in the command's
// --file, and isRecord tells a JSON object from everything else.
import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { decodeUtf8, isRecord } from "./json.ts";

const BOM = [0xef, 0xbb, 0xbf];
const BODY = [...new TextEncoder().encode('{"a":1}')];

/** The reading that readConfig and the command each wrote before decodeUtf8, letter for letter. */
function before(bytes: Uint8Array): string {
  return new TextDecoder("utf-8", { fatal: true }).decode(bytes).replace(/^\uFEFF/u, "");
}

function withMarks(count: number): Uint8Array {
  return new Uint8Array([...Array.from({ length: count }, () => BOM).flat(), ...BODY]);
}

describe("decodeUtf8", () => {
  test("Zero, one and two leading byte order marks are dropped, and a third stays", () => {
    assert.equal(decodeUtf8(withMarks(0)), '{"a":1}');
    assert.equal(decodeUtf8(withMarks(1)), '{"a":1}');
    assert.equal(decodeUtf8(withMarks(2)), '{"a":1}');
    assert.equal(decodeUtf8(withMarks(3)), '\uFEFF{"a":1}');
    assert.throws(() => JSON.parse(decodeUtf8(withMarks(3))), SyntaxError, "Three marks are not JSON");
  });

  test("It gives what the reading it replaced gave, for every count of marks", () => {
    for (let count = 0; count <= 4; count += 1) {
      assert.equal(decodeUtf8(withMarks(count)), before(withMarks(count)), String(count));
    }
  });

  test("A mark that is not at the start stays", () => {
    const bytes = new Uint8Array([...BODY, ...BOM]);
    assert.equal(decodeUtf8(bytes), '{"a":1}\uFEFF');
  });

  test("Bytes that are not UTF-8 throw the same TypeError as before", () => {
    for (const bad of [[0xff], [0xc3], [0xed, 0xa0, 0x80], [...BOM, 0x80], [0x7b, 0xe2, 0x82]]) {
      const bytes = new Uint8Array(bad);
      assert.throws(() => decodeUtf8(bytes), TypeError, bad.join(" "));
      assert.throws(() => before(bytes), TypeError, bad.join(" "));
    }
  });

  test("Empty bytes are the empty string", () => {
    assert.equal(decodeUtf8(new Uint8Array()), "");
  });
});

describe("isRecord", () => {
  test("A JSON object is a record; null, an array and every other value are not", () => {
    assert.equal(isRecord({}), true);
    assert.equal(isRecord({ ok: true }), true);
    for (const value of [null, undefined, [], [1], "x", 1, true, 0]) {
      assert.equal(isRecord(value), false, JSON.stringify(value) ?? "undefined");
    }
  });
});
