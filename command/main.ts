// The command's entry: the real CommandIo, and the exit code runCommand resolves with. bin/swimcoach and
// bin/swimcoach.cmd run this file with Node.
import { readFile } from "node:fs/promises";
import { homedir } from "node:os";
import { runCommand } from "./api.ts";

async function readStdin(): Promise<Uint8Array> {
  const chunks: Buffer[] = [];
  for await (const chunk of process.stdin) {
    chunks.push(chunk as Buffer);
  }
  return Buffer.concat(chunks);
}

// The home folder as Node finds it: HOME on POSIX and USERPROFILE on Windows when they are set, else the account's own.
const windows = process.platform === "win32";

process.exitCode = await runCommand({
  argv: process.argv.slice(2),
  platform: process.platform,
  home: {
    HOME: windows ? process.env.HOME : homedir(),
    USERPROFILE: windows ? homedir() : process.env.USERPROFILE,
  },
  stdout: (text) => {
    process.stdout.write(text);
  },
  stderr: (text) => {
    process.stderr.write(text);
  },
  readFile: async (path) => await readFile(path),
  readStdin,
  fetch: globalThis.fetch,
});
