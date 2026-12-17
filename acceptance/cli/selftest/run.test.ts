// What the command suite refuses before its first case, and which hosts count as this machine.
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { describeRefusals } from "../../selftest/refusals.ts";
import { isLocal } from "../prepare.ts";

const LOCAL = ["http://127.0.0.1:8787", "http://localhost:1/", "http://[::1]:8787", "http://127.1"];
const REMOTE = [
  "https://swimcoach.example.workers.dev",
  "http://localhost.example.com",
  "http://127.0.0.1.example.com",
  "http://127.0.0.1@example.com",
  "http://localhost@example.com",
  "http://example.com/127.0.0.1",
  "http://0.0.0.0:8787",
  "http://10.0.0.1:8787",
  "http://192.168.1.10:8787",
];

describeRefusals("cli");

describe("isLocal", () => {
  it("Takes only a loopback host for this machine", () => {
    for (const url of LOCAL) {
      assert.equal(isLocal(url), true, url);
    }
    for (const url of REMOTE) {
      assert.equal(isLocal(url), false, url);
    }
  });
});
