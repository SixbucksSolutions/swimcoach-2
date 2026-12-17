// The reference renders: one PNG of every screen state, on the iPhone 16 Pro and the iPad Air, from a
// made-up board at a fixed time, with every animation held at one frame (localswim #0096). V2 is compared
// with them by eye: run the same command on V2 and look at the two folders side by side. It answers the
// page's state polls through the UI harness as the suite does, so it never writes to the server.
//
//   node acceptance/ui/reference.ts --local public [--out <dir>] [--only <text>]
//   node acceptance/ui/reference.ts --config <file> [--out <dir>] [--only <text>]
//
// --local serves a page directory on this machine; --config opens a running service (cli.json's shape).
// --out defaults to design/v1-reference. --only renders the states whose name holds the text.
import { mkdir, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import process from "node:process";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { webkit } from "playwright";
import { loadConfig } from "../api/config.ts";
import { type CaseContext, startUi, type Target, type UiRun } from "./harness.ts";
import { stamp300Dpi } from "./png.ts";
import { MOMENT } from "./reference/data.ts";
import { type Screen, STATES, type State, toEnd } from "./reference/states.ts";
import { holdStill } from "./reference/still.ts";
import { serveDirectory } from "./serve.ts";

const USAGE =
  "Usage: node acceptance/ui/reference.ts (--local <dir> | --config <file>) [--out <dir>] [--only <text>]\n";
const USAGE_ERROR = 2;
const BYTES_PER_MB = 1_000_000;

/** The folder each device's renders go to. */
const FOLDERS: Readonly<Record<Screen, string>> = { phone: "iphone-16-pro", ipad: "ipad-air-11" };

function fail(message: string): never {
  process.stderr.write(`${message}\n${USAGE}`);
  process.exit(USAGE_ERROR);
}

interface Service {
  readonly target: Target;
  readonly stop: () => Promise<void>;
}

/** The page to render: a directory served on this machine, or the service a config file names. */
async function serviceFrom(local?: string, config?: string): Promise<Service> {
  if (local !== undefined && config === undefined) {
    const { url, stop } = await serveDirectory(local);
    return { target: { url, headers: {} }, stop };
  }
  if (config === undefined || local !== undefined) {
    return fail("Give exactly one of --local and --config.");
  }
  const loaded = await loadConfig(config);
  if (!loaded.ok) {
    return fail(loaded.message);
  }
  const { url, accessClientId, accessClientSecret } = loaded.config;
  return {
    target: {
      url: url.replace(/\/+$/u, ""),
      headers: {
        "CF-Access-Client-Id": accessClientId,
        "CF-Access-Client-Secret": accessClientSecret,
      },
    },
    stop: () => Promise.resolve(),
  };
}

/** Holds the page still and writes what it shows; returns the bytes written. */
async function shoot(ctx: CaseContext, state: State, file: string): Promise<number> {
  await holdStill(ctx, state.breathAt ?? 0);
  const png = stamp300Dpi(await ctx.page.screenshot());
  await writeFile(file, png);
  return png.length;
}

/** Renders one state on one device; returns the bytes of each file written. */
async function render(ui: UiRun, screen: Screen, state: State, folder: string): Promise<number[]> {
  const ctx = await ui.newContext(screen, MOMENT);
  try {
    await state.show(ctx, screen);
    const sizes = [await shoot(ctx, state, join(folder, `${state.name}.png`))];
    if (state.bottom === true && (await toEnd(ctx))) {
      sizes.push(await shoot(ctx, state, join(folder, `${state.name}-bottom.png`)));
    }
    const [failure] = ctx.failures();
    if (failure !== undefined) {
      throw new Error("The page's state route could not give an answer.", { cause: failure });
    }
    return sizes;
  } finally {
    await ctx.close();
  }
}

const { values } = parseArgs({
  options: {
    config: { type: "string" },
    local: { type: "string" },
    only: { type: "string" },
    out: { type: "string" },
  },
  strict: true,
});
const outDir = resolve(
  values.out ?? fileURLToPath(new URL("../../design/v1-reference/", import.meta.url)),
);
const states = STATES.filter((state) => state.name.includes(values.only ?? ""));
if (states.length === 0) {
  fail(`No state's name holds "${values.only}".`);
}
const service = await serviceFrom(values.local, values.config);
const browser = await startUi(service.target, "webkit");
const sizes: number[] = [];

/** Renders every chosen state on one device, one page at a time, so a slow machine draws each alone. */
async function renderAll(screen: Screen): Promise<void> {
  const folder = join(outDir, FOLDERS[screen]);
  await mkdir(folder, { recursive: true });
  for (const state of states) {
    process.stdout.write(`${FOLDERS[screen]}/${state.name}\n`);
    // biome-ignore lint/performance/noAwaitInLoops: one page at a time, as above
    sizes.push(...(await render(browser, screen, state, folder)));
  }
}

try {
  await renderAll("phone");
  await renderAll("ipad");
} finally {
  await browser.close();
  await service.stop();
}
const total = sizes.reduce((sum, size) => sum + size, 0) / BYTES_PER_MB;
const build = /webkit[^/\\]*-\d+/u.exec(webkit.executablePath())?.[0] ?? "unknown build";
process.stdout.write(
  `Wrote ${sizes.length} PNGs, ${total.toFixed(1)} MB, to ${outDir} with WebKit ${browser.version()} (${build}).\n`,
);
