// The swap's carry-over's entry (docs/design.md, section 2.9). carry.ts says what it does.
//
//   node tools/carry-over/run.ts --from <config> --to <config> [--dry-run] [--skip-existing]
import { readFile } from "node:fs/promises";
import process from "node:process";
import { runCarry } from "./carry.ts";

process.exitCode = await runCarry({
  argv: process.argv.slice(2),
  stdout: (text) => process.stdout.write(text),
  stderr: (text) => process.stderr.write(text),
  readFile: async (path) => new Uint8Array(await readFile(path)),
  fetch: globalThis.fetch,
  timeout: (ms) => AbortSignal.timeout(ms),
});
