// Words more than one file of the command prints.
import type { Problem } from "../shared/contract.ts";

/** How a problem is named: by its flag when the body came from flags, by its JSON Pointer from --file (cli.md 4). */
export type Naming = "flags" | "pointer";

/** The first letter of a line made a capital, as every line a person reads starts (cli.md 4). */
export function capitalize(text: string): string {
  return text.slice(0, 1).toUpperCase() + text.slice(1);
}

/** One problem's line: `Problem with --cap-hours: ...`, `Problem at /cap_hours: ...` or `Problem at the body: ...`. */
export function problemLine(problem: Problem, naming: Naming): string {
  if (problem.path === "") {
    return `Problem at the body: ${problem.message}`;
  }
  if (naming === "pointer") {
    return `Problem at ${problem.path}: ${problem.message}`;
  }
  const last = problem.path.slice(problem.path.lastIndexOf("/") + 1);
  return `Problem with --${last.replaceAll("_", "-")}: ${problem.message}`;
}
