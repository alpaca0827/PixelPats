import { describe, expect, it } from "vitest";
import { blank, CLEAR, drawLine, drawLineInto, flipX, floodFill, fromHex, getPixel, shift, sliceSheet, toHex, type Rgba } from "./pixels";
import { frameAt } from "./animation";

const RED: Rgba = [255, 0, 0, 255];

describe("pixels", () => {
  it("선이 끊기지 않고 원본을 바꾸지 않는다", () => {
    const a = blank(8, 8);
    const b = drawLine(a, 0, 0, 7, 7, 1, RED);
    for (let i = 0; i < 8; i++) expect(getPixel(b, i, i)).toEqual(RED);
    expect(getPixel(a, 0, 0)).toEqual(CLEAR);
  });
  it("가장자리를 벗어난 붓질이 반대편으로 넘어가지 않는다", () => {
    const b = drawLine(blank(4, 4), 3, 1, 3, 1, 3, RED);
    expect(getPixel(b, 0, 1)).toEqual(CLEAR);
    expect(getPixel(b, 0, 2)).toEqual(CLEAR);
    expect(getPixel(b, 2, 1)).toEqual(RED);
  });
  it("직접 고친 영역이 돌려준 범위 안에 있다", () => {
    const p = blank(20, 20);
    const d = drawLineInto(p, 12, 4, 6, 9, 4, RED);
    let painted = 0;
    for (let y = 0; y < 20; y++) {
      for (let x = 0; x < 20; x++) {
        if (!getPixel(p, x, y)[3]) continue;
        painted++;
        expect(x >= d.x && x < d.x + d.width && y >= d.y && y < d.y + d.height).toBe(true);
      }
    }
    expect(painted).toBeGreaterThan(16);
  });
  it("채우기는 경계를 넘지 않는다", () => {
    const wall = drawLine(blank(5, 5), 2, 0, 2, 4, 1, [0, 0, 0, 255]);
    const b = floodFill(wall, 0, 0, RED);
    expect(getPixel(b, 1, 4)).toEqual(RED);
    expect(getPixel(b, 3, 0)).toEqual(CLEAR);
  });
  it("뒤집기와 이동", () => {
    const a = drawLine(blank(4, 4), 0, 0, 0, 0, 1, RED);
    expect(getPixel(flipX(a), 3, 0)).toEqual(RED);
    expect(getPixel(shift(a, 1, 2), 1, 2)).toEqual(RED);
  });
  it("시트를 자르고 빈 칸은 버린다", () => {
    const sheet = drawLine(blank(8, 4), 5, 1, 5, 1, 1, RED);
    const cells = sliceSheet(sheet, 2, 1);
    expect(cells).toHaveLength(1);
    expect(getPixel(cells[0], 1, 1)).toEqual(RED);
  });
  it("색상 변환", () => expect(toHex(fromHex("#0a1bff"))).toBe("#0a1bff"));
});

describe("frameAt", () => {
  const frames = [100, 50].map((durationMs) => ({ image: "", durationMs, anchorX: 0, anchorY: 0 }));
  it("반복하거나 마지막에서 멈춘다", () => {
    expect([0, 99, 100, 149, 150].map((t) => frameAt(frames, true, t))).toEqual([0, 0, 1, 1, 0]);
    expect(frameAt(frames, false, 999)).toBe(1);
  });
});
