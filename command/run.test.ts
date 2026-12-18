// The command's own tests (design 4.4): runCommand with a fake CommandIo. The words are 1.0's, learned by running
// 1.0's command; the command suite proves the rest against a real service.
import assert from "node:assert/strict";
import { describe, test } from "node:test";
import type { CommandIo } from "./api.ts";
import { runCommand } from "./api.ts";

const SECRET = "s3cret-token";
const URL = "http://127.0.0.1:8787";
const CONFIG = JSON.stringify({ url: `${URL}//`, access_client_id: "id.access", access_client_secret: SECRET });
const FLAGS = ["-a", "codex", "-p", "FGA", "-m", "T04", "-u", "1.85", "-b", "4", "-w", "1", "-i", "1", "-t", "0", "-r", "2", "-d", "3"];
const BODY = {
  agent: "codex",
  project: "FGA",
  milestone: "T04",
  active_hours: 1.85,
  cap_hours: 4,
  lanes: { ready_for_work: 1, in_progress: 1, needs_terry: 0, ready_for_review: 2, completed: 3 },
};
const STORED = { ok: true, project: "FGA", milestone: "T04", received_at: 1_794_573_043.5, added: true, sample: "stored" };

interface Sent {
  readonly url: string;
  readonly init: RequestInit;
}

interface Ran {
  readonly code: number;
  readonly stdout: string;
  readonly stderr: string;
  readonly sent: Sent[];
  readonly read: string[];
}

type Answer = Response | Error | (() => Response);

interface Setup {
  readonly files?: Record<string, string | Uint8Array>;
  readonly stdin?: string | Uint8Array;
  readonly answer?: Answer;
  readonly platform?: NodeJS.Platform;
  readonly home?: CommandIo["home"];
}

const encode = (text: string | Uint8Array): Uint8Array => (typeof text === "string" ? new TextEncoder().encode(text) : text);

function json(status: number, body: unknown, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json", ...headers } });
}

async function run(argv: readonly string[], setup: Setup = {}): Promise<Ran> {
  let stdout = "";
  let stderr = "";
  const sent: Sent[] = [];
  const read: string[] = [];
  const files: Record<string, string | Uint8Array> = { "/home/t/.secrets/swimcoach/cli.json": CONFIG, ...setup.files };
  const code = await runCommand({
    argv,
    platform: setup.platform ?? "linux",
    home: setup.home ?? { HOME: "/home/t", USERPROFILE: undefined },
    stdout: (text) => {
      stdout += text;
    },
    stderr: (text) => {
      stderr += text;
    },
    readFile: (path) => {
      read.push(path);
      const content = files[path];
      return content === undefined ? Promise.reject(new Error("ENOENT")) : Promise.resolve(encode(content));
    },
    readStdin: () => Promise.resolve(encode(setup.stdin ?? "")),
    fetch: (input, init) => {
      sent.push({ url: String(input), init: init ?? {} });
      const answer = setup.answer ?? json(200, STORED);
      if (answer instanceof Error) {
        return Promise.reject(answer);
      }
      return Promise.resolve(typeof answer === "function" ? answer() : answer);
    },
  });
  return { code, stdout, stderr, sent, read };
}

describe("parsing, in Commander's words", () => {
  test("help and the version print on stdout and exit 0", async () => {
    for (const argv of [["help"], ["-h"], ["report", "--help"], ["help", "stop"]]) {
      const ran = await run(argv);
      assert.equal(ran.code, 0);
      assert.match(ran.stdout, /^Usage: swimcoach/u);
    }
    const version = await run(["--version", "stop", "-p", "x"]);
    assert.deepEqual([version.code, version.stdout], [0, "swimcoach 2.0.0-dev\n"]);
  });

  test("help lines never wrap", async () => {
    const ran = await run(["help", "report"]);
    assert.match(ran.stdout, /\n {2}-q, --needs-me <sentence> {3}Optional\. One sentence of 1 to 200 characters: what Terry must do\n/u);
  });

  test("no command, or help for one that does not exist", async () => {
    for (const argv of [[], ["help", "create"]]) {
      const ran = await run(argv);
      assert.deepEqual([ran.code, ran.stderr], [2, "Give a command: report or stop. Run swimcoach help for the commands.\n"]);
    }
  });

  test("errors lose Commander's prefix and start with a capital", async () => {
    const cases: [string[], string][] = [
      [["create"], "Unknown command 'create'\n"],
      [["stop", "-m", "M"], "Required option '-p, --project <name>' not specified\n"],
      [["stop", "-p", "a", "-m", "b", "x"], "Too many arguments for 'stop'. Expected 0 arguments but got 1: x.\n"],
      [["report", "-f", "a", "-p", "x"], "Option '-f, --file <path|->' cannot be used with option '-p, --project <name>'\n"],
      // Commander 15.0.0, as 1.0 ships it: "-1E5" is an unknown option, where 15.1 reads it as a number.
      [["stop", "-p", "a", "-m", "b", "-1E5"], "Unknown option '-1E5'\n"],
      [["stop", "-p", "a", "-m", "b", "-1e5"], "Too many arguments for 'stop'. Expected 0 arguments but got 1: -1e5.\n"],
    ];
    for (const [argv, words] of cases) {
      const ran = await run(argv);
      assert.deepEqual([ran.code, ran.stderr, ran.sent.length], [2, words, 0]);
    }
  });

  test("--url is refused in words that say why", async () => {
    for (const argv of [["stop", "-p", "a", "-m", "b", "--url", "x"], ["report", "--url=x"], ["--url"]]) {
      const ran = await run(argv);
      assert.deepEqual(
        [ran.code, ran.stderr],
        [2, "The flag --url does not exist; the service address comes only from the config file.\n"],
      );
    }
  });

  test("the three value checks", async () => {
    const cases: [string[], string][] = [
      [["-p", "-x"], "argument '-x' is invalid. It looks like a flag, not a value."],
      [["-p", "-P"], "argument '-P' is invalid. It looks like a flag, not a value."],
      [["-p", "-Z"], "argument '-Z' is invalid. It looks like a flag, not a value."],
      [["-p", "--"], "argument '--' is invalid. It looks like a flag, not a value."],
      [["-p", "--x"], "argument '--x' is invalid. It looks like a flag, not a value."],
      [["-p", "--json"], "argument '--json' is invalid. It looks like a flag, not a value."],
      [["-p=FGA"], "argument '=FGA' is invalid. A value cannot start with an equals sign (-p=FGA reads as =FGA)."],
      [["-p", "a", "--project", "a"], "argument 'a' is invalid. The flag is given twice."],
    ];
    for (const [flags, words] of cases) {
      const ran = await run(["stop", "-m", "M", ...flags]);
      assert.deepEqual([ran.code, ran.stderr], [2, `Option '-p, --project <name>' ${words}\n`]);
    }
  });

  test("values that only look odd are kept: a dash and a digit, two letters, a dash alone", async () => {
    for (const value of ["-5 C", "-ab", "-", "-é"]) {
      const ran = await run(["stop", "-m", "M", "-p", value, "-n"]);
      assert.equal(ran.code, 0, value);
    }
  });

  test("switches given twice mean what they mean once", async () => {
    const ran = await run(["stop", "-p", "a", "-m", "b", "-nn", "--dry-run", "-j", "-j"]);
    assert.deepEqual([ran.code, ran.sent.length], [0, 0]);
  });

  test("an unknown name gets no suggestion, as 1.0's does not", async () => {
    const cases: [string[], string][] = [
      [["report", ...FLAGS, "--projet", "x"], "Unknown option '--projet'\n"],
      [["report", ...FLAGS, "--agnet", "x"], "Unknown option '--agnet'\n"],
      [["report", ...FLAGS, "--dry-rn"], "Unknown option '--dry-rn'\n"],
      [["reprot"], "Unknown command 'reprot'\n"],
    ];
    for (const [argv, words] of cases) {
      const ran = await run(argv);
      assert.deepEqual([ran.code, ran.stderr], [2, words]);
    }
  });

  test("--file cannot be given with any field flag, --needs-me and --agent included", async () => {
    const cases: [string[], string][] = [
      [["-q", "Do it."], "-q, --needs-me <sentence>"],
      [["--needs-me", "Do it."], "-q, --needs-me <sentence>"],
      [["-a", "claude"], "-a, --agent <codex|claude>"],
      [["--agent", "codex"], "-a, --agent <codex|claude>"],
      [["-u", "1"], "-u, --active-hours <hours>"],
      [["-d", "1"], "-d, --completed <n>"],
    ];
    for (const [flags, option] of cases) {
      const ran = await run(["report", "-f", "r.json", ...flags, "-n"], { files: { "r.json": JSON.stringify(BODY) } });
      assert.deepEqual([ran.code, ran.stderr], [2, `Option '-f, --file <path|->' cannot be used with option '${option}'\n`]);
    }
  });

  test("the help texts are 1.0's, line for line", async () => {
    const EXIT_CODES =
      "Exit codes: 0 success, 1 unexpected failure, 2 usage or validation error, 3 not tracked, " +
      "4 refused by the server, 5 authentication failed, 6 config file problem, 7 server unreachable or failed.";
    const COMMON = [
      "Read this config file instead of the default",
      "Validate and print the JSON body; send nothing and read no config",
      "Print the server's JSON response instead of the one-line summary",
      "Show help for this command",
    ];
    const root = [
      "Usage: swimcoach [options] [command]",
      "",
      "Put a milestone's status on Terry's phone.",
      "",
      "Options:",
      "  -v, --version     Print the version",
      "  -h, --help        Show help",
      "",
      "Commands:",
      "  report [options]  Send one complete status report",
      "  stop [options]    Stop tracking one milestone and delete its history",
      "  help [command]    Show help for a command",
      "",
      EXIT_CODES,
      "",
    ];
    const report = [
      "Usage: swimcoach report [options]",
      "",
      "Send one complete status report",
      "",
      "Options:",
      "  -a, --agent <codex|claude>  The agent sending the report",
      "  -p, --project <name>        The project, 1 to 64 characters",
      "  -m, --milestone <name>      The milestone, 1 to 32 characters",
      "  -u, --active-hours <hours>  Hours of agent time used so far, 0 to 168",
      "  -b, --cap-hours <hours>     The time budget in hours, over 0 and at most 168",
      "  -w, --ready-for-work <n>    Cards in Ready For Work, 0 to 999",
      "  -i, --in-progress <n>       Cards in In progress, 0 to 999",
      "  -t, --needs-terry <n>       Cards in Needs Terry, 0 to 999",
      "  -r, --ready-for-review <n>  Cards in Ready For Review, 0 to 999",
      "  -d, --completed <n>         Cards in Completed, 0 to 999",
      "  -q, --needs-me <sentence>   Optional. One sentence of 1 to 200 characters: what Terry must do",
      "  -f, --file <path|->         Read the whole report as JSON from a file, or - for standard input",
      `  -c, --config <path>         ${COMMON[0]}`,
      `  -n, --dry-run               ${COMMON[1]}`,
      `  -j, --json                  ${COMMON[2]}`,
      `  -h, --help                  ${COMMON[3]}`,
      "",
      "Give EITHER --file OR every field flag except --needs-me.",
      "Every report is complete: no flag has a default.",
      "Lane counts are whole numbers.",
      "Leave --needs-me out when there is no ask.",
      "",
    ];
    const stop = [
      "Usage: swimcoach stop [options]",
      "",
      "Stop tracking one milestone and delete its history",
      "",
      "Options:",
      "  -p, --project <name>    The project, 1 to 64 characters",
      "  -m, --milestone <name>  The milestone, 1 to 32 characters",
      `  -c, --config <path>     ${COMMON[0]}`,
      `  -n, --dry-run           ${COMMON[1]}`,
      `  -j, --json              ${COMMON[2]}`,
      `  -h, --help              ${COMMON[3]}`,
      "",
      "Run it only after Terry says the milestone is complete.",
      "A milestone that is not tracked exits 3.",
      "",
    ];
    const cases: [string[][], string[]][] = [
      [[["help"], ["--help"], ["-h"]], root],
      [[["help", "report"], ["report", "--help"], ["report", "-h"]], report],
      [[["help", "stop"], ["stop", "--help"], ["stop", "-h"]], stop],
    ];
    for (const [argvs, lines] of cases) {
      for (const argv of argvs) {
        const ran = await run(argv);
        assert.deepEqual([ran.code, ran.stdout.split("\n"), ran.stderr], [0, lines, ""], argv.join(" "));
      }
    }
  });
});

describe("report", () => {
  test("names every missing field flag in one message", async () => {
    const ran = await run(["report", "-a", "codex", "-p", "", "-n"]);
    assert.equal(ran.code, 2);
    assert.equal(
      ran.stderr,
      "Missing required flags: --milestone, --active-hours, --cap-hours, --ready-for-work, --in-progress, " +
        "--needs-terry, --ready-for-review, --completed.\n" +
        "Every status update is complete and no flag has a default; run swimcoach help report for the list.\n",
    );
  });

  test("refuses flag values by the report's rules, named by flag", async () => {
    const flags = [...FLAGS];
    flags[7] = ".5";
    flags[19] = "2.0";
    const ran = await run(["report", ...flags, "-q", " ask"]);
    assert.equal(ran.code, 2);
    assert.equal(
      ran.stderr,
      [
        "The request is invalid, so nothing was sent.",
        'Problem with --active-hours: The field "active_hours" must be a number of hours.',
        'Problem with --completed: The lane "completed" must be a whole number from 0 to 999.',
        'Problem with --needs-me: The field "needs_me" must not start or end with whitespace; the server does not trim names.',
        "",
      ].join("\n"),
    );
    assert.deepEqual(ran.read, [], "No config file is read");
  });

  test("hours and counts in range become numbers", async () => {
    const flags = [...FLAGS];
    flags[7] = "007.50";
    flags[11] = "00";
    const ran = await run(["report", ...flags, "-n"]);
    const printed = JSON.parse(ran.stdout) as typeof BODY;
    assert.deepEqual([printed.active_hours, printed.lanes.ready_for_work], [7.5, 0]);
  });

  test("hours are digits, or digits, a point and digits; anything else is not a number of hours", async () => {
    for (const value of ["5.", ".5", "1e1", "+1", " 1", "1 "]) {
      const flags = [...FLAGS];
      flags[7] = value;
      const ran = await run(["report", ...flags, "-n"]);
      assert.deepEqual(
        [ran.code, ran.stderr],
        [
          2,
          'The request is invalid, so nothing was sent.\nProblem with --active-hours: The field "active_hours" must be a number of hours.\n',
        ],
        JSON.stringify(value),
      );
    }
    const flags = [...FLAGS];
    flags[7] = "5.0";
    const ran = await run(["report", ...flags, "-n"]);
    assert.equal((JSON.parse(ran.stdout) as typeof BODY).active_hours, 5);
  });

  test("--dry-run prints the body, reads no config file and sends nothing", async () => {
    const ran = await run(["report", ...FLAGS, "-q", "Look.", "-n", "-c", "nowhere.json"]);
    assert.deepEqual([ran.code, ran.stdout], [0, `${JSON.stringify({ ...BODY, needs_me: "Look." }, null, 2)}\n`]);
    assert.deepEqual([ran.read, ran.sent], [[], []]);
  });

  test("sends one POST to the dated path, with the token, no redirect and no test clock", async () => {
    const ran = await run(["report", ...FLAGS]);
    assert.deepEqual([ran.code, ran.stdout, ran.stderr], [0, "Reported FGA T04: 5 of 7 finished, 1.85 of 4 h used. New on the board.\n", ""]);
    assert.equal(ran.sent.length, 1);
    const [{ url, init }] = ran.sent as [Sent];
    assert.equal(url, `${URL}/api/2026-12-15/report`);
    assert.equal(init.method, "POST");
    assert.equal(init.redirect, "manual");
    assert.deepEqual(init.headers, {
      "Content-Type": "application/json",
      "CF-Access-Client-Id": "id.access",
      "CF-Access-Client-Secret": SECRET,
    });
    assert.equal(init.body, JSON.stringify(BODY));
    assert.ok(init.signal instanceof AbortSignal);
  });

  test("the success line uses the server's spelling and the report's numbers", async () => {
    const answer = json(200, { ...STORED, project: "fga", milestone: "t04", added: false });
    const ran = await run(["report", ...FLAGS], { answer });
    assert.equal(ran.stdout, "Reported fga t04: 5 of 7 finished, 1.85 of 4 h used.\n");
  });

  describe("--file", () => {
    test("reads a path or standard input, with up to two byte order marks", async () => {
      const text = `\uFEFF\uFEFF${JSON.stringify({ needs_me: "Ask.", ...BODY })}\r\n`;
      for (const [argv, setup] of [
        [["report", "-f", "r.json", "-n"], { files: { "r.json": text } }],
        [["report", "--file", "-", "-n"], { stdin: text }],
      ] as const) {
        const ran = await run(argv, setup);
        assert.deepEqual([ran.code, JSON.parse(ran.stdout)], [0, { ...BODY, needs_me: "Ask." }]);
      }
    });

    test("words each way a file cannot be used", async () => {
      const cases: [string, string | Uint8Array | undefined, string][] = [
        ["r.json", undefined, "The report from r.json cannot be read.\n"],
        ["r.json", new Uint8Array([0x7b, 0xff, 0x7d]), "The report from r.json is not valid UTF-8.\n"],
        ["r.json", "\uFEFF\uFEFF\uFEFF{}", "The report from r.json is not valid JSON.\n"],
        ["-", "", "The report from standard input is not valid JSON.\n"],
      ];
      for (const [file, content, words] of cases) {
        const setup = file === "-" ? { stdin: content ?? "" } : content === undefined ? {} : { files: { [file]: content } };
        const ran = await run(["report", "-f", file], setup);
        assert.deepEqual([ran.code, ran.stderr, ran.sent.length], [2, words, 0]);
      }
    });

    test("names a problem by its pointer", async () => {
      const ran = await run(["report", "-f", "r.json"], { files: { "r.json": JSON.stringify([BODY]) } });
      assert.equal(ran.stderr, "The request is invalid, so nothing was sent.\nProblem at the body: The body must be a JSON object.\n");
      const lanes = await run(["report", "-f", "r.json"], {
        files: { "r.json": JSON.stringify({ ...BODY, lanes: { ...BODY.lanes, completed: 5.5 } }) },
      });
      assert.match(lanes.stderr, /\nProblem at \/lanes\/completed: The lane "completed" must be/u);
    });
  });
});

describe("stop", () => {
  test("sends both names and prints the stored spelling", async () => {
    const answer = json(200, { ok: true, project: "a/b c", milestone: "m12" });
    const ran = await run(["stop", "-p", "a/b C", "-m", "M12"], { answer });
    assert.deepEqual([ran.code, ran.stdout], [0, "Stopped tracking a/b c m12.\n"]);
    assert.equal(ran.sent[0]?.url, `${URL}/api/2026-12-15/stop`);
    assert.equal(ran.sent[0]?.init.body, JSON.stringify({ project: "a/b C", milestone: "M12" }));
  });

  test("refuses a name the schema refuses, named by flag", async () => {
    const ran = await run(["stop", "-p", "", "-m", "m".repeat(33)]);
    assert.equal(
      ran.stderr,
      "The request is invalid, so nothing was sent.\n" +
        'Problem with --project: The field "project" must not be empty.\n' +
        'Problem with --milestone: The field "milestone" is 33 characters; the limit is 32.\n',
    );
  });
});

describe("the config file", () => {
  const STOP = ["stop", "-p", "a", "-m", "b"];

  test("the default path on each platform", async () => {
    const posix = await run(STOP, { files: { "/home/t/.secrets/swimcoach/cli.json": "" } });
    assert.deepEqual(posix.read, ["/home/t/.secrets/swimcoach/cli.json"]);
    const windows = await run(STOP, { platform: "win32", home: { HOME: "/home/t", USERPROFILE: "C:\\Users\\t" } });
    assert.deepEqual(windows.read, ["C:\\Users\\t\\.secrets\\swimcoach\\cli.json"]);
    assert.deepEqual(
      [windows.code, windows.stderr],
      [6, "The config file C:\\Users\\t\\.secrets\\swimcoach\\cli.json is missing or cannot be read as UTF-8.\n"],
    );
  });

  test("words each problem, exits 6 and sends nothing", async () => {
    const cases: [string | Uint8Array | undefined, string][] = [
      [undefined, "The config file c.json is missing or cannot be read as UTF-8."],
      [new Uint8Array([0xff]), "The config file c.json is missing or cannot be read as UTF-8."],
      ["{", "The config file c.json is not valid JSON."],
      ["[]", "The config file c.json must hold one JSON object."],
      ["{}", "The config file c.json lacks a non-empty string for: url, access_client_id, access_client_secret."],
      ['{"url":"http://x"}', "The config file c.json lacks a non-empty string for: access_client_id, access_client_secret."],
      ['{"access_client_secret":"s"}', "The config file c.json lacks a non-empty string for: url, access_client_id."],
      ['{"url":"","access_client_id":"i","access_client_secret":"s"}', "The config file c.json lacks a non-empty string for: url."],
      ['{"url":5,"access_client_id":"i","access_client_secret":"s"}', "The config file c.json lacks a non-empty string for: url."],
      ['{"url":"http://x","access_client_id":null,"access_client_secret":"s"}', "The config file c.json lacks a non-empty string for: access_client_id."],
      ['{"url":"http://x","access_client_id":"i","access_client_secret":""}', "The config file c.json lacks a non-empty string for: access_client_secret."],
      ['{"url":"nope","access_client_id":"","access_client_secret":"s"}', "The config file c.json lacks a non-empty string for: access_client_id."],
      [`{"url":"ftp://x","access_client_id":"i","access_client_secret":"${SECRET}"}`, 'The key "url" in c.json is not an http or https address.'],
      ['{"url":"///","access_client_id":"i","access_client_secret":"s"}', 'The key "url" in c.json is not an http or https address.'],
      ['{"url":" ","access_client_id":"i","access_client_secret":"s"}', 'The key "url" in c.json is not an http or https address.'],
      [`\uFEFF\uFEFF\uFEFF${CONFIG}`, "The config file c.json is not valid JSON."],
      [`\uFEFF \uFEFF${CONFIG}`, "The config file c.json is not valid JSON."],
    ];
    for (const [content, words] of cases) {
      const ran = await run([...STOP, "-c", "c.json"], content === undefined ? {} : { files: { "c.json": content } });
      assert.deepEqual([ran.code, ran.stderr, ran.sent.length], [6, `${words}\n`, 0]);
    }
  });

  test("reads a config file that starts with up to two byte order marks, as 1.0 does", async () => {
    for (const marks of ["", "\uFEFF", "\uFEFF\uFEFF"]) {
      const ran = await run([...STOP, "-c", "c.json"], { files: { "c.json": `${marks}${CONFIG}` } });
      assert.deepEqual([ran.code, ran.stderr, ran.sent.length], [0, "", 1], JSON.stringify(marks));
    }
  });
});

describe("the answer", () => {
  const STOP = ["stop", "-p", "FGA", "-m", "M13"];
  const LOGIN = "Terry must check the service token in the config file and the Access policy.";

  async function answered(answer: Answer, argv: readonly string[] = STOP): Promise<[number, string, string]> {
    const ran = await run(argv, { answer });
    return [ran.code, ran.stdout, ran.stderr];
  }

  test("--json prints the server's body as it came", async () => {
    const text = '{ "ok": true, "project": "FGA", "milestone": "M13" }';
    const answer = new Response(text, { status: 200 });
    assert.deepEqual(await answered(answer, [...STOP, "-j"]), [0, `${text}\n`, ""]);
  });

  test("an answer that is not the route's shape exits 7", async () => {
    for (const answer of [json(200, { ok: true }), json(201, { ok: true, project: "a", milestone: "b" }), new Response("<html>")]) {
      const [code, , stderr] = await answered(answer);
      assert.equal(code, 7);
      assert.match(stderr, /^The server answered 20[01] with a response that is not this contract's JSON\.\n$/u);
    }
    for (const ok of [undefined, false, 1, "true"]) {
      const [code, stdout, stderr] = await answered(json(200, { ok, project: "FGA", milestone: "M13" }));
      assert.deepEqual(
        [code, stdout, stderr],
        [7, "", "The server answered 200 with a response that is not this contract's JSON.\n"],
        `ok: ${String(ok)}`,
      );
    }
    const reportShape = json(200, { ok: true, project: "FGA", milestone: "T04", added: "yes" });
    assert.equal((await answered(reportShape, ["report", ...FLAGS]))[0], 7);
  });

  test("not_tracked exits 3, any other refusal 4, with the message and each problem", async () => {
    const problems = [{ path: "/cap_hours", message: "First." }, { path: 5, message: "Skipped." }, { path: "", message: "Whole." }];
    assert.deepEqual(await answered(json(404, { ok: false, error: "not_tracked", message: "gone." })), [
      3,
      "",
      "The server refused the request (404 not_tracked).\nGone.\n",
    ]);
    assert.deepEqual(await answered(json(400, { ok: false, error: "invalid_report", message: "No.", problems })), [
      4,
      "",
      "The server refused the request (400 invalid_report).\nNo.\nProblem with --cap-hours: First.\nProblem at the body: Whole.\n",
    ]);
    for (const [status, error] of [
      [400, "not_tracked"],
      [409, "not_tracked"],
      [404, "not_found"],
      [404, "bad_request"],
    ] as const) {
      assert.deepEqual(
        await answered(json(status, { ok: false, error, message: "M." })),
        [4, "", `The server refused the request (${String(status)} ${error}).\nM.\n`],
        `${String(status)} ${error}`,
      );
    }
    const fromFile = await run(["report", "-f", "r.json"], {
      files: { "r.json": JSON.stringify(BODY) },
      answer: json(400, { ok: false, error: "invalid_report", message: "No.", problems }),
    });
    assert.match(fromFile.stderr, /\nProblem at \/cap_hours: First\.\n/u);
  });

  test("a 4xx that is not the contract's error shape exits 7", async () => {
    for (const body of [{}, [], { error: "x", message: "m" }, { ok: false, error: 404 }, { ok: true, error: "x" }]) {
      assert.equal((await answered(json(400, body)))[0], 7);
    }
  });

  test("every status from 300 to 399 is a redirect, and 400 to 499 a refusal", async () => {
    for (const status of [300, 309, 399]) {
      assert.deepEqual(
        await answered(json(status, { ok: false, error: "x", message: "M." })),
        [5, "", `Authentication failed: the server redirected (${String(status)}) to an interactive login.\n${LOGIN}\n`],
        String(status),
      );
    }
    for (const status of [400, 499]) {
      assert.deepEqual(
        await answered(json(status, { ok: false, error: "x", message: "M." })),
        [4, "", `The server refused the request (${String(status)} x).\nM.\n`],
        String(status),
      );
    }
  });

  test("401, 403 and a redirect exit 5, and a redirect prints nothing it carries", async () => {
    assert.deepEqual(await answered(json(403, { ok: false, error: "unauthenticated", message: "no." })), [
      5,
      "",
      `Authentication failed: the server answered 403.\nNo.\n${LOGIN}\n`,
    ]);
    assert.deepEqual(await answered(new Response("<html>", { status: 401 })), [
      5,
      "",
      `Authentication failed: the server answered 401.\n${LOGIN}\n`,
    ]);
    const redirect = new Response(JSON.stringify({ message: "Do not print." }), { status: 302, headers: { location: "/login" } });
    assert.deepEqual(await answered(redirect), [
      5,
      "",
      `Authentication failed: the server redirected (302) to an interactive login.\n${LOGIN}\n`,
    ]);
  });

  test("a 5xx in the contract's shape, and one that is not", async () => {
    for (const status of [500, 599]) {
      assert.deepEqual(
        await answered(json(status, { ok: false, error: "x", message: "M." })),
        [7, "", `M.\nThe server answered ${String(status)} (x).\n`],
        String(status),
      );
    }
    assert.deepEqual(await answered(json(503, { ok: false, error: "internal", message: "Busy." })), [
      7,
      "",
      "Busy.\nThe server answered 503 (internal).\n",
    ]);
    assert.deepEqual(await answered(new Response("Bad gateway", { status: 502 })), [
      7,
      "",
      "The server answered 502 with a response that is not this contract's JSON.\n",
    ]);
  });

  test("no whole answer: a time-out, a connection error with its code, and one without", async () => {
    const next = "The next push will replace this one.\n";
    const timeout = new DOMException("The operation was aborted due to timeout", "TimeoutError");
    assert.deepEqual(await answered(timeout), [7, "", `The request timed out after 15 seconds.\n${next}`]);
    const refused = new TypeError("fetch failed", { cause: Object.assign(new Error("connect"), { code: "ECONNREFUSED" }) });
    assert.deepEqual(await answered(refused), [7, "", `The connection failed (ECONNREFUSED).\n${next}`]);
    assert.deepEqual(await answered(new TypeError("Invalid header value")), [7, "", `The connection failed.\n${next}`]);
  });

  test("the secret is never printed", async () => {
    const echo = json(400, { ok: false, error: "invalid_report", message: `Token ${SECRET}.`, problems: [{ path: `/${SECRET}`, message: SECRET }] });
    const [, , stderr] = await answered(echo);
    assert.equal(stderr, "The server refused the request (400 invalid_report).\nToken [redacted].\nProblem with --[redacted]: [redacted]\n");
    const [, stdout] = await answered(json(200, { ok: true, project: SECRET, milestone: "M13" }), [...STOP, "--json"]);
    assert.equal(stdout, '{"ok":true,"project":"[redacted]","milestone":"M13"}\n');
  });
});

test("an unexpected failure exits 1 and never rejects", async () => {
  const code = await runCommand({
    argv: ["--version"],
    platform: "linux",
    home: { HOME: "/home/t", USERPROFILE: undefined },
    stdout: () => {
      throw new Error("Broken pipe");
    },
    stderr: () => undefined,
    readFile: () => Promise.reject(new Error("unused")),
    readStdin: () => Promise.reject(new Error("unused")),
    fetch: () => Promise.reject(new Error("unused")),
  });
  assert.equal(code, 1);
});
