// The stand-in for Cloudflare Access (docs/design.md, section 2.8): a made-up team with its own signing key, its
// published keys, and the proxy that stands where Access stands, in front of the Worker.
//
// RFC 2119 keywords; the capitals are load-bearing.
//
// The proxy MUST answer as Access answers a client the local service serves: a request with no service token is
// redirected to the team's login page, one with a wrong token gets 403, and one with the right token reaches the Worker
// with a signed assertion in Cf-Access-Jwt-Assertion, which replaces any the client sent. The service token's two
// headers MUST NOT reach the Worker.
import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { createServer, request as forward, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import { exportJWK, generateKeyPair, type JWK, SignJWT } from "jose";

/** The stand-in team's domain: a bare lowercase host name that no network resolves. */
export const TEAM_DOMAIN = "local-service.invalid";

/** The service token's client ID, which Access gives a name that ends in ".access". */
export const CLIENT_ID = "local-service.access";

/** How long an assertion is good for, in seconds. Each request through the proxy gets a new one. */
const ASSERTION_SECONDS = 60 * 60;

const ID_HEADER = "cf-access-client-id";
const SECRET_HEADER = "cf-access-client-secret";
const ASSERTION_HEADER = "cf-access-jwt-assertion";

/** A team of Access made up for one start of the local service. */
export interface StandInTeam {
  readonly domain: string;
  /** The application's AUD tag: 64 lowercase hexadecimal digits, as Access makes them. */
  readonly aud: string;
  readonly clientId: string;
  readonly clientSecret: string;
  /** The address of the team's published keys, which the Worker fetches. */
  readonly certsUrl: string;
  /** The team's published keys, as Access publishes them. */
  readonly certs: { readonly keys: readonly JWK[] };
  /** A signed assertion for the service token, good from `nowSeconds` on. */
  assertion(nowSeconds: number): Promise<string>;
}

function hex(bytes: number): string {
  return randomBytes(bytes).toString("hex");
}

/** A new team: a new AUD tag, service token secret and RS256 key, each made at random. */
export async function createStandInTeam(): Promise<StandInTeam> {
  const kid = hex(32);
  const { privateKey, publicKey } = await generateKeyPair("RS256", { modulusLength: 2048 });
  const jwk = { ...(await exportJWK(publicKey)), kid, alg: "RS256", use: "sig" };
  const domain = TEAM_DOMAIN;
  const aud = hex(32);
  return {
    domain,
    aud,
    clientId: CLIENT_ID,
    clientSecret: hex(32),
    certsUrl: `https://${domain}/cdn-cgi/access/certs`,
    certs: { keys: [jwk] },
    async assertion(nowSeconds: number): Promise<string> {
      const now = Math.floor(nowSeconds);
      return new SignJWT({ type: "app", common_name: CLIENT_ID, sub: "" })
        .setProtectedHeader({ alg: "RS256", kid })
        .setIssuer(`https://${domain}`)
        .setAudience([aud])
        .setIssuedAt(now)
        .setNotBefore(now)
        .setExpirationTime(now + ASSERTION_SECONDS)
        .sign(privateKey);
    },
  };
}

function same(given: string | string[] | undefined, expected: string): boolean {
  if (typeof given !== "string") {
    return false;
  }
  const digest = (text: string): Buffer => createHash("sha256").update(text, "utf8").digest();
  return timingSafeEqual(digest(given), digest(expected));
}

/** The client's headers as they reach the Worker: the service token's dropped, the assertion replaced. */
function forwardedHeaders(raw: readonly string[], assertion: string): string[] {
  const out: string[] = [];
  for (let index = 0; index + 1 < raw.length; index += 2) {
    const name = raw[index] ?? "";
    const lower = name.toLowerCase();
    if (lower === ID_HEADER || lower === SECRET_HEADER || lower === ASSERTION_HEADER) {
      continue;
    }
    out.push(name, raw[index + 1] ?? "");
  }
  out.push("Cf-Access-Jwt-Assertion", assertion);
  return out;
}

function answer(response: ServerResponse, status: number, headers: Record<string, string>, body: string): void {
  response.writeHead(status, headers);
  response.end(body);
}

async function serve(team: StandInTeam, worker: URL, request: IncomingMessage, response: ServerResponse) {
  const id = request.headers[ID_HEADER];
  const secret = request.headers[SECRET_HEADER];
  if (id === undefined && secret === undefined) {
    answer(response, 302, { location: `https://${team.domain}/cdn-cgi/access/login` }, "");
    request.resume();
    return;
  }
  if (!same(id, team.clientId) || !same(secret, team.clientSecret)) {
    answer(response, 403, { "content-type": "text/plain" }, "Forbidden");
    request.resume();
    return;
  }
  const assertion = await team.assertion(Date.now() / 1000);
  const upstream = forward(
    {
      host: worker.hostname,
      port: worker.port,
      method: request.method,
      path: request.url,
      headers: forwardedHeaders(request.rawHeaders, assertion),
    },
    (reply) => {
      response.writeHead(reply.statusCode ?? 502, reply.rawHeaders);
      reply.pipe(response);
    },
  );
  upstream.on("error", () => {
    if (!response.headersSent) {
      answer(response, 502, { "content-type": "text/plain" }, "Bad Gateway");
    } else {
      response.destroy();
    }
  });
  request.pipe(upstream);
}

/** The proxy as it runs: its address, and how to stop it. */
export interface Proxy {
  readonly url: string;
  /** The address its socket is bound to, as the socket gives it. */
  readonly address: AddressInfo;
  close(): Promise<void>;
}

/** The proxy, listening on 127.0.0.1 at a port the system picks, in front of the Worker at `worker`. */
export async function startProxy(team: StandInTeam, worker: URL): Promise<Proxy> {
  const server: Server = createServer((request, response) => {
    serve(team, worker, request, response).catch(() => {
      if (!response.headersSent) {
        answer(response, 502, { "content-type": "text/plain" }, "Bad Gateway");
      }
    });
  });
  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => {
      server.off("error", reject);
      resolve();
    });
  });
  const address = server.address() as AddressInfo;
  return {
    url: `http://127.0.0.1:${String(address.port)}`,
    address,
    close: () =>
      new Promise<void>((resolve) => {
        server.close(() => resolve());
        server.closeAllConnections();
      }),
  };
}
