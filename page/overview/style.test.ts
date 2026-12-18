// The numbers overview.css writes that model.ts also works with: the style sheet and the script cannot share code, so
// model.ts holds each rule once and this test holds the style sheet's numbers to it (localswim #0148).
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import {
  CARD_PAD_Y,
  DONE_LINE_FONT,
  DONE_LINE_HEIGHT,
  DONE_LINE_PAD,
  DONE_ROOM,
  GAP,
  HAND_EDGE,
  HAND_REACH,
  RTR_MAX,
  RTR_MIN,
  rtrSize,
} from "./model.ts";

const CSS = readFileSync(new URL("./overview.css", import.meta.url), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");

/** The declarations of the one rule whose selector is exactly `selector`. */
function rule(selector: string): ReadonlyMap<string, string> {
  const found: Map<string, string>[] = [];
  for (const match of CSS.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    const selectors = (match[1] ?? "").split(",").map((part) => part.trim().replace(/\s+/g, " "));
    if (!selectors.includes(selector)) {
      continue;
    }
    const declarations = new Map<string, string>();
    for (const declaration of (match[2] ?? "").split(";")) {
      const colon = declaration.indexOf(":");
      if (colon > 0) {
        declarations.set(declaration.slice(0, colon).trim(), declaration.slice(colon + 1).trim());
      }
    }
    found.push(declarations);
  }
  assert.equal(found.length, 1, `overview.css MUST have exactly one rule for ${selector}.`);
  return found[0] as Map<string, string>;
}

function value(selector: string, property: string): string {
  const declared = rule(selector).get(property);
  assert.ok(declared !== undefined, `overview.css's ${selector} MUST set ${property}.`);
  return declared;
}

/** A length in px, or a plain number, written as the whole value: "10px" is 10, "1.3" is 1.3. */
function number(text: string, unit: "px" | ""): number {
  const match = new RegExp(`^(-?[0-9.]+)${unit}$`).exec(text);
  assert.ok(match !== null, `"${text}" MUST be one number${unit === "" ? "" : ` in ${unit}`}.`);
  return Number(match[1]);
}

/** The first of a padding shorthand's lengths: the padding above and below. */
function padY(selector: string): number {
  const first = value(selector, "padding").split(/\s+/)[0] ?? "";
  return number(first, "px");
}

describe("overview.css against model.ts", () => {
  it("finds a rule it is pointed at, and refuses one that is not there", () => {
    assert.equal(value(".ov > .cards", "display"), "flex");
    assert.throws(() => rule(".ov > .no-such-rule"));
  });

  it("puts GAP between two slots", () => {
    assert.equal(number(value(".ov > .cards", "gap"), "px"), GAP);
  });

  it("leaves the GO CODE REVIEW line the room DONE_ROOM counts: GAP above it and the line itself (UX-175)", () => {
    assert.equal(number(value(".ov > .donebar", "padding-top"), "px"), GAP);
    const line = ".ov .donebar .doneline";
    assert.equal(number(value(line, "font-size"), "px"), DONE_LINE_FONT);
    assert.equal(number(value(line, "line-height"), ""), DONE_LINE_HEIGHT);
    assert.equal(padY(line), DONE_LINE_PAD);
    assert.equal(DONE_ROOM, Math.round(GAP + DONE_LINE_FONT * DONE_LINE_HEIGHT + 2 * DONE_LINE_PAD));
  });

  it("sizes the RTR as rtrSize does, at every slot height (UX-145)", () => {
    assert.equal(padY(".ov .cards > .pc"), CARD_PAD_Y);
    const size = value(".ov .pc .rt", "font-size");
    const match =
      /^clamp\(([0-9.]+)px, calc\(\(([0-9.]+)cqh - ([0-9.]+)px\) \/ ([0-9.]+)\), ([0-9.]+)px\)$/.exec(size);
    assert.ok(match !== null, `The .rt rule's font-size MUST keep the form this test reads: ${size}`);
    const [least, half, less, over, most] = match.slice(1).map(Number) as [number, number, number, number, number];
    assert.equal(least, RTR_MIN);
    assert.equal(most, RTR_MAX);
    assert.equal(over, HAND_REACH);
    // 50cqh less 4 px is half the Card's height less HAND_EDGE: the container is the Card's content box.
    assert.equal(half, 50);
    assert.equal(less, HAND_EDGE - CARD_PAD_Y);
    for (let slot = 40; slot <= 320; slot += 0.37) {
      // The style sheet's value, from the Card's height as WebKit lays it out, in 64ths of a px.
      const height = Math.floor(slot * 64) / 64;
      const cqh = (height - 2 * CARD_PAD_Y) / 100;
      const css = Math.min(most, Math.max(least, (half * cqh - less) / over));
      assert.ok(Math.abs(css - rtrSize(slot)) < 1e-9, `At a ${String(slot)} px slot: ${String(css)} against ${String(rtrSize(slot))}.`);
    }
  });
});
