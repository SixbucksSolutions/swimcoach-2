// Compares 2.0's reference renders with 1.0's, pixel by pixel (localswim #0139, docs/proofs/look.md).
//
//   node tools/look-diff/main.ts <1.0's folder> <2.0's folder> [--pictures <dir>] [--only <text>]
//
// Both folders hold iphone-16-pro/ and ipad-air-11/, as acceptance/ui/reference.ts writes them. For each render it
// prints the differing pixels and where they cluster, in CSS px. --pictures writes, for each render that differs,
// 1.0's render faded with the differing pixels red. Exit 0 when nothing differs, 1 when something does, 2 on a usage
// error.
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import process from "node:process";
import { parseArgs } from "node:util";
import { compareImages } from "./diff.ts";
import { decodePng, encodePng } from "./png.ts";

const DEVICES = [
  { folder: "iphone-16-pro", scale: 3 },
  { folder: "ipad-air-11", scale: 2 },
] as const;

/** Differing pixels this close together, in CSS px, are one region. */
const REGION_CSS_PX = 4;
const SHOWN_REGIONS = 6;

function css(value: number, scale: number): string {
  return (value / scale).toFixed(0);
}

function main(): number {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: { pictures: { type: "string" }, only: { type: "string" } },
  });
  const [before, after] = positionals;
  if (before === undefined || after === undefined || positionals.length !== 2) {
    process.stderr.write(
      "Usage: node tools/look-diff/main.ts <1.0's folder> <2.0's folder> [--pictures <dir>] [--only <text>]\n",
    );
    return 2;
  }
  let differs = false;
  for (const { folder, scale } of DEVICES) {
    const names = readdirSync(join(before, folder))
      .filter((name) => name.endsWith(".png") && name.includes(values.only ?? ""))
      .sort();
    for (const name of names) {
      const a = decodePng(readFileSync(join(before, folder, name)));
      const b = decodePng(readFileSync(join(after, folder, name)));
      const difference = compareImages(a, b, REGION_CSS_PX * scale);
      const state = `${folder}/${name.replace(/\.png$/u, "")}`;
      if (difference.pixels === 0) {
        process.stdout.write(`${state}: 0\n`);
        continue;
      }
      differs = true;
      const regions = difference.regions
        .slice(0, SHOWN_REGIONS)
        .map(
          (r) =>
            `${r.pixels} at x ${css(r.left, scale)}-${css(r.right, scale)} y ${css(r.top, scale)}-${css(r.bottom, scale)}`,
        );
      const more = difference.regions.length > SHOWN_REGIONS ? `; ${difference.regions.length - SHOWN_REGIONS} more` : "";
      process.stdout.write(`${state}: ${difference.pixels} (${regions.join("; ")}${more})\n`);
      if (values.pictures !== undefined) {
        mkdirSync(join(values.pictures, folder), { recursive: true });
        writeFileSync(join(values.pictures, folder, name), encodePng(difference.picture));
      }
    }
  }
  return differs ? 1 : 0;
}

if (import.meta.main) {
  process.exitCode = main();
}
