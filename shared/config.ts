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
  | { readonly kind: "missing_keys"; readonly keys: readonly (keyof CliConfig)[] };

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
 * `bytes` is the file's content, or null when it is missing or cannot be read. Up to two leading byte order marks are
 * accepted, as 1.0 accepts them; a third is not valid JSON. A key is missing when it is absent, not a string, or empty,
 * and every missing key is named, in the order of KEYS, before the url is checked. The url MUST parse, and be http: or
 * https:.
 */
export function readConfig(bytes: Uint8Array | null): ConfigRead {
  if (bytes === null) {
    return problem({ kind: "unreadable" });
  }
  let text: string;
  try {
    text = new web.TextDecoder("utf-8", { fatal: true }).decode(bytes).replace(/^\uFEFF/u, "");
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
  const record = value as Readonly<Record<string, unknown>>;
  const found: Record<string, string> = {};
  const missing: (keyof CliConfig)[] = [];
  for (const key of KEYS) {
    const entry = record[key];
    if (typeof entry === "string" && entry !== "") {
      found[key] = entry;
    } else {
      missing.push(key);
    }
  }
  if (missing.length > 0) {
    return problem({ kind: "missing_keys", keys: missing });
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
