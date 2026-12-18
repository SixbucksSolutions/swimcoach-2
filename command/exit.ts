// The command's exit codes (cli.md 4): one table, which every file of the command returns from and the help prints.

/** Each exit code by what it means. */
export const EXIT = {
  ok: 0,
  failed: 1,
  usage: 2,
  notTracked: 3,
  refused: 4,
  auth: 5,
  config: 6,
  unreachable: 7,
} as const;

/** What each exit code means, in the help's words. */
const MEANS: { readonly [K in keyof typeof EXIT]: string } = {
  ok: "success",
  failed: "unexpected failure",
  usage: "usage or validation error",
  notTracked: "not tracked",
  refused: "refused by the server",
  auth: "authentication failed",
  config: "config file problem",
  unreachable: "server unreachable or failed",
};

/** The help's sentence for the exit codes, in the codes' order. */
export const EXIT_CODES = `Exit codes: ${Object.entries(EXIT)
  .sort(([, a], [, b]) => a - b)
  .map(([name, code]) => `${String(code)} ${MEANS[name as keyof typeof EXIT]}`)
  .join(", ")}.`;
