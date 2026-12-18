// The values the frame's script and its style sheet, or index.html, both write: the breaths' names and cycle, the
// displays' gray, and the phone's viewport. Each is written on both sides, and this test fails when they drift apart.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { BREATH_ANIMATIONS, CYCLE_MS } from "./breath.ts";
import { PHONE_VIEWPORT } from "./device.ts";
import { CLEAR, GRAY } from "./fade.ts";

const FRAME_CSS = readFileSync(new URL("frame.css", import.meta.url), "utf8");
const INDEX_HTML = readFileSync(new URL("../static/index.html", import.meta.url), "utf8");

/** The declarations of the one rule of frame.css with exactly this selector. */
function ruleOf(selector: string): string {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/gu, "\\$&");
  const found = [...FRAME_CSS.matchAll(new RegExp(`(?:^|\\n)${escaped} \\{([^}]*)\\}`, "gu"))];
  assert.equal(found.length, 1, `frame.css has one rule for ${selector}.`);
  return found[0]?.[1] ?? "";
}

describe("the breath, in frame.css", () => {
  it("has the @keyframes of each breath the script looks for", () => {
    for (const name of BREATH_ANIMATIONS) {
      assert.match(FRAME_CSS, new RegExp(`@keyframes ${name} \\{`, "u"), name);
    }
  });

  it("runs the dot's and the cards' breaths by those names, a cycle of CYCLE_MS, 40 times", () => {
    const [dot, card] = BREATH_ANIMATIONS;
    assert.match(ruleOf("#phone.live #health i"), new RegExp(`animation: ${String(dot)} ${String(CYCLE_MS)}ms ease-in-out 40;`, "u"));
    assert.match(ruleOf("#phone.live .breath"), new RegExp(`animation: ${String(card)} ${String(CYCLE_MS)}ms ease-in-out 40;`, "u"));
  });
});

describe("the displays' gray, in frame.css", () => {
  it("is the look the fade ends on", () => {
    const gray = ruleOf("#pages.gray");
    assert.match(gray, new RegExp(`opacity: ${String(GRAY.opacity)};`, "u"));
    assert.match(gray, new RegExp(`filter: ${String(GRAY.filter).replace(/[()]/gu, "\\$&")};`, "u"));
  });

  it("fades from or to the displays as drawn, which frame.css does not dim or gray", () => {
    assert.deepEqual(CLEAR, { opacity: 1, filter: "grayscale(0)" });
    assert.doesNotMatch(ruleOf("#pages"), /opacity|filter/u);
  });
});

describe("the phone's viewport", () => {
  it("is index.html's own", () => {
    assert.match(INDEX_HTML, new RegExp(`<meta name="viewport" content="${PHONE_VIEWPORT}">`, "u"));
  });
});
