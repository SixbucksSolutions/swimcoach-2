// Every class, id, custom property and attribute the browser and live suites name is in
// contract/page-hooks.md, and every one there is used (hook-names.ts).
import assert from "node:assert/strict";
import { globSync, readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import { checkNames } from "./hook-names.ts";

const ROOT = fileURLToPath(new URL("../../../", import.meta.url));
const DOCUMENT = readFileSync(`${ROOT}contract/page-hooks.md`, "utf8");
const FILES = globSync("acceptance/{ui,live}/**/*.ts", { cwd: ROOT });
const SUITES = new Map(
  FILES.filter((file) => !file.includes("selftest")).map((file) => [
    file,
    readFileSync(`${ROOT}${file}`, "utf8"),
  ]),
);

// biome-ignore-start lint/security/noSecrets: lines of cases; their punctuation reads as high entropy.
// biome-ignore-start lint/suspicious/noTemplateCurlyInString: the lines hold templates of their own.
/** A line of a case, and the name in it that no table has. */
const PLANTS: readonly (readonly [string, string])[] = [
  ['page.locator("#pages .planted");', ".planted"],
  ["page.locator(`.pc:not(.planted) >> nth=${i}`);", ".planted"],
  ["page.evaluate(`(() => { look(); return q('.planted'); })()`);", ".planted"],
  ["page.evaluate(\"document.body.classList.contains('planted')\");", ".planted"],
  ['page.locator("button#planted");', "#planted"],
  ['page.locator(`#pages ${wide ? "#planted" : ""} b`);', "#planted"],
  ["page.evaluate(`q(${JSON.stringify(`${box} #planted`)})`);", "#planted"],
  ['token(page, "--planted");', "--planted"],
  ["page.evaluate(`getComputedStyle(el).getPropertyValue('--planted')`);", "--planted"],
  ["page.locator('.pc[planted]');", "[planted]"],
  ['page.locator(`svg[planted="${label}"]`);', "[planted]"],
  ['dot.getAttribute("planted");', "[planted]"],
];
// biome-ignore-end lint/suspicious/noTemplateCurlyInString: the lines end here.
// biome-ignore-end lint/security/noSecrets: the lines end here.

describe("The names in page-hooks.md", () => {
  it("are every one the suites use, and no other", () => {
    assert.ok(SUITES.size > 40, "The suites were found.");
    assert.deepEqual(checkNames(SUITES, DOCUMENT), []);
  });

  for (const [line, name] of PLANTS) {
    it(`miss ${name} in: ${line}`, () => {
      const text = `// It's a comment.\n/["'\`]/u.test(a);\n${line}\n`;
      assert.deepEqual(checkNames(new Map([...SUITES, ["planted.ts", text]]), DOCUMENT), [
        `planted.ts:3: \`${name}\` is not in contract/page-hooks.md.`,
      ]);
    });
  }

  for (const name of [".planted", "#planted", "--planted"]) {
    it(`are reported when no case uses one: ${name}`, () => {
      const document = `| Hook | Marks |\n| --- | --- |\n| \`${name}\` | Nothing |\n\n${DOCUMENT}`;
      assert.deepEqual(checkNames(SUITES, document), [
        `contract/page-hooks.md:3: no case uses \`${name}\`.`,
      ]);
    });
  }
});
