import { describe, expect, it } from "vitest";
import {
  blank, CLEAR, crop, drawLine, drawLineInto, drawShape, drawSoftLineInto, erase, flipX, floodFill, fromHex, getPixel, place,
  replaceColor, resample, rotateLeft, shift, sliceGrid, startSoftStroke, toHex, usedColors, visibleRect, type Rgba,
} from "./pixels";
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
  it("시트를 자르고 빈 칸은 표시한다", () => {
    const sheet = drawLine(blank(8, 8), 5, 1, 5, 1, 1, RED);
    const cells = sliceGrid(sheet, 2, 2);
    expect(cells.map((r) => r.map(Boolean))).toEqual([[false, true], [false, false]]);
    expect(getPixel(cells[0][1]!, 1, 1)).toEqual(RED);
  });
  it("떼어 낸 조각을 밖으로 옮겼다 되돌려도 그대로다", () => {
    const p = drawLine(blank(6, 6), 1, 1, 4, 4, 1, RED);
    const area = { x: 1, y: 1, width: 2, height: 2 };
    const [base, piece] = [erase(p, area), crop(p, area)];
    expect(getPixel(base, 1, 1)).toEqual(CLEAR);
    expect(getPixel(base, 3, 3)).toEqual(RED);
    expect(visibleRect(place(base, piece, -9, 0))).toEqual({ x: 3, y: 3, width: 2, height: 2 });
    expect(place(base, piece, 1, 1).data).toEqual(p.data);
  });
  it("도형은 끄는 방향과 상관없고 속을 비울 수 있다", () => {
    const a = drawShape(blank(9, 9), "rect", 6, 6, 1, 1, 1, RED, false);
    expect(a.data).toEqual(drawShape(blank(9, 9), "rect", 1, 1, 6, 6, 1, RED, false).data);
    expect(getPixel(a, 3, 3)).toEqual(CLEAR);
    expect(visibleRect(a)).toEqual({ x: 1, y: 1, width: 6, height: 6 });
    const circle = drawShape(blank(9, 9), "ellipse", 0, 0, 8, 8, 1, RED, true);
    expect(getPixel(circle, 0, 0)).toEqual(CLEAR);
    expect(getPixel(circle, 4, 4)).toEqual(RED);
  });
  it("같은 색만 바꾸고 많이 쓴 순서로 센다", () => {
    const p = drawLine(drawLine(blank(4, 4), 0, 0, 3, 0, 1, RED), 0, 1, 0, 1, 1, [0, 0, 255, 255]);
    expect(usedColors(p, 9)).toEqual(["#ff0000", "#0000ff"]);
    expect(usedColors(replaceColor(p, "#ff0000", "#00ff00"), 9)).toEqual(["#00ff00", "#0000ff"]);
  });
  it("늘이고 돌린다", () => {
    const p = drawLine(blank(3, 2), 2, 0, 2, 0, 1, RED);
    expect(visibleRect(resample(p, 6, 4))).toEqual({ x: 4, y: 0, width: 2, height: 2 });
    expect(getPixel(rotateLeft(p), 0, 0)).toEqual(RED);
  });
  it("색상 변환", () => expect(toHex(fromHex("#0a1bff"))).toBe("#0a1bff"));
});

describe("부드러운 붓", () => {
  it("가운데는 진하게, 가장자리는 부드럽게 칠한다", () => {
    const s = startSoftStroke(blank(16, 16));
    const r = drawSoftLineInto(s, 8, 8, 8, 8, 6, RED);
    expect(getPixel(s.pixels, 8, 8)).toEqual(RED);
    const edge = getPixel(s.pixels, 11, 8);
    expect(edge[3]).toBeGreaterThan(0);
    expect(edge[3]).toBeLessThan(255);
    expect(getPixel(s.pixels, 12, 8)).toEqual(CLEAR);
    // 바뀐 곳은 돌려준 범위 안에만 있다.
    expect(r).toEqual({ x: 5, y: 5, width: 7, height: 7 });
    expect(getPixel(s.pixels, 0, 0)).toEqual(CLEAR);
  });
  it("한 획 안에서 겹쳐 칠해도 불투명도가 쌓이지 않는다", () => {
    const once = startSoftStroke(blank(20, 20));
    drawSoftLineInto(once, 4, 10, 16, 10, 6, RED, 0.5);
    const twice = startSoftStroke(blank(20, 20));
    drawSoftLineInto(twice, 4, 10, 16, 10, 6, RED, 0.5);
    drawSoftLineInto(twice, 16, 10, 4, 10, 6, RED, 0.5);
    expect(twice.pixels.data).toEqual(once.pixels.data);
    const center = getPixel(once.pixels, 10, 10);
    expect(center[3]).toBeGreaterThan(100);
    expect(center[3]).toBeLessThan(150);
  });
  it("지우기는 투명도를 덜어 내고 바깥은 그대로 둔다", () => {
    const base = drawShape(blank(16, 16), "rect", 0, 0, 15, 15, 1, RED, true);
    const s = startSoftStroke(base);
    drawSoftLineInto(s, 8, 8, 8, 8, 6, RED, 1, true);
    expect(getPixel(s.pixels, 8, 8)[3]).toBe(0);
    const edge = getPixel(s.pixels, 11, 8)[3];
    expect(edge).toBeGreaterThan(0);
    expect(edge).toBeLessThan(255);
    expect(getPixel(s.pixels, 12, 8)).toEqual(RED);
  });
});

describe("frameAt", () => {
  const frames = [100, 50].map((durationMs) => ({ image: "", durationMs, anchorX: 0, anchorY: 0 }));
  it("반복하거나 마지막에서 멈춘다", () => {
    expect([0, 99, 100, 149, 150].map((t) => frameAt(frames, true, t))).toEqual([0, 0, 1, 1, 0]);
    expect(frameAt(frames, false, 999)).toBe(1);
  });
});
