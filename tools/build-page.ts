// The page's build (docs/design.md, section 4.3). The page is not bundled: tsc writes one module for each source file,
// and this copies the rest beside them. RFC 2119 keywords; the capitals are load-bearing.
//
//   node tools/build-page.ts [--out <dir>]
//
// Writes dist/page: index.html with its import map, its style sheets, a preload of every module the page imports, and
// the icons it embeds; manifest.webmanifest; css/<part>.css, one for each part that has a
// sheet, every one loaded at start (UX-268); js/page/ and js/shared/ from tsc, only the modules the page loads;
// js/vendor/, Preact's own ES modules;
// fonts/, the typeface; icons/, the manifest's icons. Every path is on the page's own origin, and every file but
// index.html is one the Worker serves (shared/page-files.ts): the build fails on any other. Exit 0 when built, 1
// when a step failed.
//
// Every preloaded module MUST be asked for by its version, `<path>?v=<hash of its bytes>`: WebKit runs a preloaded
// module it already holds on a reload without asking the server (measured 2026-12-18, localswim #0146), so only a name
// that changes with the bytes keeps a load after a release to that release's files (UX-268). index.html, which the
// browser asks about on every load, names each version: the module script's, and the import map's for every other
// module. The typeface MUST NOT be preloaded: a preload under its plain path would be reused as a module is, and the
// browser suite's UX-107 case holds the font by a path that ends in .woff2, which a version would escape.
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { cpSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import process from "node:process";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { FONT_FILE, FONT_PATH, INDEX_FILE, isPageFile } from "../shared/page-files.ts";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");

/** The frame's sheet first, then every other part's, by name. */
const FIRST_SHEET = "frame";

/** Preact's own ES module files, and the names the import map gives them. Each name ends in .js (api.md 3). */
const VENDOR = [
  { specifier: "preact", from: "node_modules/preact/dist/preact.mjs", to: "preact.js" },
  { specifier: "preact/hooks", from: "node_modules/preact/hooks/dist/hooks.mjs", to: "preact-hooks.js" },
  {
    specifier: "preact/jsx-runtime",
    from: "node_modules/preact/jsx-runtime/dist/jsxRuntime.mjs",
    to: "preact-jsx-runtime.js",
  },
] as const;

const SOURCE_MAP_LINE = /\n?\/\/# sourceMappingURL=\S+\s*$/u;

/** The module index.html loads; it imports every other module at start (UX-268). */
const MAIN_MODULE = "/js/page/main.js";

/**
 * A static import or re-export, as tsc and Preact write them: `import { a } from "./b.js"`, `import{a as b}from"c"`,
 * `export * from "./d.js"` and `import "./e.js"`. A type import is gone from tsc's output.
 */
const STATIC_IMPORT = /(?:^|[;}])\s*(?:import|export)\s*(?:[\w$\s{},*]*?\bfrom\s*)?"([^"]+)"/gmu;

/** A dynamic import, which the page MUST NOT use: what it loads would not be preloaded. */
const DYNAMIC_IMPORT = /\bimport\s*\(/u;

/** How many hexadecimal digits of a file's SHA-256 its version keeps. */
const VERSION_DIGITS = 16;

/** A built file's path with its version: `<path>?v=<hash of its bytes>`. */
export function versioned(out: string, path: string): string {
  const hash = createHash("sha256").update(readFileSync(join(out, path))).digest("hex");
  return `${path}?v=${hash.slice(0, VERSION_DIGITS)}`;
}

/** The parts that have a style sheet of their own: page/<part>/<part>.css. */
function sheets(): string[] {
  const names = readdirSync(join(ROOT, "page")).filter((name) => {
    const file = join(ROOT, "page", name, `${name}.css`);
    try {
      return statSync(file).isFile();
    } catch {
      return false;
    }
  });
  return names.sort((a, b) => {
    if (a === FIRST_SHEET) {
      return -1;
    }
    if (b === FIRST_SHEET) {
      return 1;
    }
    return a < b ? -1 : 1;
  });
}

/** The mark as a data URI, from its one definition (design/logo/README.md): comments out, every # encoded. */
function markUri(): string {
  const svg = readFileSync(join(ROOT, "design/logo/swimcoach.svg"), "utf8")
    .replaceAll(/<!--[\s\S]*?-->/gu, "")
    .replaceAll(/\s+/gu, " ")
    .replaceAll(/> </gu, "><")
    .trim();
  return `data:image/svg+xml,${encodeURIComponent(svg)}`;
}

/** The home-screen icon as a data URI: every served path sits behind Access (UX-166). */
function touchUri(): string {
  const png = readFileSync(join(ROOT, "design/logo/swimcoach-touch-180.png"));
  return `data:image/png;base64,${png.toString("base64")}`;
}

function fill(template: string, values: Readonly<Record<string, string>>): string {
  let text = template;
  for (const [name, value] of Object.entries(values)) {
    text = text.replaceAll(`@${name}@`, value);
  }
  const left = /@[A-Z_]+@/u.exec(text);
  if (left !== null) {
    throw new Error(`index.html still holds ${left[0]}.`);
  }
  return text;
}

/**
 * Every module the page loads, by its path, main's first, then each module's imports, nearest first: the modules the
 * browser would otherwise find one import at a time. A bare specifier is resolved by the import map.
 */
export function moduleGraph(out: string, imports: Readonly<Record<string, string>>): string[] {
  const seen = new Set<string>([MAIN_MODULE]);
  const queue = [MAIN_MODULE];
  for (let next = queue.shift(); next !== undefined; next = queue.shift()) {
    const text = readFileSync(join(out, next), "utf8");
    if (DYNAMIC_IMPORT.test(text)) {
      throw new Error(`${next} imports a module dynamically, which the page's preloads cannot name.`);
    }
    for (const [, fileName = ""] of text.matchAll(STATIC_IMPORT)) {
      const path = fileName.startsWith(".") ? new URL(fileName, `https://page${next}`).pathname : imports[fileName];
      if (path === undefined) {
        throw new Error(`${next} imports ${fileName}, which neither a path nor the import map names.`);
      }
      if (!seen.has(path)) {
        seen.add(path);
        queue.push(path);
      }
    }
  }
  return [...seen];
}

/** Every file the build wrote, by its path on the page's origin. */
function written(dir: string, out: string = dir): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? written(path, out) : [`/${relative(out, path).replaceAll("\\", "/")}`];
  });
}

/**
 * Deletes every module tsc wrote that the page never loads, such as the shared modules only the Worker or the command
 * imports, so that the Worker serves none of them: a GET of one is 404, as of any name the build does not write.
 */
function pruneUnloaded(out: string, modules: readonly string[]): void {
  const loaded = new Set(modules);
  for (const path of written(join(out, "js"), out)) {
    if (!loaded.has(path)) {
      rmSync(join(out, path));
    }
  }
}

/** The build MUST NOT write a file the Worker would answer 404 (shared/page-files.ts). */
export function checkServed(out: string): void {
  for (const path of written(out)) {
    if (path !== `/${INDEX_FILE}` && !isPageFile(path)) {
      throw new Error(`The build wrote ${path}, which the Worker would answer 404 (shared/page-files.ts).`);
    }
  }
}

function tsc(out: string): void {
  const result = spawnSync(
    process.execPath,
    [
      join(ROOT, "node_modules/typescript/bin/tsc"),
      "-p",
      join(ROOT, "page"),
      "--noEmit",
      "false",
      "--composite",
      "false",
      "--declaration",
      "false",
      "--rootDir",
      ROOT,
      "--tsBuildInfoFile",
      "null",
      "--outDir",
      join(out, "js"),
    ],
    { stdio: "inherit" },
  );
  if (result.status !== 0) {
    throw new Error("tsc could not build the page.");
  }
}

export function buildPage(out: string): void {
  rmSync(out, { recursive: true, force: true });
  mkdirSync(out, { recursive: true });
  tsc(out);
  cpSync(join(ROOT, "page/static"), out, { recursive: true });

  mkdirSync(join(out, "fonts"), { recursive: true });
  cpSync(join(ROOT, "third_party/inter", FONT_FILE), join(out, FONT_PATH));

  const parts = sheets();
  mkdirSync(join(out, "css"), { recursive: true });
  let fontNamed = false;
  for (const part of parts) {
    const sheet = readFileSync(join(ROOT, "page", part, `${part}.css`), "utf8");
    fontNamed ||= sheet.includes(`url("${FONT_PATH}")`);
    writeFileSync(join(out, "css", `${part}.css`), sheet);
  }
  if (!fontNamed) {
    throw new Error(`No style sheet names the typeface as url("${FONT_PATH}"), the path the build writes it to.`);
  }

  mkdirSync(join(out, "js/vendor"), { recursive: true });
  const imports: Record<string, string> = {};
  for (const file of VENDOR) {
    const code = readFileSync(join(ROOT, file.from), "utf8").replace(SOURCE_MAP_LINE, "\n");
    writeFileSync(join(out, "js/vendor", file.to), code);
    imports[file.specifier] = `/js/vendor/${file.to}`;
  }

  mkdirSync(join(out, "icons"), { recursive: true });
  cpSync(join(ROOT, "design/logo/swimcoach-512.png"), join(out, "icons/swimcoach-512.png"));

  const modules = moduleGraph(out, imports);
  // Every file written so far is held to the list before any is pruned, so a module the page never loads still fails
  // the build when the Worker would answer its name 404.
  checkServed(out);
  pruneUnloaded(out, modules);
  const versions = new Map(modules.map((path) => [path, versioned(out, path)]));
  const map: Record<string, string> = {};
  for (const [specifier, path] of Object.entries(imports)) {
    map[specifier] = versions.get(path) ?? versioned(out, path);
  }
  for (const [path, version] of versions) {
    if (path !== MAIN_MODULE) {
      map[path] = version;
    }
  }
  const preloads = [...versions.values()].map((version) => `<link rel="modulepreload" href="${version}">`);
  const template = readFileSync(join(ROOT, "page/static", INDEX_FILE), "utf8");
  const html = fill(template, {
    MARK_SVG: markUri(),
    TOUCH_PNG: touchUri(),
    STYLESHEETS: parts.map((part) => `<link rel="stylesheet" href="/css/${part}.css">`).join("\n"),
    IMPORT_MAP: JSON.stringify({ imports: map }),
    MAIN_MODULE: versions.get(MAIN_MODULE) ?? MAIN_MODULE,
    PRELOADS: preloads.join("\n"),
  });
  writeFileSync(join(out, INDEX_FILE), html);
  checkServed(out);
}

function main(): number {
  const { values } = parseArgs({ options: { out: { type: "string" } } });
  const out = resolve(values.out ?? join(ROOT, "dist/page"));
  try {
    buildPage(out);
  } catch (error) {
    process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`);
    return 1;
  }
  process.stdout.write(`Built the page in ${out}.\n`);
  return 0;
}

if (import.meta.main) {
  process.exitCode = main();
}
