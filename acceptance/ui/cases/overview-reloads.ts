// Overview checks, two edges of the page that reloads itself (localswim #0095): Access answering a poll
// with a real redirect (UX-154), and a tab with no session storage (UX-236).
//
// WebKit refuses a redirect from Playwright's routing, so the redirect case puts a small server of its own
// on 127.0.0.1 in front of the page. It passes every file through from the deployment under test and
// answers the state polls itself, so the browser meets a true 302.
import assert from "node:assert/strict";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { STATE_PATH } from "../../api/transport.ts";
import type { UiCase, UiContext } from "../types.ts";
import { COLOR, countPolls, type Json, openWith, POLL_MS, settle } from "./overview-kit.ts";
import { untilLabel, waitFor } from "./overview-nav.ts";
import { cardsOf, healthOf } from "./overview-probe.ts";

const HTTP_OK = 200;
const HTTP_FOUND = 302;
const LOGIN = "/cdn-cgi/access/login";
const PAST_LIVE_MS = 80_000;
/** The headers a deployment behind Access needs, which the browser sends with every request. */
const ACCESS_HEADERS = ["cf-access-client-id", "cf-access-client-secret"] as const;

interface Front {
  readonly url: string;
  /** How many times the page itself was loaded. */
  readonly loads: () => number;
  /** How many polls were redirected. */
  readonly redirects: () => number;
  /** From now on, answers the polls with this body. */
  readonly signIn: (body: Json) => void;
  readonly stop: () => Promise<void>;
}

/** Passes one request for a page file through to the deployment. */
async function passOn(
  origin: string,
  request: IncomingMessage,
  out: ServerResponse,
): Promise<void> {
  const headers: Record<string, string> = {};
  for (const name of ACCESS_HEADERS) {
    const value = request.headers[name];
    if (typeof value === "string") {
      headers[name] = value;
    }
  }
  const got = await fetch(`${origin}${request.url ?? "/"}`, { headers, redirect: "manual" });
  const type = got.headers.get("content-type") ?? "application/octet-stream";
  out.writeHead(got.status, { "Content-Type": type });
  out.end(Buffer.from(await got.arrayBuffer()));
}

/** Starts the server in front of `origin`; every poll is redirected to a login until signIn(). */
async function frontOf(origin: string): Promise<Front> {
  let loads = 0;
  let redirects = 0;
  let board: Json | null = null;
  const server = createServer((request, out) => {
    if (request.url === STATE_PATH && board === null) {
      redirects += 1;
      // biome-ignore lint/style/useNamingConvention: an HTTP header name.
      out.writeHead(HTTP_FOUND, { Location: LOGIN }).end();
    } else if (request.url === STATE_PATH) {
      out.writeHead(HTTP_OK, { "Content-Type": "application/json", "Cache-Control": "no-store" });
      out.end(JSON.stringify(board));
    } else {
      if (request.url === "/") {
        loads += 1;
      }
      passOn(origin, request, out).catch(() => out.destroy());
    }
  });
  await new Promise<void>((done) => {
    server.listen(0, "127.0.0.1", done);
  });
  const address = server.address();
  assert.ok(address !== null && typeof address !== "string", "The server has a port.");
  return {
    url: `http://127.0.0.1:${address.port}`,
    loads: () => loads,
    redirects: () => redirects,
    signIn(body) {
      board = body;
    },
    stop: () =>
      new Promise<void>((done) => {
        server.close(() => done());
        server.closeAllConnections();
      }),
  };
}

async function signsInAfter(ctx: UiContext, front: Front): Promise<void> {
  await ctx.page.goto(`${front.url}/`);
  assert.ok(await untilLabel(ctx, "SIGN IN"), "The box reads SIGN IN after the reload.");
  assert.equal(front.loads(), 2, "The page loads once and reloads once.");
  assert.ok(front.redirects() >= 2, "Each load's poll met a redirect.");
  await settle(ctx);
  const box = await healthOf(ctx.page);
  assert.equal(box.bg, COLOR.offline);
  assert.equal(box.warn, "Signed out of the board. Tap here to sign in again.");
  await ctx.advance(PAST_LIVE_MS);
  await settle(ctx);
  assert.equal((await healthOf(ctx.page)).label, "SIGN IN", "Redirects never become OFFLINE.");
  assert.equal(front.loads(), 2, "And the page does not reload again.");
  front.signIn(ctx.example("afternoon"));
  await ctx.page.locator("#warn").click();
  assert.ok(await waitFor(async () => front.loads() === 3), "A tap reloads the page.");
  assert.ok(await untilLabel(ctx, "LIVE"), "Signed in, the board is LIVE.");
}

const reloadCases: UiCase[] = [
  {
    ids: ["UX-154"],
    title:
      "SIGN IN: Access answers a poll with a redirect to its login; one reload, then the red box and a tap to reload",
    async run(ctx) {
      await openWith(ctx, ctx.example("afternoon"));
      const front = await frontOf(new URL(ctx.page.url()).origin);
      try {
        await signsInAfter(ctx, front);
      } finally {
        await front.stop();
      }
    },
  },
  {
    ids: ["UX-236"],
    title: "In a tab with no session storage a 404 never reloads the page: OFFLINE after 75 s",
    async run(ctx) {
      await ctx.page.addInitScript(
        "Object.defineProperty(window, 'sessionStorage', { configurable: true, get() { throw new DOMException('No storage', 'SecurityError'); } });",
      );
      await openWith(ctx, ctx.example("afternoon"));
      let loads = 0;
      ctx.page.on("request", (r) => {
        if (r.isNavigationRequest()) {
          loads += 1;
        }
      });
      const polls = countPolls(ctx);
      ctx.answer({ fail: 404 });
      const cards = (await cardsOf(ctx.page)).length;
      await ctx.advance(POLL_MS);
      assert.ok(await waitFor(async () => polls.count() >= 1), "A poll gets the 404.");
      await settle(ctx);
      assert.equal(loads, 0, "With no record to stop a loop, the page does not reload.");
      await ctx.advance(PAST_LIVE_MS);
      await settle(ctx);
      assert.equal(loads, 0, "However many 404s come.");
      assert.ok(polls.count() > 1, "More did come.");
      assert.equal((await healthOf(ctx.page)).label, "OFFLINE");
      assert.equal((await cardsOf(ctx.page)).length, cards, "The last good board stays.");
    },
  },
];

export { reloadCases };
