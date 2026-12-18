// The device, from its pointer and screen, and the iPad's viewport (UX-216, UX-220, UX-221).
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { deviceOf, tabletViewport } from "./device.ts";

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

describe("deviceOf", () => {
  it("is a tablet with a coarse pointer and a shorter side of 760 CSS px or more (UX-216)", () => {
    assert.equal(deviceOf(true, false, 820), "tablet");
    assert.equal(deviceOf(true, false, 760), "tablet");
    assert.equal(deviceOf(true, true, 760), "tablet");
  });

  it("is a phone with a coarse pointer on a smaller screen", () => {
    assert.equal(deviceOf(true, false, 759), "phone");
    assert.equal(deviceOf(true, false, 402), "phone");
  });

  it("is a laptop with a fine pointer that is not a tablet, and a phone with neither pointer", () => {
    assert.equal(deviceOf(false, true, 800), "laptop");
    assert.equal(deviceOf(true, true, 402), "laptop");
    assert.equal(deviceOf(false, false, 1280), "phone");
  });
});
