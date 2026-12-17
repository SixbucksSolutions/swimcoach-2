// Checks the map in docs/design.md section 6 against the contract: every section of the contract and every live
// row of the UX ledger MUST be mapped exactly once, to a part the design's list of parts names.
//
//   node tools/design-map/check.ts [--contract <dir>] [--design <file>]
//
// The defaults are contract/ and docs/design.md, from the folder it runs in. Exit 0 when the map matches, 1 when it
// does not, 2 when the arguments or the files cannot be read. It needs nothing but Node 26.
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative, sep } from "node:path";
import process from "node:process";
import { parseArgs } from "node:util";

/** What the check found: one sentence per problem, and the counts when there are none. */
export interface MapResult {
  readonly problems: readonly string[];
  readonly parts: number;
  readonly sections: number;
  readonly liveRows: number;
}

/** The headings that are sections: "## " and "### ", outside fenced code. */
const HEADING = /^(#{2,3}) (.+)$/u;
const FENCE = /^(```|~~~)/u;
const UX_ID = /^UX-\d{3}$/u;
/** The part that holds the copied contract. A ledger row is built by code, so it never belongs to it. */
const COPY = "copy";
const WHOLE_SCHEMA = "The whole schema";
const LEDGER = "ux-ledger.md";
/** Folders of the contract that hold no sections: 1.0's code, which 2.0 does not copy, and example bodies. */
const SKIPPED_FOLDERS = new Set(["tools", "examples"]);

function plain(text: string): string {
  return text.replaceAll("`", "").trim();
}

/** The cells of one Markdown table row, without their backticks. */
function cells(line: string): string[] {
  const inner = line.trim().replace(/^\|/u, "").replace(/\|$/u, "");
  return inner.split("|").map(plain);
}

/** The body rows of the one table between `<!-- design-map:<name>:start -->` and its end marker. */
function table(design: string, name: string, problems: string[]): string[][] {
  const start = `<!-- design-map:${name}:start -->`;
  const end = `<!-- design-map:${name}:end -->`;
  const from = design.indexOf(start);
  const to = design.indexOf(end);
  if (from < 0 || to < from) {
    problems.push(`The design has no table between ${start} and ${end}.`);
    return [];
  }
  const lines = design
    .slice(from + start.length, to)
    .split("\n")
    .filter((line) => line.trim().startsWith("|"));
  // The first line is the header and the second the separator.
  return lines.slice(2).map(cells);
}

/** Every file under `dir`, as paths relative to it with "/" between folders. */
function filesUnder(dir: string): string[] {
  const found: string[] = [];
  const walk = (folder: string): void => {
    for (const name of readdirSync(folder).sort()) {
      const path = join(folder, name);
      if (statSync(path).isDirectory()) {
        if (!SKIPPED_FOLDERS.has(name)) {
          walk(path);
        }
      } else {
        found.push(relative(dir, path).split(sep).join("/"));
      }
    }
  };
  walk(dir);
  return found;
}

/** Every section of the contract, as "contract/<file> :: <heading>". */
export function contractSections(contractDir: string): string[] {
  const sections: string[] = [];
  for (const file of filesUnder(contractDir)) {
    const name = `contract/${file}`;
    if (file.endsWith(".schema.json")) {
      sections.push(`${name} :: ${WHOLE_SCHEMA}`);
    } else if (file.endsWith(".md") && file !== LEDGER) {
      let fenced = false;
      for (const line of readFileSync(join(contractDir, file), "utf8").split("\n")) {
        if (FENCE.test(line)) {
          fenced = !fenced;
        } else if (!fenced) {
          const heading = HEADING.exec(line);
          if (heading?.[2] !== undefined) {
            sections.push(`${name} :: ${plain(heading[2])}`);
          }
        }
      }
    }
  }
  return sections;
}

/**
 * Every row of the ledger, with whether it is live: its last cell, V1, starts with "Yes". A row is any table line whose
 * first cell mentions UX-, however it is spaced; one whose first cell is not exactly an id is a problem, never skipped.
 */
export function ledgerRows(contractDir: string, problems: string[] = []): Map<string, boolean> {
  const rows = new Map<string, boolean>();
  for (const line of readFileSync(join(contractDir, LEDGER), "utf8").split("\n")) {
    if (!line.trim().startsWith("|")) {
      continue;
    }
    const row = cells(line);
    const id = row[0] ?? "";
    if (!/UX-/iu.test(id)) {
      continue;
    }
    if (!UX_ID.test(id) || row.length < 2) {
      problems.push(`The ledger has a row that cannot be read: ${line.trim()}`);
    } else if (rows.has(id)) {
      problems.push(`The ledger has the row ${id} twice.`);
    } else {
      rows.set(id, (row.at(-1) ?? "").startsWith("Yes"));
    }
  }
  return rows;
}

function counts(keys: readonly string[]): Map<string, number> {
  const seen = new Map<string, number>();
  for (const key of keys) {
    seen.set(key, (seen.get(key) ?? 0) + 1);
  }
  return seen;
}

/** Holds the design's map to the contract in `contractDir`. */
export function checkMap(contractDir: string, design: string): MapResult {
  const problems: string[] = [];

  const partRows = table(design, "parts", problems);
  const parts = new Set<string>();
  for (const [part] of partRows) {
    if (part === undefined || part === "") {
      problems.push("A row of the parts table names no part.");
    } else if (parts.has(part)) {
      problems.push(`The part ${part} is listed twice.`);
    } else {
      parts.add(part);
    }
  }
  const knownPart = (part: string | undefined, what: string): void => {
    if (part === undefined || !parts.has(part)) {
      problems.push(`${what} is mapped to ${part ?? "nothing"}, which is not a part of section 2.1.`);
    }
  };

  const sections = contractSections(contractDir);
  const sectionMap = table(design, "contract", problems);
  for (const [file, section, part] of sectionMap) {
    knownPart(part, `The section ${file} :: ${section}`);
  }
  const mapped = counts(sectionMap.map(([file, section]) => `${file} :: ${section}`));
  const real = new Set(sections);
  for (const section of sections) {
    const times = mapped.get(section) ?? 0;
    if (times !== 1) {
      problems.push(`The section ${section} is mapped ${times} times, not once.`);
    }
  }
  for (const section of mapped.keys()) {
    if (!real.has(section)) {
      problems.push(`The map names ${section}, which is not a section of the contract.`);
    }
  }

  const rows = ledgerRows(contractDir, problems);
  const live = [...rows].filter(([, isLive]) => isLive).map(([id]) => id);
  const rowMap = table(design, "ledger", problems);
  for (const [id, part] of rowMap) {
    knownPart(part, `The row ${id}`);
    if (part === COPY) {
      problems.push(`The row ${id} is mapped to ${COPY}, which builds nothing: a ledger row belongs to a part of code.`);
    }
  }
  const mappedRows = counts(rowMap.map(([id]) => id ?? ""));
  for (const id of live) {
    const times = mappedRows.get(id) ?? 0;
    if (times !== 1) {
      problems.push(`The live row ${id} is mapped ${times} times, not once.`);
    }
  }
  for (const id of mappedRows.keys()) {
    if (!rows.has(id)) {
      problems.push(`The map names ${id}, which is not a row of the ledger.`);
    } else if (rows.get(id) !== true) {
      problems.push(`The map names ${id}, which is not live: superseded or retired.`);
    }
  }

  // A check that found nothing to check proves nothing: say so instead of passing.
  if (sections.length === 0) {
    problems.push(`No section was found in ${contractDir}.`);
  }
  if (live.length === 0) {
    problems.push(`No live row was found in ${join(contractDir, LEDGER)}.`);
  }
  return { problems, parts: parts.size, sections: sections.length, liveRows: live.length };
}

function main(): number {
  let values: { contract?: string; design?: string };
  try {
    ({ values } = parseArgs({
      options: { contract: { type: "string" }, design: { type: "string" } },
      strict: true,
    }));
  } catch (error) {
    process.stderr.write(`${error instanceof Error ? error.message : "The arguments cannot be read."}\n`);
    process.stderr.write("Usage: node tools/design-map/check.ts [--contract <dir>] [--design <file>]\n");
    return 2;
  }
  const contractDir = values.contract ?? "contract";
  const designFile = values.design ?? join("docs", "design.md");
  let result: MapResult;
  try {
    result = checkMap(contractDir, readFileSync(designFile, "utf8"));
  } catch (error) {
    process.stderr.write(`${error instanceof Error ? error.message : "A file cannot be read."}\n`);
    return 2;
  }
  if (result.problems.length > 0) {
    for (const problem of result.problems) {
      process.stderr.write(`${problem}\n`);
    }
    process.stderr.write(`The map in ${designFile} does not match ${contractDir}: ${result.problems.length} problems.\n`);
    return 1;
  }
  process.stdout.write(`Parts: ${result.parts}.\n`);
  process.stdout.write(`Contract sections: ${result.sections}, each mapped once.\n`);
  process.stdout.write(`Live ledger rows: ${result.liveRows}, each mapped once.\n`);
  return 0;
}

if (import.meta.main) {
  process.exitCode = main();
}
