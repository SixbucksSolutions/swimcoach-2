// What the command reads: a report from --file, and the config file (contract/cli.md sections 1, 2 and 5).
//
// preflight.ts has shown that a stop takes its default file from the suite's own home folder. Still, the runs that
// use the default path only stop a "zz acceptance" milestone nobody tracks.
import assert from "node:assert/strict";
import { eachSeries } from "../../api/cases/helpers.ts";
import { PROJECT_PREFIX } from "../../api/guard.ts";
import { BYTE_ORDER_MARK } from "../../api/json.ts";
import { REPORT_PATH, STOP_PATH } from "../../api/transport.ts";
import { expectFailure, expectJson, expectRequests, expectSuccess } from "../expect.ts";
import { flagsOf, REPORT, type Report } from "../flags.ts";
import type { CaseContext, CliCase } from "../types.ts";

const STOP = ["stop", "--project", `${PROJECT_PREFIX} default config`, "--milestone", "M13"];
/** 64 characters that are each two UTF-16 units: JSON Schema counts characters. */
const WIDE_NAME = String.fromCodePoint(0x1_f3_ca).repeat(64);

/** Sends this text with --file, from a path and from standard input, and returns what arrived. */
async function sendsFile(cli: CaseContext, text: string): Promise<unknown[]> {
  const stub = await cli.stub();
  const file = await cli.write("a report.json", text);
  const { milestone } = REPORT;
  expectSuccess(await cli.run(["report", "--file", file, "--config", stub.config]), milestone);
  const stdin = await cli.run(["report", "-f", "-", "-c", stub.config], { stdin: text });
  expectSuccess(stdin, milestone);
  return expectRequests(stub, REPORT_PATH, cli.secret);
}

const inputCases: CliCase[] = [
  {
    id: "CLI-060",
    title: "--file sends the report in a file, or on standard input, unchanged",
    cites: "cli.md 2",
    async run(cli) {
      const { needs_me: _ask, ...plain } = REPORT;
      const reports: Report[] = [REPORT, plain, { ...REPORT, project: WIDE_NAME }];
      await eachSeries(reports, async (report) => {
        const pretty = JSON.stringify(report, null, 2);
        assert.deepEqual(await sendsFile(cli, pretty), [report, report]);
      });
    },
  },
  {
    id: "CLI-061",
    title: "A byte order mark before a --file report is ignored",
    cites: "cli.md 2",
    async run(cli) {
      const text = `${BYTE_ORDER_MARK}${JSON.stringify(REPORT)}\r\n`;
      assert.deepEqual(await sendsFile(cli, text), [REPORT, REPORT]);
    },
  },
  {
    id: "CLI-062",
    title: "--dry-run prints the body it would send, reads no config file and sends nothing",
    cites: "cli.md 1, 4: exit 0 for a valid body",
    async run(cli) {
      const stub = await cli.stub();
      const body = { project: "FGA", milestone: "M12" };
      const file = await cli.write("report.json", REPORT);
      const runs: [args: string[], body: object][] = [
        [["report", ...flagsOf(REPORT)], REPORT],
        [["report", "--file", file], REPORT],
        [["stop", "--project", "FGA", "--milestone", "M12"], body],
      ];
      await eachSeries(runs, async ([args, expected]) => {
        await eachSeries(["--dry-run", "-n"], async (flag) => {
          const printed = expectJson(await cli.run([...args, flag, "--config", stub.config]));
          assert.deepEqual(printed, expected);
        });
        const missing = await cli.run([...args, "--dry-run", "--config", "no such config.json"]);
        assert.deepEqual(expectJson(missing), expected);
      });
      assert.equal(stub.contacts(), 0, "Nothing is sent");
    },
  },
  {
    id: "CLI-063",
    title: "Without --config the file comes from the user's home folder, and exit 6 without one",
    cites: "cli.md 5: %USERPROFILE% on Windows, $HOME anywhere else",
    async run(cli) {
      expectFailure(await cli.run(STOP), 6);
      const stub = await cli.stub();
      await cli.writeDefaultConfig(cli.keys(stub.url));
      expectSuccess(await cli.run(STOP), "M13");
      assert.equal(stub.seen.length, 1, "Sent to the default file's address");
    },
  },
  {
    id: "CLI-064",
    title: "--config replaces the default file, by a full path or one from the current folder",
    cites: "cli.md 1, 5",
    async run(cli) {
      const usual = await cli.stub();
      const other = await cli.stub();
      await cli.writeDefaultConfig(cli.keys(usual.url));
      await cli.write("other.json", cli.keys(other.url));
      expectSuccess(await cli.run([...STOP, "--config", other.config]), "M13");
      expectSuccess(await cli.run([...STOP, "-c", "other.json"]), "M13");
      assert.equal(other.seen.length, 2, "Both went to the other service");
      assert.equal(usual.contacts(), 0, "Nothing went to the default one");
      expectFailure(await cli.run([...STOP, "--config", "no such config.json"]), 6);
      assert.equal(usual.contacts(), 0, "A missing --config file does not fall back");
    },
  },
  {
    id: "CLI-065",
    title: "Unknown keys and a byte order mark in the config file are ignored",
    cites: "cli.md 5",
    async run(cli) {
      const stub = await cli.stub();
      const keys = { ...cli.keys(stub.url), comment: "Later", timeout_seconds: 1, more: [{}] };
      const text = `${BYTE_ORDER_MARK}${JSON.stringify(keys)}\r\n`;
      expectSuccess(await cli.run([...STOP, "-c", await cli.write("later.json", text)]), "M13");
      assert.equal(stub.seen.length, 1, "One request");
    },
  },
  {
    id: "CLI-066",
    title: "A config file that is missing, unreadable, malformed or lacks a key exits 6",
    cites: "cli.md 4, 5: nothing is sent, and nothing is taken from the default file",
    async run(cli) {
      const stub = await cli.stub();
      const usual = await cli.stub();
      // A whole default file, so a command that takes what is missing from it would send something.
      await cli.writeDefaultConfig(cli.keys(usual.url));
      const keys = cli.keys(stub.url);
      const text = JSON.stringify(keys);
      const files = ["", "{", text.slice(0, -1), "[]", "null", '"text"'];
      for (const key of Object.keys(keys)) {
        files.push(JSON.stringify({ ...keys, [key]: undefined }));
      }
      await eachSeries(files, async (content) => {
        const config = await cli.write("bad config.json", content);
        expectFailure(await cli.run([...STOP, "--config", config]), 6);
        expectFailure(await cli.run(["report", ...flagsOf(REPORT), "--config", config]), 6);
      });
      // A folder is a file nobody can read, on every platform.
      expectFailure(await cli.run([...STOP, "--config", cli.folder]), 6);
      assert.equal(stub.contacts(), 0, "Nothing is sent to its own address");
      assert.equal(usual.contacts(), 0, "Nothing is sent to the default file's address");
    },
  },
  {
    id: "CLI-067",
    title:
      "The address may be http:, loses the slashes at its end, and exits 6 with any other scheme",
    cites: "cli.md 5: url",
    async run(cli) {
      const stub = await cli.stub();
      const { host } = new URL(stub.url);
      await eachSeries([`http://${host}`, `http://${host}/`, `http://${host}///`], async (url) => {
        const config = await cli.write("address.json", cli.keys(url));
        expectSuccess(await cli.run([...STOP, "--config", config]), "M13");
      });
      assert.equal(expectRequests(stub, STOP_PATH, cli.secret).length, 3, "One stop for each");
      const before = stub.contacts();
      const others = [`ftp://${host}`, `ws://${host}`, `file://${cli.folder}`, host, "swimcoach"];
      await eachSeries(others, async (url) => {
        const config = await cli.write("address.json", cli.keys(url));
        expectFailure(await cli.run([...STOP, "--config", config]), 6);
        expectFailure(await cli.run(["report", ...flagsOf(REPORT), "--config", config]), 6);
      });
      assert.equal(stub.contacts(), before, "Nothing is sent for any of them");
    },
  },
];

export { inputCases };
