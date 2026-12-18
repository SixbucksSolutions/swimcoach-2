// The page's build (docs/design.md, section 4.3): every file one the Worker serves (shared/page-files.ts), every path
// the page names one of them, every style sheet loaded at start, every module preloaded by its version, Preact behind
// the import map, and nothing left of the template.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, relative } from "node:path";
import { after, before, describe, it } from "node:test";
import { FONT_PATH, INDEX_FILE, isPageFile } from "../shared/page-files.ts";
import { buildPage, checkServed, moduleGraph } from "./build-page.ts";

/** A path the page names, and its version if it has one. */
function split(url: string): { path: string; version: string | undefined } {
  const [path = "", query] = url.split("?");
  return { path, version: query?.replace(/^v=/u, "") };
}

/** Writes each file under a new folder, and gives the folder. */
function folder(files: Readonly<Record<string, string>>): string {
  const dir = mkdtempSync(join(tmpdir(), "swimcoach-page-"));
  for (const [path, text] of Object.entries(files)) {
    mkdirSync(dirname(join(dir, path)), { recursive: true });
    writeFileSync(join(dir, path), text);
  }
  return dir;
}

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? files(path) : [path];
  });
}

describe("buildPage", () => {
  let out = "";
  let html = "";

  before(() => {
    out = mkdtempSync(join(tmpdir(), "swimcoach-page-"));
    buildPage(out);
    html = readFileSync(join(out, "index.html"), "utf8");
  });
  after(() => {
    rmSync(out, { recursive: true, force: true });
  });

  it("writes only files the Worker serves, and index.html, which it serves at /", () => {
    const paths = files(out).map((file) => `/${relative(out, file).replaceAll("\\", "/")}`);
    assert.ok(paths.includes(`/${INDEX_FILE}`) && paths.includes(FONT_PATH));
    for (const path of paths) {
      assert.ok(path === `/${INDEX_FILE}` || isPageFile(path), `${path} is written, but the Worker answers 404.`);
    }
  });

  it("names only files it wrote and the Worker serves, each preloaded one by the version of its bytes", () => {
    const named = [
      ...[...html.matchAll(/ (?:href|src)="(\/[^"]*)"/gu)].map((match) => match[1] ?? ""),
      ...Object.entries(
        (JSON.parse(/<script type="importmap">(.+?)<\/script>/u.exec(html)?.[1] ?? "{}") as {
          imports: Record<string, string>;
        }).imports,
      ).flat().filter((entry) => entry.startsWith("/")),
      ...files(join(out, "css")).flatMap((file) =>
        [...readFileSync(file, "utf8").matchAll(/url\("?(\/[^")]+)"?\)/gu)].map((match) => match[1] ?? ""),
      ),
    ];
    assert.ok(named.length > 40);
    for (const url of named) {
      const { path, version } = split(url);
      assert.ok(isPageFile(path), `${url} is named, but the Worker answers 404.`);
      assert.ok(statSync(join(out, path)).isFile(), `${url} is named, but not built.`);
      if (version !== undefined) {
        const hash = createHash("sha256").update(readFileSync(join(out, path))).digest("hex");
        assert.ok(hash.startsWith(version) && version.length === 16, `${url} is not the version of its bytes.`);
      }
    }
  });

  it("preloads the typeface by the version the frame's sheet asks for", () => {
    const preload = /<link rel="preload" href="([^"]+)" as="font" type="font\/woff2" crossorigin>/u.exec(html)?.[1];
    assert.ok(preload !== undefined && split(preload).path === FONT_PATH && split(preload).version !== undefined);
    assert.ok(readFileSync(join(out, "css/frame.css"), "utf8").includes(`url("${preload}")`));
  });

  it("preloads every module the page loads, by its version, and every module of the page is loaded", () => {
    const { imports } = JSON.parse(/<script type="importmap">(.+?)<\/script>/u.exec(html)?.[1] ?? "{}") as {
      imports: Record<string, string>;
    };
    const preloaded = [...html.matchAll(/<link rel="modulepreload" href="([^"]+)">/gu)].map((match) => match[1] ?? "");
    const main = /<script type="module" src="([^"]+)"><\/script>/u.exec(html)?.[1] ?? "";
    assert.equal(split(main).path, "/js/page/main.js");
    assert.equal(preloaded[0], main, "main.js is preloaded first.");
    const bare = Object.fromEntries(
      Object.entries(imports)
        .filter(([specifier]) => !specifier.startsWith("/"))
        .map(([specifier, url]) => [specifier, split(url).path]),
    );
    const graph = moduleGraph(out, bare);
    assert.deepEqual(preloaded.map((url) => split(url).path), graph);
    for (const url of preloaded.slice(1)) {
      const { path } = split(url);
      assert.equal(imports[path] ?? Object.values(imports).find((mapped) => split(mapped).path === path), url, path);
    }
    const pageModules = files(join(out, "js/page")).map((file) => `/${relative(out, file).replaceAll("\\", "/")}`);
    const vendor = files(join(out, "js/vendor")).map((file) => `/${relative(out, file).replaceAll("\\", "/")}`);
    for (const path of [...pageModules, ...vendor]) {
      assert.ok(graph.includes(path), `${path} is built, but the page never loads it.`);
    }
  });

  it("loads every part's style sheet at start, the frame's first", () => {
    const links = [...html.matchAll(/<link rel="stylesheet" href="([^"]+)">/gu)].map((match) => match[1]);
    assert.deepEqual(links, [
      "/css/frame.css",
      "/css/alerts.css",
      "/css/departed.css",
      "/css/overview.css",
      "/css/project.css",
    ]);
  });

  it("maps Preact to its own files on the page's origin, and loads main.js as a module", () => {
    const map = /<script type="importmap">(.+?)<\/script>/u.exec(html);
    assert.ok(map?.[1], "index.html holds an import map.");
    const { imports } = JSON.parse(map[1]) as { imports: Record<string, string> };
    assert.deepEqual(
      Object.keys(imports).filter((specifier) => !specifier.startsWith("/")).sort(),
      ["preact", "preact/hooks", "preact/jsx-runtime"],
    );
    for (const specifier of ["preact", "preact/hooks", "preact/jsx-runtime"]) {
      const path = split(imports[specifier] ?? "").path;
      assert.match(path, /^\/js\/vendor\/preact[a-z-]*\.js$/u, specifier);
      assert.ok(statSync(join(out, path)).isFile(), `${path} is built.`);
    }
    assert.match(html, /<script type="module" src="\/js\/page\/main\.js\?v=[0-9a-f]{16}"><\/script>/u);
    assert.ok(statSync(join(out, "js/page/main.js")).isFile());
    assert.ok(statSync(join(out, "js/shared/contract.js")).isFile());
  });

  it("embeds the mark and the home-screen icon, and leaves no placeholder", () => {
    assert.doesNotMatch(html, /@[A-Z_]+@/u);
    assert.match(html, /<link rel="apple-touch-icon" href="data:image\/png;base64,/u);
    assert.match(html, /#brand\{background-image:url\("data:image\/svg\+xml,%3Csvg/u);
    assert.doesNotMatch(html.replace(/<style>[^<]*<\/style>/u, ""), /data:image\/svg\+xml,[^"]*#/u);
  });

  it("starts hidden, with the elements that stay", () => {
    assert.match(html, /<html lang="en" class="loading">/u);
    for (const id of ["phone", "warn", "pages", "dots"]) {
      assert.match(html, new RegExp(`id="${id}"`, "u"), id);
    }
  });

  it("writes the manifest of UX-268", () => {
    const manifest = JSON.parse(readFileSync(join(out, "manifest.webmanifest"), "utf8")) as Record<string, unknown>;
    assert.equal(manifest.name, "swimcoach");
    assert.equal(manifest.short_name, "swimcoach");
    assert.equal(manifest.start_url, "/");
    assert.equal(manifest.scope, "/");
    assert.equal(manifest.display, "standalone");
    assert.equal(manifest.orientation, "portrait");
    assert.equal(manifest.theme_color, "#0b0f14");
    assert.equal(manifest.background_color, "#0b0f14");
    const icons = manifest.icons as { src: string; sizes: string; purpose?: string }[];
    assert.deepEqual(
      icons.map((icon) => icon.sizes),
      ["192x192", "512x512"],
    );
    for (const icon of icons) {
      assert.equal(icon.purpose, undefined, "No icon is maskable.");
      const png = readFileSync(join(out, icon.src));
      const side = Number(icon.sizes.split("x")[0]);
      assert.equal(png.readUInt32BE(16), side, `${icon.src} is ${icon.sizes}.`);
    }
  });
});

describe("checkServed", () => {
  it("fails a build that writes a file the Worker would answer 404", () => {
    for (const path of ["js/page/overview/slotMath.js", "js/page/kit2.js/a.js", "css/kit2.css", "fonts/other.woff2"]) {
      const dir = folder({ "index.html": "", "js/page/main.js": "", [path]: "" });
      try {
        assert.throws(() => checkServed(dir), new RegExp(`/${path.replaceAll(".", "\\.")}`, "u"), path);
      } finally {
        rmSync(dir, { recursive: true, force: true });
      }
    }
  });

  it("passes a build that writes only the files the Worker serves", () => {
    const dir = folder({ "index.html": "", "js/page/main.js": "", "css/frame.css": "", [FONT_PATH.slice(1)]: "" });
    try {
      checkServed(dir);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe("moduleGraph", () => {
  it("follows every form of static import tsc and Preact write, and the import map", () => {
    const dir = folder({
      "js/page/main.js": [
        "// A comment first.",
        'import { a } from "./a.js";',
        "import {",
        "  b,",
        "  c as d,",
        '} from "./b/b.js";',
        'export * from "./e.js";',
        'import "./f.js";',
        'import { h } from "preact";',
      ].join("\n"),
      "js/page/a.js": 'import{x as y}from"preact/hooks";export const a=1;',
      "js/page/b/b.js": 'export { b } from "../a.js";',
      "js/page/e.js": "",
      "js/page/f.js": "",
      "js/vendor/preact.js": "",
      "js/vendor/hooks.js": 'import{options as n}from"preact";',
    });
    try {
      assert.deepEqual(moduleGraph(dir, { preact: "/js/vendor/preact.js", "preact/hooks": "/js/vendor/hooks.js" }), [
        "/js/page/main.js",
        "/js/page/a.js",
        "/js/page/b/b.js",
        "/js/page/e.js",
        "/js/page/f.js",
        "/js/vendor/preact.js",
        "/js/vendor/hooks.js",
      ]);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("refuses a dynamic import and a bare name the import map does not hold", () => {
    for (const [text, message] of [
      ['const m = await import("./a.js");', /dynamically/u],
      ['import { h } from "preact";', /neither a path nor the import map/u],
    ] as const) {
      const dir = folder({ "js/page/main.js": text, "js/page/a.js": "" });
      try {
        assert.throws(() => moduleGraph(dir, {}), message);
      } finally {
        rmSync(dir, { recursive: true, force: true });
      }
    }
  });
});
