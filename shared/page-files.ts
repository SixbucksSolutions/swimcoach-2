// The page's files: the one list of the paths the Worker serves as files of the built page, which the build writes
// from (docs/design.md 2.6 and 4.3; contract/api.md 3). RFC 2119 keywords; the capitals are load-bearing.
//
// The Worker's routeOf MUST answer a path as a page file exactly when isPageFile does, and the build MUST NOT write a
// file whose path isPageFile refuses, except INDEX_FILE, which is served at "/" alone. Every other path is 404, as in
// 1.0, so a form here MUST stay as narrow as the names it serves.

/** The built page's own document, served at "/" and never at its own name. */
export const INDEX_FILE = "index.html";

/** The typeface's one file: its name in third_party/inter/ and in the built page's /fonts/. */
export const FONT_FILE = "InterVariable-latin.woff2";

/** Where the page asks for the typeface. A style sheet that names it MUST name this path. */
export const FONT_PATH = `/fonts/${FONT_FILE}`;

/** A text as a regular expression that matches only itself. */
function literal(text: string): string {
  return text.replaceAll(/[.*+?^${}()|[\]\\/]/gu, "\\$&");
}

/**
 * The forms of a page file's path. 1.0's own forms keep 1.0's names; 2.0's nested scripts and its one font take only
 * the names 2.0's build writes.
 */
export const PAGE_FILE_FORMS: readonly RegExp[] = [
  /^\/manifest\.webmanifest$/u,
  /^\/css\/[a-z]+\.css$/u,
  /^\/js\/[a-z]+\.js$/u,
  /^\/js\/(?:[a-z0-9-]+\/)+[a-z0-9-]+\.js$/u,
  new RegExp(`^${literal(FONT_PATH)}$`, "u"),
  /^\/icons\/[a-z0-9-]+\.png$/u,
];

/** True when the Worker serves `path`, compared as it was sent, as a file of the built page. */
export function isPageFile(path: string): boolean {
  return PAGE_FILE_FORMS.some((form) => form.test(path));
}
