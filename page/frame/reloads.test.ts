// The reload records (UX-154, UX-236): once in 5 minutes per reason, and never with no session storage.
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { claimReload, RELOAD_GAP_MS, type RecordStore } from "./reloads.ts";

function memory(): RecordStore {
  const items = new Map<string, string>();
  return {
    getItem: (key) => items.get(key) ?? null,
    setItem: (key, value) => {
      items.set(key, value);
    },
  };
}

const T = 1_794_573_000_000;

describe("claimReload", () => {
  it("allows one reload, then none for 5 minutes, then one more", () => {
    const store = memory();
    assert.equal(claimReload(() => store, "signin", T), true);
    assert.equal(claimReload(() => store, "signin", T + 1000), false);
    assert.equal(claimReload(() => store, "signin", T + RELOAD_GAP_MS - 1), false);
    assert.equal(claimReload(() => store, "signin", T + RELOAD_GAP_MS), true);
  });

  it("keeps a record of its own for each reason", () => {
    const store = memory();
    assert.equal(claimReload(() => store, "signin", T), true);
    assert.equal(claimReload(() => store, "retired", T + 1000), true);
    assert.equal(claimReload(() => store, "retired", T + 2000), false);
  });

  it("never reloads with no session storage", () => {
    const throwing = (): RecordStore => {
      throw new DOMException("No storage", "SecurityError");
    };
    assert.equal(claimReload(throwing, "retired", T), false);
    const unwritable: RecordStore = {
      getItem: () => null,
      setItem: () => {
        throw new DOMException("Full", "QuotaExceededError");
      },
    };
    assert.equal(claimReload(() => unwritable, "signin", T), false);
  });
});
