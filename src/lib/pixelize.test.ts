import { describe, expect, it } from "vitest";
import { animate, illustrate, selectMotions } from "../features/create/build";
import { cutout, KEYS, lean, leanSmooth, pickKey, resampleSmooth, squash, squashSmooth, toSmoothSprites, toSprites } from "./pixelize";
import { blank, getPixel, type Pixels, type Rgba } from "./pixels";

const BG: Rgba = [255, 0, 255, 255];

/** 단색 배경 위에 머리(주황)와 몸(파랑), 다리 두 개를 그린다. `stride`만큼 다리를 벌린다. */
function figure(stride = 0, background = BG, size = 200): Pixels {
  const p = blank(size, size);
  const rect = (x0: number, y0: number, x1: number, y1: number, c: Rgba) => {
    for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) p.data.set(c, (y * size + x) * 4);
  };
  rect(0, 0, size, size, background);
  rect(70, 20, 130, 80, [240, 150, 60, 255]);
  rect(80, 80, 120, 140, [40, 90, 200, 255]);
  rect(82 - stride, 140, 94 - stride, 180, [40, 30, 30, 255]);
  rect(106 + stride, 140, 118 + stride, 180, [40, 30, 30, 255]);
  return p;
}
const opaque = (p: Pixels) => p.data.filter((v, i) => i % 4 === 3 && v > 0).length;
const colorsOf = (p: Pixels) => {
  const set = new Set<string>();
  for (let i = 0; i < p.data.length; i += 4) if (p.data[i + 3]) set.add(p.data.slice(i, i + 3).join());
  return set;
};

describe("pixelize", () => {
  it("배경과 티끌을 지우고 캐릭터는 남긴다", () => {
    const p = figure();
    p.data.set([255, 255, 255, 255], (5 * 200 + 5) * 4);
    const out = cutout(p, 90);
    expect(opaque(out)).toBe(60 * 60 + 40 * 60 + 2 * 12 * 40);
    expect(getPixel(out, 5, 5)[3]).toBe(0);
    expect(getPixel(out, 100, 50)).toEqual([240, 150, 60, 255]);
  });
  it("흐릿한 배경색이 몸 안에 있어도 지우지 않는다", () => {
    const white: Rgba = [250, 250, 250, 255];
    const p = figure(0, white);
    p.data.set(white, (50 * 200 + 100) * 4);
    expect(getPixel(cutout(p, 60), 100, 50)[3]).toBe(255);
  });
  it("이미 투명한 배경은 그대로 쓴다", () => {
    const p = figure(0, [0, 0, 0, 0]);
    expect(cutout(p, 90).data).toEqual(p.data);
  });
  it("프레임의 크기, 색, 머리 위치가 같다", () => {
    const [a, b] = toSprites([figure(), figure(25)].map((p) => cutout(p, 90)), 64, 8);
    expect([a.width, a.height]).toEqual([b.width, b.height]);
    expect(a.height).toBe(64);
    const all = new Set([...colorsOf(a), ...colorsOf(b)]);
    expect(all.size).toBeLessThanOrEqual(8);
    const head = (p: Pixels) => Array.from({ length: p.width }, (_, x) => getPixel(p, x, 10)[3]).indexOf(255);
    expect(Math.abs(head(a) - head(b))).toBeLessThanOrEqual(1);
    expect(getPixel(a, a.width / 2 - 5, 63)[3]).toBe(255);
  });
  it("남은 그림이 없으면 알려 준다", () => {
    expect(() => toSprites([blank(10, 10)], 32, 8)).toThrow("배경");
  });
  it("캐릭터에 없는 배경색을 고른다", () => {
    expect(pickKey([figure()])).toBe(KEYS[1]);
    expect(pickKey([figure(0, [0, 255, 0, 255])])).toBe(KEYS[0]);
  });
  it("변형해도 발은 제자리에 있다", () => {
    const [p] = toSprites([cutout(figure(), 90)], 48, 8);
    const row = (q: Pixels, y: number) => q.data.slice(y * q.width * 4, (y + 1) * q.width * 4);
    expect(row(lean(p, 3), 47)).toEqual(row(p, 47));
    expect(row(squash(p, 2), 47)).toEqual(row(p, 47));
    expect(row(squash(p, 2), 1).every((v) => v === 0)).toBe(true);
  });
  it("걷는 자세가 있으면 그 그림을, 없으면 기울인 그림을 쓴다", () => {
    const base = cutout(figure(), 90);
    const walks = [
      animate(base, [cutout(figure(20), 90), cutout(figure(25), 90)], 64, 16).walk!,
      animate(base, [], 64, 16).walk!,
    ];
    for (const walk of walks) {
      expect(walk).toHaveLength(4);
      expect(walk[0].pixels.data).not.toEqual(walk[2].pixels.data);
      expect(walk[1].pixels).toBe(walk[3].pixels);
    }
  });
});

describe("부드러운 그림", () => {
  it("투명한 가장자리에 섞을 때 색이 검게 물들지 않는다", () => {
    const p = blank(2, 1);
    p.data.set([255, 0, 0, 255], 0);
    p.data.set([0, 0, 255, 0], 4);
    const [out] = [resampleSmooth(p, 1, 1)];
    expect(getPixel(out, 0, 0)).toEqual([255, 0, 0, 128]);
  });
  it("색을 줄이지 않고 줄이며 높이와 발을 맞춘다", () => {
    const p = blank(40, 60);
    for (let y = 0; y < 60; y++) {
      for (let x = 10; x < 30; x++) p.data.set([12, 34, 56, 255], (y * 40 + x) * 4);
    }
    const [out] = toSmoothSprites([p], 30);
    expect(out.height).toBe(30);
    const solid = Array.from({ length: out.width }, (_, x) => getPixel(out, x, 29)).find((c) => c[3] === 255);
    expect(solid).toEqual([12, 34, 56, 255]);
  });
  it("경계를 부드럽게 섞고 발은 제자리에 둔다", () => {
    const p = blank(8, 8);
    for (let y = 0; y < 8; y++) {
      for (let x = 0; x < 4; x++) p.data.set([255, 0, 0, 255], (y * 8 + x) * 4);
      for (let x = 4; x < 8; x++) p.data.set([0, 0, 255, 255], (y * 8 + x) * 4);
    }
    const row = (q: Pixels, y: number) => q.data.slice(y * q.width * 4, (y + 1) * q.width * 4);
    const squashed = squashSmooth(p, 2);
    expect(row(squashed, 7)).toEqual(row(p, 7));
    expect(row(squashed, 0).every((v) => v === 0)).toBe(true);
    // 가장자리를 넘어선 곳도 두 색이 섞여 나온다.
    const leaned = leanSmooth(p, 2);
    expect(getPixel(leaned, 0, 0)).toEqual([0, 0, 0, 0]);
    const blend = getPixel(leaned, 5, 1);
    expect(blend[0]).toBeGreaterThan(0);
    expect(blend[2]).toBeGreaterThan(0);
    expect(blend[3]).toBe(255);
    expect(row(leaned, 7)).toEqual(row(p, 7));
  });
  it("일러스트 동작을 만들고 고른 것만 남긴다", () => {
    const base = cutout(figure(), 90);
    const all = illustrate(base, [], 64);
    for (const id of ["idle", "walk", "laugh"] as const) expect(all[id]!.length).toBeGreaterThan(0);
    expect(all.walk![0].pixels.data).not.toEqual(animate(base, [], 64, 16).walk![0].pixels.data);
    const picked = selectMotions(all, ["notice", "walk", "춤추기"]);
    expect(Object.keys(picked)).toEqual(["walk", "notice", "춤추기"]);
    expect(picked["춤추기"]).toBe(all.laugh);
    expect(selectMotions(all, ["춤추기"], "react")["춤추기"]).toBe(all.react);
  });
});
