// Shows that tools/design-map/check.ts finds what it looks for: each way a map can be wrong fails it.
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, describe, it } from "node:test";
import { checkMap } from "./check.ts";

const root = mkdtempSync(join(tmpdir(), "design-map-"));
after(() => rmSync(root, { recursive: true, force: true }));

/** A small contract: two documents, a schema, a ledger with live, superseded and retired rows, and a tools folder. */
function contract(extraRows: readonly string[] = []): string {
  const dir = mkdtempSync(join(root, "contract-"));
  mkdirSync(join(dir, "schemas"));
  mkdirSync(join(dir, "tools"));
  writeFileSync(
    join(dir, "api.md"),
    ["# API", "", "## 1. Conventions", "", "```text", "## Not a section", "```", "", "### 1.1 `Body`", ""].join("\n"),
  );
  writeFileSync(join(dir, "README.md"), "# Contract\n\n## Index\n");
  writeFileSync(join(dir, "tools", "notes.md"), "## Not copied to 2.0\n");
  writeFileSync(join(dir, "schemas", "report.schema.json"), "{}\n");
  writeFileSync(
    join(dir, "ux-ledger.md"),
    [
      "# UX ledger",
      "",
      "## A. Area",
      "",
      "| ID | State | Rule | Render | Check | V1 |",
      "| --- | --- | --- | --- | --- | --- |",
      "| UX-001 | Old | c3 | - | manual | No: superseded by UX-002 |",
      "| UX-002 | New | c3 | - | manual | Yes |",
      "| UX-003 | Gone | c3 | - | manual | No: retired |",
      "| UX-004 | Kept | c3 | - | manual | Yes, Terry 2026-11-14 |",
      ...extraRows,
      "",
    ].join("\n"),
  );
  return dir;
}

interface Maps {
  readonly parts?: readonly string[];
  readonly sections?: readonly (readonly [string, string, string])[];
  readonly rows?: readonly (readonly [string, string])[];
}

const GOOD_SECTIONS = [
  ["`contract/README.md`", "Index", "`copy`"],
  ["`contract/api.md`", "1. Conventions", "`api`"],
  ["`contract/api.md`", "1.1 Body", "`rules`"],
  ["`contract/schemas/report.schema.json`", "The whole schema", "`rules`"],
] as const;
const GOOD_ROWS = [
  ["UX-002", "`frame`"],
  ["UX-004", "`overview`"],
] as const;

function design(maps: Maps = {}): string {
  const parts = maps.parts ?? ["`copy`", "`api`", "`rules`", "`frame`", "`overview`"];
  const sections = maps.sections ?? GOOD_SECTIONS;
  const rows = maps.rows ?? GOOD_ROWS;
  return [
    "# Design",
    "",
    "<!-- design-map:parts:start -->",
    "| Part | Folder |",
    "| --- | --- |",
    ...parts.map((part) => `| ${part} | somewhere |`),
    "<!-- design-map:parts:end -->",
    "",
    "<!-- design-map:contract:start -->",
    "| File | Section | Part |",
    "| --- | --- | --- |",
    ...sections.map(([file, section, part]) => `| ${file} | ${section} | ${part} |`),
    "<!-- design-map:contract:end -->",
    "",
    "<!-- design-map:ledger:start -->",
    "| Row | Part | What |",
    "| --- | --- | --- |",
    ...rows.map(([id, part]) => `| ${id} | ${part} | words |`),
    "<!-- design-map:ledger:end -->",
    "",
  ].join("\n");
}

function problemsOf(maps: Maps): readonly string[] {
  return checkMap(contract(), design(maps)).problems;
}

describe("The design map check", () => {
  it("Passes a map that holds every section and live row once, and counts them", () => {
    const result = checkMap(contract(), design());
    assert.deepEqual(result.problems, []);
    assert.equal(result.sections, 4);
    assert.equal(result.liveRows, 2);
    assert.equal(result.parts, 5);
  });

  it("Fails a live row that is not mapped", () => {
    assert.deepEqual(problemsOf({ rows: [["UX-002", "`frame`"]] }), [
      "The live row UX-004 is mapped 0 times, not once.",
    ]);
  });

  it("Fails a live row mapped twice", () => {
    assert.deepEqual(problemsOf({ rows: [...GOOD_ROWS, ["UX-002", "`overview`"]] }), [
      "The live row UX-002 is mapped 2 times, not once.",
    ]);
  });

  it("Fails a superseded row, a retired row and a row the ledger does not have", () => {
    assert.deepEqual(
      problemsOf({ rows: [...GOOD_ROWS, ["UX-001", "`frame`"], ["UX-003", "`frame`"], ["UX-999", "`frame`"]] }),
      [
        "The map names UX-001, which is not live: superseded or retired.",
        "The map names UX-003, which is not live: superseded or retired.",
        "The map names UX-999, which is not a row of the ledger.",
      ],
    );
  });

  it("Fails a live row mapped to copy, which builds nothing", () => {
    assert.deepEqual(problemsOf({ rows: [["UX-002", "`frame`"], ["UX-004", "`copy`"]] }), [
      "The row UX-004 is mapped to copy, which builds nothing: a ledger row belongs to a part of code.",
    ]);
  });

  it("Reads a ledger row however it is spaced, and fails one it cannot read", () => {
    const loose = contract(["|UX-005 |Tight| c3 | - | manual |Yes|"]);
    assert.deepEqual(checkMap(loose, design()).problems, ["The live row UX-005 is mapped 0 times, not once."]);
    const broken = contract(["| UX-06 | Typo | c3 | - | manual | Yes |", "| UX-002 | Again | c3 | - | manual | Yes |"]);
    assert.deepEqual(checkMap(broken, design()).problems, [
      "The ledger has a row that cannot be read: | UX-06 | Typo | c3 | - | manual | Yes |",
      "The ledger has the row UX-002 twice.",
    ]);
  });

  it("Fails a section that is not mapped, and one mapped twice", () => {
    const sections = GOOD_SECTIONS.filter(([, section]) => section !== "Index");
    assert.deepEqual(problemsOf({ sections: [...sections, GOOD_SECTIONS[1]] }), [
      "The section contract/README.md :: Index is mapped 0 times, not once.",
      "The section contract/api.md :: 1. Conventions is mapped 2 times, not once.",
    ]);
  });

  it("Fails a section the contract does not have, such as a heading inside fenced code or in contract/tools", () => {
    assert.deepEqual(
      problemsOf({
        sections: [
          ...GOOD_SECTIONS,
          ["`contract/api.md`", "Not a section", "`api`"],
          ["`contract/tools/notes.md`", "Not copied to 2.0", "`copy`"],
        ],
      }),
      [
        "The map names contract/api.md :: Not a section, which is not a section of the contract.",
        "The map names contract/tools/notes.md :: Not copied to 2.0, which is not a section of the contract.",
      ],
    );
  });

  it("Fails a part that section 2.1 does not list, and a part listed twice", () => {
    assert.deepEqual(problemsOf({ parts: ["`copy`", "`api`", "`rules`", "`frame`", "`frame`"] }), [
      "The part frame is listed twice.",
      "The row UX-004 is mapped to overview, which is not a part of section 2.1.",
    ]);
  });

  it("Fails a design that lacks a table", () => {
    const result = checkMap(contract(), design().replace("<!-- design-map:ledger:end -->", ""));
    assert.ok(result.problems.includes("The design has no table between <!-- design-map:ledger:start --> and <!-- design-map:ledger:end -->."));
  });

  it("Fails when it finds nothing to check, instead of passing", () => {
    const empty = mkdtempSync(join(root, "empty-"));
    writeFileSync(join(empty, "ux-ledger.md"), "# UX ledger\n");
    const result = checkMap(empty, design({ sections: [], rows: [] }));
    assert.ok(result.problems.includes(`No section was found in ${empty}.`));
    assert.ok(result.problems.includes(`No live row was found in ${join(empty, "ux-ledger.md")}.`));
  });
});
