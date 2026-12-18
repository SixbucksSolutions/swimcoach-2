// Compares two renders of the same state pixel by pixel (localswim #0139).
import type { Image } from "./png.ts";

/** One cluster of differing pixels, in the image's own pixels. */
export interface Region {
  readonly left: number;
  readonly top: number;
  readonly right: number;
  readonly bottom: number;
  readonly pixels: number;
}

/** What differs between two images of one size. */
export interface Difference {
  /** Pixels where any channel differs. */
  readonly pixels: number;
  /** The differing pixels, grouped into clusters, largest first. */
  readonly regions: readonly Region[];
  /** The first image grayed out and faded, with every differing pixel red. */
  readonly picture: Image;
}

/**
 * Compares `a` with `b`. Differing pixels closer than `cell` pixels to each other fall in one region. Images of
 * different sizes are an error.
 */
export function compareImages(a: Image, b: Image, cell: number): Difference {
  if (a.width !== b.width || a.height !== b.height) {
    throw new Error(`The sizes differ: ${a.width} x ${a.height} and ${b.width} x ${b.height}.`);
  }
  const { width, height } = a;
  const columns = Math.ceil(width / cell);
  const rows = Math.ceil(height / cell);
  const cells = new Int32Array(columns * rows);
  const picture = new Uint8Array(a.rgba.length);
  let pixels = 0;
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const i = (y * width + x) * 4;
      const same =
        a.rgba[i] === b.rgba[i] &&
        a.rgba[i + 1] === b.rgba[i + 1] &&
        a.rgba[i + 2] === b.rgba[i + 2] &&
        a.rgba[i + 3] === b.rgba[i + 3];
      if (same) {
        const gray = ((a.rgba[i] ?? 0) + (a.rgba[i + 1] ?? 0) + (a.rgba[i + 2] ?? 0)) / 3;
        const faded = Math.round(255 - (255 - gray) * 0.25);
        picture[i] = faded;
        picture[i + 1] = faded;
        picture[i + 2] = faded;
      } else {
        pixels += 1;
        picture[i] = 0xe0;
        picture[i + 1] = 0;
        picture[i + 2] = 0;
        const c = Math.floor(y / cell) * columns + Math.floor(x / cell);
        cells[c] = (cells[c] ?? 0) + 1;
      }
      picture[i + 3] = 0xff;
    }
  }
  const regions: Region[] = [];
  const seen = new Uint8Array(cells.length);
  for (let start = 0; start < cells.length; start += 1) {
    if ((cells[start] ?? 0) === 0 || seen[start] === 1) {
      continue;
    }
    let left = columns;
    let top = rows;
    let right = -1;
    let bottom = -1;
    let count = 0;
    const stack = [start];
    seen[start] = 1;
    while (stack.length > 0) {
      const c = stack.pop() ?? 0;
      const cx = c % columns;
      const cy = Math.floor(c / columns);
      left = Math.min(left, cx);
      top = Math.min(top, cy);
      right = Math.max(right, cx);
      bottom = Math.max(bottom, cy);
      count += cells[c] ?? 0;
      for (let dy = -1; dy <= 1; dy += 1) {
        for (let dx = -1; dx <= 1; dx += 1) {
          const nx = cx + dx;
          const ny = cy + dy;
          if (nx < 0 || ny < 0 || nx >= columns || ny >= rows) {
            continue;
          }
          const n = ny * columns + nx;
          if ((cells[n] ?? 0) > 0 && seen[n] === 0) {
            seen[n] = 1;
            stack.push(n);
          }
        }
      }
    }
    regions.push({
      left: left * cell,
      top: top * cell,
      right: Math.min(width, (right + 1) * cell),
      bottom: Math.min(height, (bottom + 1) * cell),
      pixels: count,
    });
  }
  regions.sort((x, y) => y.pixels - x.pixels);
  return { pixels, regions, picture: { width, height, rgba: picture } };
}
