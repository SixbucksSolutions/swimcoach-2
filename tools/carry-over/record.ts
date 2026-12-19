// The swap's record of a board, and its read-back (docs/design.md, section 2.9). snapshot.ts says what it does.
//
//   node tools/carry-over/record.ts save --config <file> --out <file>
//   node tools/carry-over/record.ts compare <before> <after>
import { readFile, writeFile } from "node:fs/promises";
import process from "node:process";
import { runRecord } from "./snapshot.ts";

process.exitCode = await runRecord({
  argv: process.argv.slice(2),
  stdout: (text) => process.stdout.write(text),
  stderr: (text) => process.stderr.write(text),
  readFile: async (path) => new Uint8Array(await readFile(path)),
  writeNewFile: (path, bytes) => writeFile(path, bytes, { flag: "wx" }),
  fetch: globalThis.fetch,
  timeout: (ms) => AbortSignal.timeout(ms),
});
