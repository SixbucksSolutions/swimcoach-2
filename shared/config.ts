// shared/config.ts — shared file. Reading the config file of cli.md 5, for the command and the carry-over.

/** The config file's three keys, the url's slashes at its end dropped. Unknown keys are ignored. */
export interface CliConfig {
  readonly url: string;
  readonly access_client_id: string;
  readonly access_client_secret: string;
}

/** Why a config file cannot be used (cli.md 5). Each caller puts it in its own words; the command exits 6 on any. */
export type ConfigProblem =
  | { readonly kind: "unreadable" | "not_utf8" | "not_json" | "not_object" | "bad_url" }
  | { readonly kind: "missing_key"; readonly key: keyof CliConfig };

export type ConfigRead =
  | { readonly ok: true; readonly config: CliConfig }
  | { readonly ok: false; readonly problem: ConfigProblem };

const KEYS = ["url", "access_client_id", "access_client_secret"] as const;

/** TextDecoder and URL are globals of Node, the Workers runtime and the browser, but not of the language. */
const web = globalThis as unknown as {
  readonly TextDecoder: new (
    label: "utf-8",
    options: { readonly fatal: true },
  ) => { decode(bytes: Uint8Array): string };
  readonly URL: new (url: string) => { readonly protocol: string };
};

function problem(found: ConfigProblem): ConfigRead {
  return { ok: false, problem: found };
}

/**
 * `bytes` is the file's content, or null when it is missing or cannot be read. A leading byte order mark is accepted.
 * A key is missing when it is absent or not a string. The url MUST parse, and be http: or https:.
 */
export function readConfig(bytes: Uint8Array | null): ConfigRead {
  if (bytes === null) {
    return problem({ kind: "unreadable" });
  }
  let text: string;
  try {
    text = new web.TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    return problem({ kind: "not_utf8" });
  }
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    return problem({ kind: "not_json" });
  }
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    return problem({ kind: "not_object" });
  }
  const found: Record<string, string> = {};
  for (const key of KEYS) {
    const entry: unknown = (value as Record<string, unknown>)[key];
    if (typeof entry !== "string") {
      return problem({ kind: "missing_key", key });
    }
    found[key] = entry;
  }
  const url = (found.url ?? "").replace(/\/+$/u, "");
  let protocol: string;
  try {
    protocol = new web.URL(url).protocol;
  } catch {
    return problem({ kind: "bad_url" });
  }
  if (protocol !== "http:" && protocol !== "https:") {
    return problem({ kind: "bad_url" });
  }
  return {
    ok: true,
    config: {
      url,
      access_client_id: found.access_client_id ?? "",
      access_client_secret: found.access_client_secret ?? "",
    },
  };
}
