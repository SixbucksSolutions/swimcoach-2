// The resolution every image in the repository carries (AGENTS.md: images are PNGs at 300 DPI), shared by
// render.ts and reference.ts. A browser's screenshot has none.
import { crc32 } from "node:zlib";

// 300 dots per inch is 11811 pixels per meter (300 / 0.0254, rounded).
const PIXELS_PER_METER = 11_811;
const PNG_SIGNATURE_BYTES = 8;
const IHDR_END = 33;

/** The PNG with a pHYs chunk (300 DPI) placed straight after IHDR, as the PNG specification requires. */
function stamp300Dpi(png: Buffer): Buffer {
  // biome-ignore lint/security/noSecrets: the eight-byte PNG signature, not a secret.
  if (png.subarray(0, PNG_SIGNATURE_BYTES).toString("latin1") !== "\u0089PNG\r\n\u001a\n") {
    throw new Error("The screenshot is not a PNG.");
  }
  const data = Buffer.alloc(9);
  data.writeUInt32BE(PIXELS_PER_METER, 0);
  data.writeUInt32BE(PIXELS_PER_METER, 4);
  data.writeUInt8(1, 8); // unit: the meter
  const typeAndData = Buffer.concat([Buffer.from("pHYs", "latin1"), data]);
  const chunk = Buffer.alloc(typeAndData.length + 8);
  chunk.writeUInt32BE(data.length, 0);
  typeAndData.copy(chunk, 4);
  chunk.writeUInt32BE(crc32(typeAndData), typeAndData.length + 4);
  return Buffer.concat([png.subarray(0, IHDR_END), chunk, png.subarray(IHDR_END)]);
}

export { stamp300Dpi };
