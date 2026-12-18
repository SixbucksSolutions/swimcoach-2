// The iPad's viewport, from its screen (UX-216, UX-220, UX-221).
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { tabletViewport } from "./device.ts";

describe("tabletViewport", () => {
  it("lays an iPad (820 x 1180) out at 752 CSS px, shown at about 1.09 (UX-220)", () => {
    assert.equal(tabletViewport(820, 1180, false), "width=752, initial-scale=1.090426, viewport-fit=cover");
  });

  it("keeps the scale turned sideways, and lays out across the longer side (UX-221)", () => {
    assert.equal(tabletViewport(1180, 820, true), "width=1082, initial-scale=1.090426, viewport-fit=cover");
  });

  it("reads the same screen in either order", () => {
    assert.equal(tabletViewport(1180, 820, false), tabletViewport(820, 1180, false));
  });
});
