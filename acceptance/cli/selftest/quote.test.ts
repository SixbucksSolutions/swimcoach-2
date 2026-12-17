// Proves the quoting for a Windows batch file on any platform, against a small model of the three
// readers a word passes: cmd.exe on the line, cmd.exe on the batch file's %*, and the program's own
// start-up code. The model is this file's reading of cmd's rules; only a run on Windows proves cmd.
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { batchLine } from "../quote.ts";

const VARIABLES: Readonly<Record<string, string>> = { PATH: "C:\\bin", USERNAME: "someone" };
const PROGRAM = "C:\\My checkout\\bin\\swimcoach.cmd";

/** cmd.exe's variables. An unknown name stays as it is on a command line. */
function expand(line: string): string {
  return line.replace(/%(?<name>[^%]+)%/gu, (whole, name: string) => VARIABLES[name] ?? whole);
}

/** cmd.exe's quotes and carets. An operator outside quotes would start another command. */
function readByCmd(line: string): string {
  let text = "";
  let quoted = false;
  for (let at = 0; at < line.length; at += 1) {
    let character = line[at] ?? "";
    if (character === '"') {
      quoted = !quoted;
    } else if (!quoted && character === "^") {
      at += 1;
      character = line[at] ?? "";
    } else if (!quoted && "&|<>".includes(character)) {
      throw new Error(`cmd.exe would act on ${character} in: ${line}`);
    }
    text += character;
  }
  return text;
}

/** The words a Windows program finds in its command line. */
function readByProgram(line: string): string[] {
  const words: string[] = [];
  for (const [word] of line.matchAll(/(?:[^\s"]|"(?:\\.|[^"\\])*")+/gu)) {
    const bare = word.slice(1, -1);
    words.push(
      bare.replace(/(?<slashes>\\+)(?<quote>"|$)/gu, (whole) => {
        const quote = whole.endsWith('"');
        const slashes = whole.length - Number(quote);
        return "\\".repeat(Math.floor(slashes / 2)) + '"'.repeat(Number(quote));
      }),
    );
  }
  return words;
}

function arrivesAs(args: readonly string[]): string[] {
  const line = readByCmd(expand(batchLine(PROGRAM, args)));
  assert.ok(line.startsWith(`"${PROGRAM}" `), `The program comes first in: ${line}`);
  return readByProgram(readByCmd(line.slice(PROGRAM.length + 3)));
}

describe("batchLine", () => {
  const words = [
    "--project",
    "localswim V2",
    "",
    "-",
    "--project=a b",
    "C:\\My files\\cli.json",
    "C:\\dir\\",
    "C:\\my dir\\\\",
    "100% of %PATH% and %USERNAME%",
    'Say "yes" & go | stop > now < then ^ (or) not!',
    'A slash before a quote: \\" and two: \\\\"',
    "a,b;c*d?e[f]`g`",
  ];
  for (const word of words) {
    it(`Keeps ${JSON.stringify(word)} as it is`, () => {
      assert.deepEqual(arrivesAs(["report", word, "end"]), ["report", word, "end"]);
    });
  }

  it("Keeps them all in one line", () => {
    assert.deepEqual(arrivesAs(words), words);
  });
});

describe("The model of cmd.exe", () => {
  it("Changes or refuses words that are quoted only the usual way", () => {
    assert.notEqual(readByCmd(expand('"%PATH%"')), '"%PATH%"');
    assert.throws(() => readByCmd('"a \\" & b"'));
  });
});
