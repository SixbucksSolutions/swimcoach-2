// Runs before any case. On Terry's laptop the real config file sits in the home folder, and a command
// that finds that folder without HOME or USERPROFILE would reach his board: from every case if it also
// ignored --config, or fell back to the default file when --config cannot be used. So the suite first
// runs the command three times, with a home folder of its own:
//
// 1. With that folder empty and no --config. It MUST find no config file: exit 6 (contract/cli.md section 4).
// 2. The same, with a --config file that does not exist. Exit 6 again.
// 3. With a working default file in that folder, and no --config. The request MUST arrive at the stand-in
//    service the file names. A command that looks elsewhere can exit 6 for a reason of its own, but the
//    stand-in then sees nothing.
//
// Should it find the real file, it stops a "zz acceptance" milestone nobody tracks, which changes nothing.
import { PROJECT_PREFIX } from "../api/guard.ts";
import type { CaseContext } from "./types.ts";

const CONFIG_ERROR = 6;
const STOP = ["stop", "--project", `${PROJECT_PREFIX} preflight`, "--milestone", "none"];

function refuse(label: string, what: string): never {
  throw new Error(`${label}: ${what}. It may have found a real config file, so no case was run.`);
}

async function findsNothing(cli: CaseContext, args: readonly string[]): Promise<void> {
  const { label, code } = await cli.run(args);
  if (code !== CONFIG_ERROR) {
    refuse(label, `exit ${code}, not 6, with an empty home folder`);
  }
}

/** Throws unless the command uses the suite's home folder. The error never shows what it printed. */
async function usesOurHome(cli: CaseContext): Promise<void> {
  await findsNothing(cli, STOP);
  await findsNothing(cli, [...STOP, "--config", "no such config.json"]);
  const stub = await cli.stub();
  await cli.writeDefaultConfig(cli.keys(stub.url));
  const { label, code } = await cli.run(STOP);
  if (code !== 0 || stub.seen.length !== 1) {
    refuse(
      label,
      `exit ${code} and ${stub.seen.length} requests, not exit 0 and 1, with a config file in its home folder`,
    );
  }
}

export { usesOurHome };
