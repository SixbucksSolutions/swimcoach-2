// The Worker's request pipeline (docs/design.md section 2.6; contract/api.md 1, 3, 4.2, 4.5, 5, 7, 8 and 9).
// RFC 2119 keywords; the capitals are load-bearing.
//
// The order of checks MUST be api.md 4.2's: authentication (401), path and method (404, 405), the test clock header
// (400), Content-Type (415), size (413), JSON parse (400 invalid_json), then the body's rules (400 invalid_report or
// invalid_stop). A body is checked by checkReport and checkStop alone, and every value of the state body comes from
// the board as it is. The words of each error are 1.0's, read from 1.0's running service.
import type { ErrorCode, Problem, ReportResponse, StopResponse } from "../../shared/contract.ts";
import { REPORT_PATH, STATE_PATH, STOP_PATH, TEST_CLOCK_ON } from "../../shared/contract.ts";
import { isPageFile } from "../../shared/page-files.ts";
import { checkReport, checkStop } from "../../shared/report-rules.ts";
import type { Deps } from "./api.ts";

/** The largest body a write MAY carry, in bytes (api.md 1). */
export const BODY_LIMIT = 16 * 1024;

/** The test clock header (api.md 9). Header names are matched without regard to case. */
export const CLOCK_HEADER = "Swimcoach-Test-Now";

/**
 * The switch fails closed: only TEST_CLOCK_ON itself turns the test clock on, compared exactly. Absent, empty, "false",
 * "0", "off" and a padded or differently cased copy of the value all mean production (api.md 9).
 */
export function testClockOn(setting: string | undefined): boolean {
  return setting === TEST_CLOCK_ON;
}

/** The header's one form (api.md 9). */
const CLOCK_VALUE = /^[0-9]{1,12}(\.[0-9]{1,6})?$/u;

/**
 * The start of the line a refused sign-in writes to the Worker's log, before the check's reason. The reason MUST go
 * there and never into the 401's body, whose words the contract fixes (design 2.4).
 */
export const REFUSED_LOG = "Sign-in refused:";

/** How the Worker's own answers are cached: never (api.md 1). */
const NO_STORE = "no-store";

/** How a page file is cached: the browser asks about every file on every load (UX-268). */
const PAGE_FILE_CACHE = "public, max-age=0, must-revalidate";

/** A 405's code. Its sentence names the path's method, so it is written by methodNotAllowed alone. */
type MethodCode = "method_not_allowed";

/** Each error's sentence, as 1.0 words it, but a 405's (methodNotAllowed). */
const MESSAGES: { readonly [code in Exclude<ErrorCode, MethodCode>]: string } = {
  invalid_json: "The body is not UTF-8 JSON.",
  invalid_report: "The report breaks the schema; nothing was stored.",
  invalid_stop: "The stop request breaks the schema; nothing was changed.",
  unsupported_media_type: "Send the body as application/json.",
  body_too_large: "The body is over 16 KiB.",
  not_found: "There is no such path.",
  not_tracked: "That milestone is not tracked; nothing was changed.",
  unauthenticated: "A valid Cloudflare Access token is required.",
  test_clock_disabled: "This deployment does not accept a test clock.",
  invalid_test_clock: "The test clock value is not epoch seconds.",
  clock_went_backward: "The report's time is earlier than the milestone's last update; nothing was stored.",
  internal: "The Worker failed unexpectedly.",
};

const STATUSES: { readonly [code in ErrorCode]: number } = {
  invalid_json: 400,
  invalid_report: 400,
  invalid_stop: 400,
  unsupported_media_type: 415,
  body_too_large: 413,
  not_found: 404,
  method_not_allowed: 405,
  not_tracked: 404,
  unauthenticated: 401,
  test_clock_disabled: 400,
  invalid_test_clock: 400,
  clock_went_backward: 409,
  internal: 500,
};

type Route = "report" | "stop" | "state" | "healthz" | "page" | "page_file";

const METHODS: { readonly [route in Route]: "GET" | "POST" } = {
  report: "POST",
  stop: "POST",
  state: "GET",
  healthz: "GET",
  page: "GET",
  page_file: "GET",
};

/**
 * The route a path names, or undefined. The path is compared as it was sent: nothing is decoded or folded. A page
 * file's path is one of shared/page-files.ts's forms (design 2.6), the list the build writes from.
 */
export function routeOf(path: string): Route | undefined {
  switch (path) {
    case REPORT_PATH:
      return "report";
    case STOP_PATH:
      return "stop";
    case STATE_PATH:
      return "state";
    case "/healthz":
      return "healthz";
    case "/":
      return "page";
    default:
      return isPageFile(path) ? "page_file" : undefined;
  }
}

function json(status: number, body: unknown, headers: Readonly<Record<string, string>> = {}): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json", "Cache-Control": NO_STORE, ...headers },
  });
}

function failure(code: Exclude<ErrorCode, MethodCode>, problems?: readonly Problem[]): Response {
  const body = problems === undefined
    ? { ok: false, error: code, message: MESSAGES[code] }
    : { ok: false, error: code, message: MESSAGES[code], problems };
  return json(STATUSES[code], body);
}

function methodNotAllowed(allow: "GET" | "POST"): Response {
  return json(
    STATUSES.method_not_allowed,
    { ok: false, error: "method_not_allowed" satisfies MethodCode, message: `This path accepts only ${allow}.` },
    { Allow: allow },
  );
}

/** A write's Content-Type MUST be application/json; a parameter such as charset is allowed (api.md 1). */
function isJsonType(header: string | null): boolean {
  if (header === null) {
    return false;
  }
  const semicolon = header.indexOf(";");
  const type = (semicolon === -1 ? header : header.slice(0, semicolon)).trim().toLowerCase();
  return type === "application/json";
}

type Read = { readonly ok: true; readonly bytes: Uint8Array } | { readonly ok: false };

/** Reads the body, and stops as soon as it is over the limit. */
async function readLimited(request: Request): Promise<Read> {
  const declared = request.headers.get("Content-Length");
  if (declared !== null && /^[0-9]+$/u.test(declared.trim()) && Number(declared.trim()) > BODY_LIMIT) {
    return { ok: false };
  }
  if (request.body === null) {
    return { ok: true, bytes: new Uint8Array(0) };
  }
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) {
      break;
    }
    total += value.byteLength;
    if (total > BODY_LIMIT) {
      await reader.cancel();
      return { ok: false };
    }
    chunks.push(value);
  }
  const bytes = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return { ok: true, bytes };
}

const BOM = String.fromCharCode(0xfe_ff);

type Parsed = { readonly ok: true; readonly value: unknown } | { readonly ok: false };

/** UTF-8 JSON, with one leading byte order mark accepted and ignored (api.md 1). A second one is not JSON. */
function parseJson(bytes: Uint8Array): Parsed {
  let text: string;
  try {
    text = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(bytes);
  } catch {
    return { ok: false };
  }
  if (text.startsWith(BOM)) {
    text = text.slice(BOM.length);
  }
  try {
    return { ok: true, value: JSON.parse(text) as unknown };
  } catch {
    return { ok: false };
  }
}

type Clock = { readonly ok: true; readonly at: number } | { readonly ok: false; readonly response: Response };

/** The request's time: the test clock header's value on a test deployment, the real clock otherwise (api.md 9). */
function clockOf(request: Request, deps: Deps): Clock {
  const value = request.headers.get(CLOCK_HEADER);
  if (value === null) {
    return { ok: true, at: deps.now() };
  }
  if (!deps.testClock) {
    return { ok: false, response: failure("test_clock_disabled") };
  }
  if (!CLOCK_VALUE.test(value)) {
    return { ok: false, response: failure("invalid_test_clock") };
  }
  return { ok: true, at: Number(value) };
}

type Body = { readonly ok: true; readonly value: unknown } | { readonly ok: false; readonly response: Response };

/** Content-Type, size and JSON parse, in that order (api.md 4.2). */
async function bodyOf(request: Request): Promise<Body> {
  if (!isJsonType(request.headers.get("Content-Type"))) {
    return { ok: false, response: failure("unsupported_media_type") };
  }
  const read = await readLimited(request);
  if (!read.ok) {
    return { ok: false, response: failure("body_too_large") };
  }
  const parsed = parseJson(read.bytes);
  if (!parsed.ok) {
    return { ok: false, response: failure("invalid_json") };
  }
  return { ok: true, value: parsed.value };
}

async function report(request: Request, deps: Deps, at: number): Promise<Response> {
  const body = await bodyOf(request);
  if (!body.ok) {
    return body.response;
  }
  const checked = checkReport(body.value);
  if (!checked.ok) {
    return failure("invalid_report", checked.problems);
  }
  const outcome = await deps.board.report(checked.value, at);
  if (outcome.kind === "clock_went_backward") {
    return failure("clock_went_backward");
  }
  const response: ReportResponse = {
    ok: true,
    project: outcome.project,
    milestone: outcome.milestone,
    received_at: outcome.received_at,
    added: outcome.added,
    sample: outcome.sample,
  };
  return json(200, response);
}

async function stop(request: Request, deps: Deps): Promise<Response> {
  const body = await bodyOf(request);
  if (!body.ok) {
    return body.response;
  }
  const checked = checkStop(body.value);
  if (!checked.ok) {
    return failure("invalid_stop", checked.problems);
  }
  const outcome = await deps.board.stop(checked.value);
  if (outcome.kind === "not_tracked") {
    return failure("not_tracked");
  }
  const response: StopResponse = { ok: true, project: outcome.project, milestone: outcome.milestone };
  return json(200, response);
}

/** A file of the built page, or 404 not_found in the contract's shape when the build does not hold it. */
async function pageFile(request: Request, deps: Deps): Promise<Response> {
  const found = await deps.assets(request);
  if (found.status === 404) {
    await found.body?.cancel();
    return failure("not_found");
  }
  const response = new Response(found.body, found);
  response.headers.set("Cache-Control", PAGE_FILE_CACHE);
  return response;
}

async function pipeline(request: Request, deps: Deps): Promise<Response> {
  const access = await deps.access.check(request.headers, deps.now());
  if (!access.ok) {
    // One line a refused request, with every run of space and line breaks in the reason made one space.
    console.warn(`${REFUSED_LOG} ${access.why.replace(/\s+/gu, " ")}`);
    return failure("unauthenticated");
  }
  const route = routeOf(new URL(request.url).pathname);
  if (route === undefined) {
    return failure("not_found");
  }
  const allow = METHODS[route];
  if (request.method !== allow) {
    return methodNotAllowed(allow);
  }
  const clock = clockOf(request, deps);
  if (!clock.ok) {
    return clock.response;
  }
  switch (route) {
    case "report":
      return report(request, deps, clock.at);
    case "stop":
      return stop(request, deps);
    case "state":
      return json(200, await deps.board.state(clock.at));
    case "healthz":
      return json(200, { ok: true });
    case "page":
    case "page_file":
      return pageFile(request, deps);
  }
}

/** Every request, in the order of api.md 4.2. Never throws: anything unexpected is 500 internal. */
export async function handleRequest(request: Request, deps: Deps): Promise<Response> {
  try {
    return await pipeline(request, deps);
  } catch (error) {
    // The cause goes to the Worker's log, never into the body.
    console.error("The request failed unexpectedly.", error);
    return failure("internal");
  }
}
