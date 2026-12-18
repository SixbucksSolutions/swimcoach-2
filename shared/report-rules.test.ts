// The rules' own tests (design 4.4): each rule shown to refuse, in 1.0's words and order; the schema's examples
// accepted; and every body of a generated set given the same verdict by checkReport and by Ajv over the schema.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, test } from "node:test";
import { Ajv2020 } from "ajv/dist/2020.js";
import type { Report } from "./contract.ts";
import { type Checked, checkReport, checkStop } from "./report-rules.ts";

const SCHEMAS = new URL("../contract/schemas/", import.meta.url);
const schema = JSON.parse(readFileSync(new URL("report.schema.json", SCHEMAS), "utf8")) as { $id: string };
const ajv = new Ajv2020({ allErrors: true, strict: false });
ajv.addSchema(schema);
const reportSchema = ajv.getSchema(schema.$id);
const stopSchema = ajv.getSchema(`${schema.$id}#/$defs/stopRequest`);

function example(name: string): unknown {
  return JSON.parse(readFileSync(new URL(`examples/${name}`, SCHEMAS), "utf8"));
}

const REPORT: Report = {
  agent: "codex",
  project: "FGA",
  milestone: "T04",
  active_hours: 1.85,
  cap_hours: 4,
  lanes: { ready_for_work: 1, in_progress: 1, needs_terry: 0, ready_for_review: 2, completed: 3 },
};

/** The problems checkReport finds, as "path: message" lines. */
function refusals(body: unknown, check: (body: unknown) => Checked<unknown> = checkReport): string[] {
  const checked = check(body);
  assert.equal(checked.ok, false, `${JSON.stringify(body)} is refused`);
  return checked.ok ? [] : checked.problems.map((problem) => `${problem.path}: ${problem.message}`);
}

describe("checkReport refuses each rule in 1.0's words", () => {
  const cases: [name: string, body: unknown, problems: string[]][] = [
    ["an array", [REPORT], [": The body must be a JSON object."]],
    ["null", null, [": The body must be a JSON object."]],
    ["a string", "FGA", [": The body must be a JSON object."]],
    [
      "an empty object",
      {},
      ["agent", "project", "milestone", "active_hours", "cap_hours", "lanes"].map(
        (key) => `: Required field "${key}" is missing.`,
      ),
    ],
    [
      "missing fields, then unknown ones, then each field in the schema's order",
      { zeta: 1, project: " x", alpha: 2, milestone: "M", active_hours: 1, cap_hours: 1, lanes: REPORT.lanes },
      [
        ': Required field "agent" is missing.',
        '/zeta: Unknown field "zeta".',
        '/alpha: Unknown field "alpha".',
        '/project: The field "project" must not start or end with whitespace; the server does not trim names.',
      ],
    ],
    ["an unknown field's pointer", { ...REPORT, "a/b~c": 1 }, ['/a~1b~0c: Unknown field "a/b~c".']],
    ["a made-up agent", { ...REPORT, agent: "Codex" }, ['/agent: The field "agent" must be "claude" or "codex".']],
    ["an agent of null", { ...REPORT, agent: null }, ['/agent: The field "agent" must be "claude" or "codex".']],
    ["a project of a number", { ...REPORT, project: 5 }, ['/project: The field "project" must be a string.']],
    ["an empty milestone", { ...REPORT, milestone: "" }, ['/milestone: The field "milestone" must not be empty.']],
    [
      "a name too long, with edge whitespace and a control character",
      { ...REPORT, project: `\t${"p".repeat(70)} ` },
      [
        '/project: The field "project" is 72 characters; the limit is 64.',
        '/project: The field "project" must not start or end with whitespace; the server does not trim names.',
        '/project: The field "project" contains the control character or line break U+0009.',
      ],
    ],
    [
      "only the first control character",
      { ...REPORT, project: "a\tb\nc" },
      ['/project: The field "project" contains the control character or line break U+0009.'],
    ],
    [
      "a byte order mark at a name's start",
      { ...REPORT, milestone: "\uFEFFT04" },
      ['/milestone: The field "milestone" must not start or end with whitespace; the server does not trim names.'],
    ],
    [
      "U+0085, which is whitespace and a control",
      { ...REPORT, project: "a\u0085" },
      [
        '/project: The field "project" must not start or end with whitespace; the server does not trim names.',
        '/project: The field "project" contains the control character or line break U+0085.',
      ],
    ],
    [
      "33 code points, each a lone surrogate",
      { ...REPORT, milestone: "\uD800".repeat(33) },
      ['/milestone: The field "milestone" is 33 characters; the limit is 32.'],
    ],
    [
      "hours that are text",
      { ...REPORT, active_hours: "1" },
      ['/active_hours: The field "active_hours" must be a number of hours.'],
    ],
    [
      "hours below 0 and a cap of 0",
      { ...REPORT, active_hours: -1e-7, cap_hours: 0 },
      [
        '/active_hours: The field "active_hours" is -1e-7; it must be from 0 to 168 hours.',
        '/cap_hours: The field "cap_hours" is 0; it must be over 0 and at most 168 hours.',
      ],
    ],
    [
      "hours of Infinity",
      { ...REPORT, cap_hours: Number.POSITIVE_INFINITY },
      ['/cap_hours: The field "cap_hours" is Infinity; it must be over 0 and at most 168 hours.'],
    ],
    ["lanes of text", { ...REPORT, lanes: "x" }, ['/lanes: The field "lanes" must be a JSON object.']],
    [
      "lanes missing, unknown and wrong, in that order",
      { ...REPORT, lanes: { ready_for_work: 1.5, backlog: 3, in_progress: "1", needs_terry: 1000, blocked: 1 } },
      [
        '/lanes: Required lane "ready_for_review" is missing; every update carries all five lanes.',
        '/lanes: Required lane "completed" is missing; every update carries all five lanes.',
        '/lanes/backlog: Unknown lane "backlog"; Backlog and Blocked are never reported.',
        '/lanes/blocked: Unknown lane "blocked"; Backlog and Blocked are never reported.',
        '/lanes/ready_for_work: The lane "ready_for_work" must be a whole number from 0 to 999.',
        '/lanes/in_progress: The lane "in_progress" must be a whole number from 0 to 999.',
        '/lanes/needs_terry: The lane "needs_terry" must be a whole number from 0 to 999.',
      ],
    ],
    ["needs_me of null", { ...REPORT, needs_me: null }, ['/needs_me: The field "needs_me" must be a string.']],
    ["an empty needs_me", { ...REPORT, needs_me: "" }, ['/needs_me: The field "needs_me" must not be empty.']],
    [
      "a needs_me of 201",
      { ...REPORT, needs_me: "s".repeat(201) },
      ['/needs_me: The field "needs_me" is 201 characters; the limit is 200.'],
    ],
  ];
  for (const [name, body, problems] of cases) {
    test(name, () => {
      assert.deepEqual(refusals(body), problems);
    });
  }
});

describe("checkReport accepts", () => {
  test("every report example of the schema", () => {
    for (const name of ["report.fga.json", "report.needs-me.json", "report.all-completed.json"]) {
      assert.equal(checkReport(example(name)).ok, true, name);
    }
  });

  test("the limits, and gives the report back in the schema's order", () => {
    const body = {
      lanes: { completed: 999, ready_for_review: 0, needs_terry: 0, in_progress: 0, ready_for_work: 0 },
      needs_me: "s".repeat(200),
      cap_hours: 168,
      active_hours: 0,
      milestone: "\u{1F3CA}".repeat(32),
      project: "a\u200Bb\uFEFFc\u3000d",
      agent: "claude",
    };
    const checked = checkReport(body);
    assert.ok(checked.ok);
    assert.equal(
      JSON.stringify(checked.value),
      JSON.stringify({
        agent: "claude",
        project: body.project,
        milestone: body.milestone,
        active_hours: 0,
        cap_hours: 168,
        lanes: { ready_for_work: 0, in_progress: 0, needs_terry: 0, ready_for_review: 0, completed: 999 },
        needs_me: body.needs_me,
      }),
    );
  });

  test("no needs_me when the body has none", () => {
    const checked = checkReport(REPORT);
    assert.ok(checked.ok);
    assert.equal(Object.hasOwn(checked.value, "needs_me"), false);
  });
});

describe("checkStop", () => {
  test("accepts the schema's example", () => {
    assert.deepEqual(checkStop(example("stop.request.json")), { ok: true, value: example("stop.request.json") });
  });

  test("refuses as 1.0's server does", () => {
    assert.deepEqual(refusals({ project: " a", milestone: "", x: 1 }, checkStop), [
      '/x: Unknown field "x".',
      '/project: The field "project" must not start or end with whitespace; the server does not trim names.',
      '/milestone: The field "milestone" must not be empty.',
    ]);
    assert.deepEqual(refusals({ project: 1, milestone: "m".repeat(40) }, checkStop), [
      '/project: The field "project" must be a string.',
      '/milestone: The field "milestone" is 40 characters; the limit is 32.',
    ]);
    assert.deepEqual(refusals({ project: "a" }, checkStop), [': Required field "milestone" is missing.']);
    assert.deepEqual(refusals([], checkStop), [": The body must be a JSON object."]);
  });

  test("refuses needs_me and agent, which only a report carries, as 1.0's server does", () => {
    for (const [field, value] of [
      ["needs_me", "Do it."],
      ["needs_me", null],
      ["agent", "claude"],
    ] as const) {
      assert.deepEqual(refusals({ project: "a", milestone: "b", [field]: value }, checkStop), [
        `/${field}: Unknown field "${field}".`,
      ]);
    }
  });

  test("checks the project, then the milestone, as 1.0's server does", () => {
    assert.deepEqual(refusals({ project: "", milestone: " M" }, checkStop), [
      '/project: The field "project" must not be empty.',
      '/milestone: The field "milestone" must not start or end with whitespace; the server does not trim names.',
    ]);
    assert.deepEqual(refusals({ project: "a\r", milestone: "\u001fb" }, checkStop), [
      '/project: The field "project" must not start or end with whitespace; the server does not trim names.',
      '/project: The field "project" contains the control character or line break U+000D.',
      '/milestone: The field "milestone" contains the control character or line break U+001F.',
    ]);
  });
});

/**
 * Edges the generated set cannot see, because a body refused for two reasons or one has the same verdict. Each
 * expectation is 1.0's, from its command's --dry-run on the same body.
 */
describe("checkReport words and orders what the verdict alone does not show", () => {
  const EDGE = "must not start or end with whitespace; the server does not trim names.";
  test("each whitespace control character at a name's edge is both whitespace and a control character", () => {
    for (const [name, code] of [
      ["FGA\r", "000D"],
      ["\rFGA", "000D"],
      ["FGA\n", "000A"],
      ["FGA\u000b", "000B"],
      ["FGA\u000c", "000C"],
      ["\tFGA", "0009"],
    ] as const) {
      assert.deepEqual(refusals({ ...REPORT, project: name }), [
        `/project: The field "project" ${EDGE}`,
        `/project: The field "project" contains the control character or line break U+${code}.`,
      ]);
    }
  });

  test("a control character's code point is four upper-case hex digits", () => {
    for (const [name, code] of [
      ["F\u001fGA", "001F"],
      ["F\u001bGA", "001B"],
      ["F\u007fGA", "007F"],
      ["F\u009fGA", "009F"],
      ["F\u2028GA", "2028"],
    ] as const) {
      assert.deepEqual(refusals({ ...REPORT, project: name }), [
        `/project: The field "project" contains the control character or line break U+${code}.`,
      ]);
    }
  });

  test("the project's problems come before the milestone's", () => {
    assert.deepEqual(refusals({ ...REPORT, project: "", milestone: " M" }), [
      '/project: The field "project" must not be empty.',
      `/milestone: The field "milestone" ${EDGE}`,
    ]);
    assert.deepEqual(refusals({ ...REPORT, project: "p".repeat(65), milestone: "m".repeat(33) }), [
      '/project: The field "project" is 65 characters; the limit is 64.',
      '/milestone: The field "milestone" is 33 characters; the limit is 32.',
    ]);
    assert.deepEqual(refusals({ ...REPORT, project: "FGA ", milestone: "\u001f" }), [
      `/project: The field "project" ${EDGE}`,
      '/milestone: The field "milestone" contains the control character or line break U+001F.',
    ]);
  });
});

/** Code points at the edges of api.md 4.1's two sets, and some that are in neither. */
const POINTS = [
  0x00, 0x08, 0x09, 0x0a, 0x0d, 0x0e, 0x1f, 0x20, 0x21, 0x7e, 0x7f, 0x84, 0x85, 0x86, 0x9f, 0xa0, 0xa1, 0x1680,
  0x180e, 0x1fff, 0x2000, 0x200a, 0x200b, 0x2027, 0x2028, 0x2029, 0x202a, 0x202f, 0x205f, 0x2060, 0x3000, 0x3001,
  0xfeff, 0xfffe, 0x1f3ca,
];

/** Bodies good and bad, around every rule's edge. */
function generated(): unknown[] {
  const bodies: unknown[] = [];
  for (const point of POINTS) {
    const char = String.fromCodePoint(point);
    for (const name of [`${char}x`, `x${char}`, `x${char}x`, char]) {
      bodies.push({ ...REPORT, project: name }, { ...REPORT, milestone: name }, { ...REPORT, needs_me: name });
    }
  }
  for (const hours of [-1, -0, 0, 1e-9, 0.5, 167.999, 168, 168.0001, 1e21, "4", null, true, [], {}]) {
    bodies.push({ ...REPORT, active_hours: hours }, { ...REPORT, cap_hours: hours });
  }
  for (const count of [-1, 0, 1, 2.5, 998, 999, 1000, "1", null, false]) {
    for (const lane of Object.keys(REPORT.lanes)) {
      bodies.push({ ...REPORT, lanes: { ...REPORT.lanes, [lane]: count } });
    }
  }
  for (const length of [0, 1, 31, 32, 33, 63, 64, 65, 199, 200, 201]) {
    const text = "\u{1F3CA}".repeat(length);
    bodies.push({ ...REPORT, project: text }, { ...REPORT, milestone: text }, { ...REPORT, needs_me: text });
  }
  for (const key of Object.keys(REPORT)) {
    const { [key]: _gone, ...rest } = REPORT as unknown as Record<string, unknown>;
    bodies.push(rest);
  }
  for (const agent of ["codex", "claude", "Codex", "", 1, null]) {
    bodies.push({ ...REPORT, agent });
  }
  bodies.push(
    { ...REPORT, extra: 1 },
    { ...REPORT, lanes: { ...REPORT.lanes, backlog: 0 } },
    { ...REPORT, lanes: [] },
    { ...REPORT, lanes: null },
    { ...REPORT, needs_me: null },
    [],
    null,
    "x",
    5,
    {},
  );
  return bodies;
}

describe("checkReport and Ajv over report.schema.json give every body the same verdict", () => {
  test("the generated set", () => {
    assert.ok(reportSchema !== undefined && stopSchema !== undefined);
    const bodies = generated();
    assert.ok(bodies.length > 500, `${String(bodies.length)} bodies`);
    for (const body of bodies) {
      assert.equal(checkReport(body).ok, reportSchema(body), `report ${JSON.stringify(body)}`);
      if (typeof body === "object" && body !== null && !Array.isArray(body)) {
        // Parsed JSON never holds undefined, so a missing name is left out.
        const stop = Object.fromEntries(
          Object.entries(body).filter(([key]) => key === "project" || key === "milestone"),
        );
        assert.equal(checkStop(stop).ok, stopSchema(stop), `stop ${JSON.stringify(stop)}`);
      }
    }
  });
});
