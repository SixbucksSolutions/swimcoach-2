// The black-box live suite (localswim #0093): a report sent by the real command shows on the real page.
// Run it from the repository root:
//
//   node acceptance/live/run.ts --command <word> [--command <word> ...] --config <file>
//
// --command gives the command under test, one word each time: --command node --command cli/swimcoach.ts.
// --config is a file in the CLI's shape (contract/cli.md section 5). The command gets the same file, and
// the page is loaded from its url.
// --browser webkit (default) or chrome, as in the UI suite.
// --allow-remote lets it run on a service that is not on this machine. It turns a card red there.
import process from "node:process";
import { after, before, describe, it } from "node:test";
import { parseArgs } from "node:util";
import { type Bench, COMMAND_FLAGS, prepare } from "../cli/prepare.ts";
import type { BrowserName } from "../ui/harness.ts";
import { expectLiveRows } from "../ui/ledger.ts";
import { cases, type LiveCase } from "./cases.ts";
import { type Live, liveSession } from "./live.ts";

const USAGE =
  "Usage: node acceptance/live/run.ts --command <word> [--command <word> ...] --config <file> [--browser webkit|chrome] [--allow-remote]\nThis suite turns a card red on the service's board.\n";
const USAGE_ERROR = 2;
/**
 * Only something that hangs reaches this: the slowest case fails in about 25 s, and a command that hangs is
 * ended, and named, after 45 s (../cli/command.ts). If every case and both hooks hang, a run takes about
 * 7 minutes, inside the 10 that CI gives the step, so the failures still print. A set-up that fails cancels
 * the cases, and the browser is closed all the same.
 */
const LIMIT = { timeout: 50_000 };

async function begin(): Promise<{ bench: Bench; browser: BrowserName }> {
  try {
    const { browser, ...flags } = parseArgs({
      options: { ...COMMAND_FLAGS, browser: { type: "string", default: "webkit" } },
    }).values;
    if (browser !== "webkit" && browser !== "chrome") {
      throw new Error('The flag --browser MUST be "webkit" or "chrome".');
    }
    return { bench: await prepare(flags), browser };
  } catch (error) {
    process.stderr.write(`${(error as Error).message}\n${USAGE}`);
    return process.exit(USAGE_ERROR);
  }
}

const { bench, browser } = await begin();
const session = liveSession(bench, browser);
let live: Live | undefined;

async function runCase(entry: LiveCase): Promise<void> {
  await entry.run(live as Live);
}

describe(`swimcoach live acceptance (${browser}, ${new URL(bench.service.url).host})`, () => {
  before(async () => {
    live = await session.open();
  }, LIMIT);
  after(session.close, LIMIT);
  for (const entry of cases) {
    expectLiveRows(entry.ids, `case "${entry.title}"`);
    it(`${entry.ids.join(" ")} ${entry.title} [${entry.cites}]`, LIMIT, () => runCase(entry));
  }
});
