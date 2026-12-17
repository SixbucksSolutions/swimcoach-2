// Holds the browser and live suites to contract/page-hooks.md by reading their strings as text: every
// .class, #id, --property and [attribute] in them is on the list, and every one on the list is in them.
// What this cannot see is in that document, "How the list is held".

/** A name, written as in the document, and its offset. */
interface Found {
  readonly name: string;
  readonly at: number;
}

/** What only looks like a hook: an ending of a file name, a color, a flag of a command the suites run. */
const NOT_HOOK =
  /^(?:\.(?:css|html|js|json|md|png|schema|ts|webmanifest|woff2)|#[\da-f]{6}|--(?:active-hours|agent|allow-remote|browser|cap-hours|command|completed|config|in-progress|local|milestone|needs-me|needs-terry|out|project|ready-for-review|ready-for-work))$/u;

const NAME =
  /\[(?<attribute>[a-z][\w-]*)(?:[~|^$*]?=[^\]]*)?\]|(?<marked>(?:[.#]|--)[a-z][\w-]*)/giu;
/** A class or an attribute asked for by its bare name. */
const ASKED =
  /classList\.\w+\(\s*["'](?<bare>[\w-]+)["']|(?:get|has)Attribute\(\s*["'](?<attribute>[\w-]+)["']/gu;
/** Space, or a comment. */
const SPACE = /\s+|\/\/[^\n]*|\/\*[\s\S]*?\*\//uy;
/** A pattern. It follows a sign or `return`; after a value, a slash divides. */
const PATTERN = /\/(?:\\.|\[(?:\\.|[^\]\\\n])*\]|[^/\\\n[])+\//uy;
const BEFORE_PATTERN = /(?:^|[^\w)\]"'`$.]|\breturn)$/u;
/** Page script: an arrow, a statement, a browser object, or a call that is not a selector's `:not(`. */
const SCRIPT = /[=]>|[;{]|\b(?:window|document)\b|(?:^|[^:\w-])[\w.$]+\(/u;

/** A sentence for a person: a first word with a capital, then more. Code has a dot or a bracket there. */
const SENTENCE = /^[A-Z][\w'-]*[\s:,]/u;

/** Every name this pattern finds in the text, written as in the document, and where it is. */
function namesIn(text: string, pattern: RegExp): Found[] {
  return [...text.matchAll(pattern)].map(({ index, groups }) => {
    const { marked, bare, attribute } = groups ?? {};
    return { name: marked ?? (bare && `.${bare}`) ?? `[${attribute}]`, at: index };
  });
}

/** The offset just after the string, or the template's hole, that ends with `end`. */
function endOf(text: string, from: number, end: string): number {
  let at = from;
  while (text[at] !== end) {
    const char = text[at];
    if (char === undefined || (char === "\n" && /["']/u.test(end))) {
      // Reading on from here would skip what follows, so it stops instead.
      throw new Error(`Cannot tell where this string ends: ${text.slice(from - 1, from + 60)}`);
    }
    if (char === "\\") {
      at += 2;
    } else if (end === "`" && text.startsWith("${", at)) {
      at = endOf(text, at + 2, "}");
    } else if (end === "}" && /["'`{]/u.test(char)) {
      at = endOf(text, at + 1, char.replace("{", "}"));
    } else {
      at += 1;
    }
  }
  return at + 1;
}

/** The length of what this pattern matches just here. */
function lengthAt(code: string, at: number, pattern: RegExp): number {
  pattern.lastIndex = at;
  return pattern.exec(code)?.[0].length ?? 0;
}

/** Calls `each` with every string and template written in this code, and where it starts. */
function stringsIn(code: string, each: (text: string, at: number) => void): void {
  let at = 0;
  let last = 0; // The end of the last thing that is neither space nor comment.
  while (at < code.length) {
    const char = code[at] ?? "";
    const space = lengthAt(code, at, SPACE);
    if (space > 0) {
      at += space;
    } else {
      if (/["'`]/u.test(char)) {
        const end = endOf(code, at + 1, char);
        each(code.slice(at + 1, end - 1), at + 1);
        at = end;
      } else if (BEFORE_PATTERN.test(code.slice(Math.max(0, last - 7), last))) {
        at += Math.max(lengthAt(code, at, PATTERN), 1);
      } else {
        at += 1;
      }
      last = at;
    }
  }
}

/** Every name in this code: in its strings, in the page script they hold, and in their holes. */
function readCode(code: string): Found[] {
  const found = namesIn(code, ASKED);
  stringsIn(code, (text, start) => {
    let plain = text;
    let at = text.indexOf("${");
    while (at >= 0) {
      const end = endOf(text, at + 2, "}");
      const hole = start + at + 2;
      found.push(...readCode(text.slice(at + 2, end - 1)).map((n) => ({ ...n, at: n.at + hole })));
      plain = plain.slice(0, at) + " ".repeat(end - at) + plain.slice(end);
      at = text.indexOf("${", end);
    }
    if (!SENTENCE.test(plain)) {
      const names = (SCRIPT.test(plain) && readCode(plain)) || namesIn(plain, NAME);
      found.push(...names.map((n) => ({ ...n, at: n.at + start })));
    }
  });
  return found;
}

/** Where each name is first used: "file:line". */
function usesIn(sources: ReadonlyMap<string, string>): Map<string, string> {
  const uses = new Map<string, string>();
  for (const [file, text] of sources) {
    for (const { name, at } of readCode(text)) {
      if (!(NOT_HOOK.test(name) || uses.has(name))) {
        uses.set(name, `${file}:${text.slice(0, at).split("\n").length}`);
      }
    }
  }
  return uses;
}

/** Every name in the first column of the document's tables of hooks, and the line of its first row. */
function listed(document: string): Map<string, number> {
  const names = new Map<string, number>();
  let inTable = false;
  for (const [i, line] of document.split("\n").entries()) {
    inTable = line.startsWith("| Hook |") || (inTable && line.startsWith("|"));
    const hook = /^\| `(?<hook>[^`]+)`/u.exec(line)?.groups?.hook;
    if (inTable && hook !== undefined) {
      for (const { name } of namesIn(hook, NAME)) {
        names.set(name, names.get(name) ?? i + 1);
      }
    }
  }
  return names;
}

/** What is wrong with these files (name to text): names that are not listed, and listed names not used. */
function checkNames(sources: ReadonlyMap<string, string>, document: string): string[] {
  const uses = usesIn(sources);
  const names = listed(document);
  return [
    ...[...uses]
      .filter(([name]) => !names.has(name))
      .map(([name, where]) => `${where}: \`${name}\` is not in contract/page-hooks.md.`),
    ...[...names]
      .filter(([name]) => !uses.has(name))
      .map(([name, line]) => `contract/page-hooks.md:${line}: no case uses \`${name}\`.`),
  ];
}

export { checkNames };
