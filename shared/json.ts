// shared/json.ts — face of `rules` (docs/design.md 2.2). Reading JSON that comes from outside: its bytes as text, and
// its objects, for the rules, the config file, the command and the carry-over.

/** TextDecoder is a global of Node, the Workers runtime and the browser, but not of the language. */
const web = globalThis as unknown as {
  readonly TextDecoder: new (
    label: "utf-8",
    options: { readonly fatal: true },
  ) => { decode(bytes: Uint8Array): string };
};

/** A JSON object: not null, not an array. */
export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/**
 * The text of UTF-8 bytes, with up to two leading byte order marks dropped, as 1.0 drops them: the decoder drops one,
 * and one more is dropped here. A third stays. Throws a TypeError when the bytes are not valid UTF-8.
 */
export function decodeUtf8(bytes: Uint8Array): string {
  return new web.TextDecoder("utf-8", { fatal: true }).decode(bytes).replace(/^\uFEFF/u, "");
}
