// The black-box suite for the `swimcoach` command (localswim #0092). Run it from the repository root:
//
//   node acceptance/cli/run.ts --command <word> [--command <word> ...] --config <file> [--allow-remote]
//
// --command is the command under test, one word each time: --command node --command cli/swimcoach.ts.
// --config is a running service's config file, in the CLI's shape (contract/cli.md section 5).
import { availableParallelism } from "node:os";
import process from "node:process";
import { after, describe, it } from "node:test";
import { parseArgs } from "node:util";
import { cases } from "./cases/index.ts";
import { type Bench, COMMAND_FLAGS, prepare } from "./prepare.ts";
import type { CliCase } from "./types.ts";

const USAGE =
  "Usage: node acceptance/cli/run.ts --command <word> [--command <word> ...] --config <file> [--allow-remote]\n";
const USAGE_ERROR = 2;
const CASE_TIMEOUT_MS = 120_000;
/** Enough that the 15 s time-out case runs beside all the others. */
const MIN_PARALLEL = 3;
const MAX_PARALLEL = 6;

async function begin(): Promise<Bench> {
  try {
    return await prepare(parseArgs({ options: COMMAND_FLAGS }).values);
  } catch (error) {
    // parseArgs' own message names the offending flag and never quotes a file.
    process.stderr.write(`${(error as Error).message}\n${USAGE}`);
    return process.exit(USAGE_ERROR);
  }
}

const bench = await begin();
const { api } = bench.service;
bench.onInterrupt(() => api.cleanup());

/** False runs the case; a sentence skips it and says why. */
function skipReason(entry: CliCase): string | false {
  if (bench.local || entry.localOnly === undefined) {
    return false;
  }
  return entry.localOnly;
}

const concurrency = Math.min(MAX_PARALLEL, Math.max(MIN_PARALLEL, availableParallelism()));
describe(`swimcoach command acceptance (run ${api.runId})`, { concurrency }, () => {
  after(() => api.cleanup());
  for (const entry of cases) {
    const options = { skip: skipReason(entry), timeout: CASE_TIMEOUT_MS };
    it(`${entry.id} ${entry.title} [${entry.cites}]`, options, () => bench.runCase(entry));
  }
});
