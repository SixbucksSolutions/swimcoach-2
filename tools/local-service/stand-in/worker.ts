// The stand-in Worker (docs/design.md, section 2.8): it answers with what reached it, so that the local service's
// tests can see what the service gives a Worker. It is not 2.0's Worker and knows nothing of the board.
//
//   GET /__stand-in/outbound?url=<url>   fetches <url>, with &method=<method> or GET, and says what came back
//   GET /__stand-in/count                adds one to a count kept in a Durable Object, and answers the count
//   anything else                        the request, its body, the Worker's settings, and the team's keys as fetched

/** The little of a Durable Object's state the counter uses. */
interface CounterState {
  readonly storage: {
    get(key: string): Promise<unknown>;
    put(key: string, value: number): Promise<void>;
  };
}

interface CounterStub {
  fetch(request: Request): Promise<Response>;
}

interface Env {
  readonly [name: string]: unknown;
  readonly COUNTER: {
    idFromName(name: string): unknown;
    get(id: unknown): CounterStub;
  };
}

/** What the stand-in answers for any request but its two own paths. */
export interface Echo {
  readonly method: string;
  readonly path: string;
  readonly headers: Readonly<Record<string, string>>;
  /** The request's body, as text. */
  readonly body: string;
  /** Every setting of the Worker that is text, by name. */
  readonly settings: Readonly<Record<string, string>>;
  /** Every name the Worker's env holds, settings and bindings alike. */
  readonly names: readonly string[];
  /** The team's keys as the Worker's fetch of them answered, or why it failed. */
  readonly keys: { readonly status: number; readonly body: unknown } | { readonly error: string } | null;
}

export class Counter {
  readonly #state: CounterState;

  constructor(state: CounterState) {
    this.#state = state;
  }

  async fetch(): Promise<Response> {
    const before = await this.#state.storage.get("count");
    const count = (typeof before === "number" ? before : 0) + 1;
    await this.#state.storage.put("count", count);
    return Response.json({ count });
  }
}

async function outbound(url: string, method: string): Promise<Response> {
  try {
    const response = await fetch(url, { method });
    return Response.json({ ok: true, status: response.status });
  } catch (error) {
    return Response.json({ ok: false, error: String(error) });
  }
}

async function keys(domain: unknown): Promise<Echo["keys"]> {
  if (typeof domain !== "string" || domain === "") {
    return null;
  }
  try {
    const response = await fetch(`https://${domain}/cdn-cgi/access/certs`);
    const text = await response.text();
    let body: unknown = text;
    try {
      body = JSON.parse(text);
    } catch {
      // The body stays as text.
    }
    return { status: response.status, body };
  } catch (error) {
    return { error: String(error) };
  }
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname === "/__stand-in/outbound") {
      return outbound(url.searchParams.get("url") ?? "", url.searchParams.get("method") ?? "GET");
    }
    if (url.pathname === "/__stand-in/count") {
      return env.COUNTER.get(env.COUNTER.idFromName("count")).fetch(request);
    }
    const settings: Record<string, string> = {};
    for (const [name, value] of Object.entries(env)) {
      if (typeof value === "string") {
        settings[name] = value;
      }
    }
    const echo: Echo = {
      method: request.method,
      path: url.pathname + url.search,
      headers: Object.fromEntries(request.headers),
      body: await request.text(),
      settings,
      names: Object.keys(env).sort(),
      keys: await keys(env["ACCESS_TEAM_DOMAIN"]),
    };
    return Response.json(echo);
  },
};
