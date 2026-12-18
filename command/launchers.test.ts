// The launchers' own tests: bin/swimcoach.cmd MUST be CRLF for cmd.exe, which .gitattributes keeps it on checkout.
import assert from "node:assert/strict";
import { readFileSync, statSync } from "node:fs";
import { test } from "node:test";

const BIN = new URL("../bin/", import.meta.url);

test("bin/swimcoach.cmd ends every line with CRLF, and starts main.ts with Node", () => {
  const text = readFileSync(new URL("swimcoach.cmd", BIN), "latin1");
  assert.ok(text.endsWith("\r\n"), "It ends with CRLF");
  assert.equal(text.replaceAll("\r\n", "").includes("\n"), false, "No line ends with a bare LF");
  assert.match(text, /^node "%~dp0\.\.\\command\\main\.ts" %\*\r$/mu);
});

test("bin/swimcoach ends its lines with LF, and is executable", { skip: process.platform === "win32" }, () => {
  const path = new URL("swimcoach", BIN);
  assert.equal(readFileSync(path, "latin1").includes("\r"), false);
  assert.notEqual(statSync(path).mode & 0o111, 0);
});
