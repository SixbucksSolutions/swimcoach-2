// The service token secret appears in no output (contract/cli.md section 4). Every run of every case is
// searched for it (command.ts); these cases make the runs most likely to leak it.
import assert from "node:assert/strict";
import { eachSeries } from "../../api/cases/helpers.ts";
import { expectFailure, expectJson, expectSuccess } from "../expect.ts";
import { flagsOf, REPORT } from "../flags.ts";
import { type Answer, json, page } from "../stub.ts";
import type { CliCase } from "../types.ts";

const SEND = ["report", ...flagsOf(REPORT)];
const STOP = ["stop", "--project", "FGA", "--milestone", "M13"];

const secretCases: CliCase[] = [
  {
    id: "CLI-010",
    title: "A server that echoes the secret cannot get it printed, with or without --json",
    cites: "cli.md 4: in any output, any error",
    async run(cli) {
      const { secret } = cli;
      const message = `The token ${secret} was sent.`;
      const problems = [{ path: `/${secret}`, message }];
      const error = { ok: false, message, problems };
      const { milestone } = REPORT;
      const echo = { ok: true, project: secret, milestone };
      const stored = { ...echo, received_at: 1, added: true, sample: "stored" };
      const answers: [answer: Answer, args: string[], code: number][] = [
        [json(200, stored), SEND, 0],
        [json(200, echo), STOP, 0],
        [json(404, { ...error, error: "not_tracked" }), STOP, 3],
        [json(400, { ...error, error: "invalid_report" }), SEND, 4],
        [json(401, { ...error, error: "unauthenticated" }), SEND, 5],
        [page(403, message), SEND, 5],
        [page(302, message, { location: `/login?token=${secret}` }), SEND, 5],
        [json(500, { ...error, error: "internal" }), SEND, 7],
        [page(200, message), SEND, 7],
      ];
      await eachSeries(answers, async ([answer, args, code]) => {
        const { config } = await cli.stub(answer);
        const plain = await cli.run([...args, "--config", config]);
        const asJson = await cli.run([...args, "--json", "--config", config]);
        if (code === 0) {
          expectSuccess(plain, milestone);
          expectJson(asJson);
        } else {
          expectFailure(plain, code);
          assert.equal(asJson.code, code, "--json changes no exit code");
        }
      });
    },
  },
  {
    id: "CLI-011",
    title: "A config file that cannot be used does not get its secret printed",
    cites: "cli.md 4, 5",
    async run(cli) {
      const keys = cli.keys("http://127.0.0.1:9");
      const text = JSON.stringify(keys);
      const files = [
        text.slice(0, -1),
        `${cli.secret} ${text}`,
        text.replace(`"${cli.secret}"`, cli.secret),
        JSON.stringify([keys]),
        JSON.stringify(cli.secret),
      ];
      await eachSeries(files, async (content) => {
        const config = await cli.write("broken.json", content);
        expectFailure(await cli.run([...STOP, "--config", config]), 6);
      });
    },
  },
  {
    id: "CLI-012",
    title: "A secret that cannot be a header value, and a failed connection, print no secret",
    cites:
      "cli.md 4: any error. The exit code for such a value is not written, so it is not checked",
    async run(cli) {
      const stub = await cli.stub();
      const keys = { ...cli.keys(stub.url), access_client_secret: `${cli.secret}\r\nX: 1` };
      await cli.run([...STOP, "--config", await cli.write("line break.json", keys)]);
      await stub.close();
      expectFailure(await cli.run([...STOP, "--config", stub.config]), 7);
    },
  },
  {
    id: "CLI-013",
    title: "--dry-run prints no secret",
    cites: "cli.md 4",
    async run(cli) {
      const { config } = await cli.stub();
      expectJson(await cli.run([...SEND, "--dry-run", "--config", config]));
      expectJson(await cli.run([...STOP, "--dry-run", "--config", config]));
    },
  },
];

export { secretCases };
