// A stand-in service inside the suite, for what the real one cannot be made to answer: refusals,
// redirects, broken responses, silence. It records every request, so a case can also prove what the
// command sent, or that it sent nothing.
import { once } from "node:events";
import { createServer, type IncomingHttpHeaders, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import { parseJson } from "../api/json.ts";
import { REPORT_PATH, STOP_PATH } from "../api/transport.ts";

interface Seen {
  readonly method: string;
  readonly path: string;
  readonly headers: IncomingHttpHeaders;
  readonly body: string;
}

type Answer = (seen: Seen, response: ServerResponse) => void;

interface Stub {
  readonly url: string;
  /** Every request, in order. */
  readonly seen: readonly Seen[];
  /** How many connections were opened, with or without a request. */
  readonly contacts: () => number;
  readonly close: () => Promise<void>;
}

/** Answers with a JSON body, as the Worker does. */
function json(status: number, body: unknown, headers: Record<string, string> = {}): Answer {
  return (_seen, response) => {
    response.writeHead(status, { "content-type": "application/json", ...headers });
    response.end(JSON.stringify(body));
  };
}

/** Answers with a body that is not the contract's JSON, as a proxy or a login page does. */
function page(status: number, body: string, headers: Record<string, string> = {}): Answer {
  return (_seen, response) => {
    response.writeHead(status, { "content-type": "text/html", ...headers }).end(body);
  };
}

/** The contract's 200 answer to a report or a stop, echoing the names (api.md 4.5 and 5). */
function accept(seen: Seen, response: ServerResponse): void {
  const { project, milestone } = (parseJson(seen.body) ?? {}) as Record<string, unknown>;
  if (seen.path === STOP_PATH) {
    json(200, { ok: true, project, milestone })(seen, response);
  } else if (seen.path === REPORT_PATH) {
    const received = { received_at: Date.now() / 1000, added: false, sample: "stored" };
    json(200, { ok: true, project, milestone, ...received })(seen, response);
  } else {
    const message = "No route has this path.";
    json(404, { ok: false, error: "not_found", message })(seen, response);
  }
}

async function startStub(answer: Answer): Promise<Stub> {
  const seen: Seen[] = [];
  let contacts = 0;
  const server = createServer((request, response) => {
    const chunks: Buffer[] = [];
    request.on("data", (chunk: Buffer) => chunks.push(chunk));
    request.on("end", () => {
      const { method = "", url = "", headers } = request;
      const entry: Seen = {
        method,
        path: url,
        headers,
        body: Buffer.concat(chunks).toString("utf8"),
      };
      seen.push(entry);
      answer(entry, response);
    });
  });
  server.on("connection", () => {
    contacts += 1;
  });
  await once(server.listen(0, "127.0.0.1"), "listening");
  return {
    url: `http://127.0.0.1:${(server.address() as AddressInfo).port}`,
    seen,
    contacts: () => contacts,
    close: async () => {
      if (server.listening) {
        const closed = once(server, "close");
        server.close();
        server.closeAllConnections();
        await closed;
      }
    },
  };
}

export type { Answer, Seen, Stub };
export { accept, json, page, startStub };
