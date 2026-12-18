// The page's build (docs/design.md, section 4.3). The page is not bundled: tsc writes one module for each source file,
// and this copies the rest beside them. RFC 2119 keywords; the capitals are load-bearing.
//
//   node tools/build-page.ts [--out <dir>]
//
// Writes dist/page: index.html with its import map, its style sheets and the icons it embeds; manifest.webmanifest;
// css/<part>.css, one for each part, every one loaded at start (UX-268); js/page/ and js/shared/ from tsc;
// js/vendor/, Preact's own ES modules; fonts/, the typeface; icons/, the manifest's icons. Every path is on the
// page's own origin, in one of the forms of api.md 3. Exit 0 when built, 1 when a step failed.
import { spawnSync } from "node:child_process";
import { cpSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import process from "node:process";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";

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

  const parts = sheets();
  mkdirSync(join(out, "css"), { recursive: true });
  for (const part of parts) {
    cpSync(join(ROOT, "page", part, `${part}.css`), join(out, "css", `${part}.css`));
  }

  mkdirSync(join(out, "fonts"), { recursive: true });
  cpSync(join(ROOT, "third_party/inter/InterVariable-latin.woff2"), join(out, "fonts/InterVariable-latin.woff2"));

  mkdirSync(join(out, "js/vendor"), { recursive: true });
  const imports: Record<string, string> = {};
  for (const file of VENDOR) {
    const code = readFileSync(join(ROOT, file.from), "utf8").replace(SOURCE_MAP_LINE, "\n");
    writeFileSync(join(out, "js/vendor", file.to), code);
    imports[file.specifier] = `/js/vendor/${file.to}`;
  }

  mkdirSync(join(out, "icons"), { recursive: true });
  cpSync(join(ROOT, "design/logo/swimcoach-512.png"), join(out, "icons/swimcoach-512.png"));

  const template = readFileSync(join(ROOT, "page/static/index.html"), "utf8");
  const html = fill(template, {
    MARK_SVG: markUri(),
    TOUCH_PNG: touchUri(),
    STYLESHEETS: parts.map((part) => `<link rel="stylesheet" href="/css/${part}.css">`).join("\n"),
    IMPORT_MAP: JSON.stringify({ imports }),
  });
  writeFileSync(join(out, "index.html"), html);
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
