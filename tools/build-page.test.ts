// The page's build (docs/design.md, section 4.3): every file in one of api.md 3's path forms, every style sheet loaded
// at start, Preact behind the import map, and nothing left of the template.
import assert from "node:assert/strict";
import { mkdtempSync, readdirSync, readFileSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, relative } from "node:path";
import { after, before, describe, it } from "node:test";
import { buildPage } from "./build-page.ts";

/** api.md 3: the forms a page file's path may have. */
const PAGE_PATHS = [
  /^\/index\.html$/u,
  /^\/manifest\.webmanifest$/u,
  /^\/css\/[^/]+\.css$/u,
  /^\/js\/.+\.js$/u,
  /^\/fonts\/[^/]+\.woff2$/u,
  /^\/icons\/[^/]+\.png$/u,
];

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

  it("writes only files the Worker serves", () => {
    for (const file of files(out)) {
      const path = `/${relative(out, file).replaceAll("\\", "/")}`;
      assert.ok(
        PAGE_PATHS.some((form) => form.test(path)),
        `${path} has none of the page's path forms.`,
      );
    }
  });

  it("loads every part's style sheet at start, the frame's first", () => {
    const links = [...html.matchAll(/<link rel="stylesheet" href="([^"]+)">/gu)].map((match) => match[1]);
    assert.deepEqual(links, [
      "/css/frame.css",
      "/css/alerts.css",
      "/css/awake.css",
      "/css/departed.css",
      "/css/motion.css",
      "/css/overview.css",
      "/css/project.css",
    ]);
  });

  it("maps Preact to its own files on the page's origin, and loads main.js as a module", () => {
    const map = /<script type="importmap">(.+?)<\/script>/u.exec(html);
    assert.ok(map?.[1], "index.html holds an import map.");
    const { imports } = JSON.parse(map[1]) as { imports: Record<string, string> };
    assert.deepEqual(Object.keys(imports).sort(), ["preact", "preact/hooks", "preact/jsx-runtime"]);
    for (const path of Object.values(imports)) {
      assert.ok(statSync(join(out, path)).isFile(), `${path} is built.`);
    }
    assert.match(html, /<script type="module" src="\/js\/page\/main\.js"><\/script>/u);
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
