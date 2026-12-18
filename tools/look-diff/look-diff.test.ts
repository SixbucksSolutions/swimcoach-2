// The comparison of renders (localswim #0139): its PNG reader and writer, and the comparison itself.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { compareImages } from "./diff.ts";
import { decodePng, encodePng, type Image } from "./png.ts";

/** A `width` x `height` image of one gray. */
function gray(width: number, height: number): Image {
  return { width, height, rgba: new Uint8Array(width * height * 4).fill(0x80) };
}

/** A copy of `image` with each of `points`, an x and a y, made white. */
function withWhite(image: Image, points: readonly (readonly [number, number])[]): Image {
  const rgba = Uint8Array.from(image.rgba);
  for (const [x, y] of points) {
    rgba.fill(0xff, (y * image.width + x) * 4, (y * image.width + x) * 4 + 4);
  }
  return { ...image, rgba };
}

describe("the PNG reader and writer", () => {
  it("reads back what it wrote", () => {
    const image = withWhite(gray(5, 4), [[1, 2], [4, 3]]);
    const read = decodePng(encodePng(image));
    assert.equal(read.width, 5);
    assert.equal(read.height, 4);
    assert.deepEqual(read.rgba, image.rgba);
  });

  it("reads a reference render: 1206 x 2622, the phone's 402 x 874 at 3x, and finds it equal to itself", () => {
    const png = readFileSync(new URL("../../design/v1-reference/iphone-16-pro/overview-empty.png", import.meta.url));
    const image = decodePng(png);
    assert.deepEqual([image.width, image.height], [1206, 2622]);
    assert.equal(compareImages(image, image, 8).pixels, 0);
  });

  it("refuses what is not a PNG", () => {
    assert.throws(() => decodePng(new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8])), /^Error: Not a PNG\.$/u);
  });
});

describe("compareImages", () => {
  it("counts the differing pixels, and groups those within a cell of each other, the largest group first", () => {
    const a = gray(20, 20);
    const b = withWhite(a, [[1, 1], [2, 2], [15, 15]]);
    const difference = compareImages(a, b, 4);
    assert.equal(difference.pixels, 3);
    assert.deepEqual(difference.regions, [
      { left: 0, top: 0, right: 4, bottom: 4, pixels: 2 },
      { left: 12, top: 12, right: 16, bottom: 16, pixels: 1 },
    ]);
  });

  it("draws each differing pixel red on the first image faded to gray", () => {
    const a = gray(4, 4);
    const { picture } = compareImages(a, withWhite(a, [[3, 0]]), 4);
    assert.deepEqual([...picture.rgba.subarray(12, 16)], [0xe0, 0, 0, 0xff]);
    assert.notDeepEqual([...picture.rgba.subarray(0, 4)], [0xe0, 0, 0, 0xff]);
  });

  it("refuses images of different sizes", () => {
    assert.throws(() => compareImages(gray(2, 2), gray(2, 3), 4), /^Error: The sizes differ: 2 x 2 and 2 x 3\.$/u);
  });
});
