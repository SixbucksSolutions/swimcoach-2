// shared/cli.ts — face of `rules` (docs/design.md 2.2). What the command's one request (cli.md 6) and the carry-over's
// requests share.

/** How long one request waits for its answer before it gives up (cli.md 6). */
export const TIMEOUT_MS = 15_000;
