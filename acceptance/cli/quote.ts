// Gets the suite's words through each shell unchanged.
//
// Node starts a program on Windows without a shell and quotes its arguments itself, but it refuses to
// start a .cmd file that way. Such a command goes through cmd.exe, which reads a batch file's
// arguments twice: once as it reads the line, and again where the batch file writes them out with
// %*. So each argument is quoted for the program that ends up reading it, then every character that
// means something to cmd, the quotes included, gets a caret for each of the two readings. With no
// bare quote left, cmd never enters a quoted state in which a caret would stay in the text, and a
// caret inside %NAME% keeps it from naming a variable.

const CMD_SPECIAL = /[()[\]%!^"`<>&|;, *?]/gu;

/** One argument as a Windows program's own start-up code reads it. */
function quoteArgument(argument: string): string {
  const doubled = argument.replace(/\\+(?="|$)/gu, "$&$&");
  return `"${doubled.replaceAll('"', '\\"')}"`;
}

function caret(text: string): string {
  return text.replace(CMD_SPECIAL, "^$&");
}

/** The line that makes cmd.exe run a batch file with these arguments, whatever they hold. */
function batchLine(program: string, args: readonly string[]): string {
  return [`"${program}"`, ...args.map((arg) => caret(caret(quoteArgument(arg))))].join(" ");
}

/** A word in double quotes, as contract/cli.md section 7 writes a name with spaces in every shell. */
function doubleQuoted(word: string): string {
  return `"${word}"`;
}

export { batchLine, doubleQuoted };
