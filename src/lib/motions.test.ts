import { describe, expect, it } from "vitest";
import { lookMotions, PARTS, PRESETS, randomLook, type Look, type PartKind } from "../features/create/parts";
import { guessGrid } from "../features/editor/dialogs";
import { standIn } from "./animation";
import { makeMotions, type Shot } from "./motions";
import { blank, drawShape, flipX, visibleRect } from "./pixels";
import {
  ACTIONS, actionHint, actionLabel, addActionProblem, INTERACTIONS, isBuiltinAction, MAX_ACTIONS, MAX_CUSTOM_ACTION, newCharacter,
} from "./types";

const stand = drawShape(blank(20, 40), "rect", 0, 0, 19, 39, 1, [200, 90, 60, 255], true);
/** 기준점에서 본 그림의 범위 */
const reach = (s: Shot) => {
  const r = visibleRect(s.pixels)!;
  return { left: r.x - s.anchorX, right: r.x + r.width - s.anchorX, top: r.y - s.anchorY, bottom: r.y + r.height - s.anchorY };
};

describe("makeMotions", () => {
  it("모든 동작을 만들고 바닥, 벽, 천장에 닿는다", () => {
    const m = makeMotions({ stand });
    for (const { id } of ACTIONS) expect(m[id].length).toBeGreaterThan(0);
    for (const id of ["idle", "sit", "sleep", "land", "fall"] as const) for (const s of m[id]) expect(reach(s).bottom).toBe(0);
    expect(reach(m.climb[0]).right).toBe(0);
    expect(reach(m.ceiling[0]).top).toBe(0);
  });
  it("왼쪽을 보는 그림은 왼쪽 벽을 오르고, 뒤집으면 오른쪽 그림과 같다", () => {
    const left = makeMotions({ stand: flipX(stand), facing: "left", anchorX: 8 });
    const right = makeMotions({ stand, anchorX: 12 });
    expect(reach(left.climb[0]).left).toBe(0);
    for (const { id } of ACTIONS) {
      left[id].forEach((s, i) => {
        expect(flipX(s.pixels).data).toEqual(right[id][i].pixels.data);
        expect(s.pixels.width - s.anchorX).toBe(right[id][i].anchorX);
      });
    }
  });
  it("바닥에서 떠 있는 높이를 지킨다", () => {
    expect(reach(makeMotions({ stand, lift: 5 }).idle[0]).bottom).toBe(-5);
  });
  it("아주 작은 그림도 만든다", () => {
    const dot = drawShape(blank(1, 1), "rect", 0, 0, 0, 0, 1, [1, 1, 1, 255], true);
    expect(Object.keys(makeMotions({ stand: dot }))).toHaveLength(ACTIONS.length);
  });
  it("상호작용 동작은 반응과 다른 자기 그림을 만든다", () => {
    for (const m of [makeMotions({ stand }), lookMotions(PRESETS[0].look)]) {
      const react = JSON.stringify(m.react.map((s) => [...s.pixels.data]));
      for (const id of INTERACTIONS) {
        expect(m[id].length).toBeGreaterThan(0);
        for (const s of m[id]) expect(visibleRect(s.pixels)).toBeDefined();
        expect(JSON.stringify(m[id].map((s) => [...s.pixels.data]))).not.toBe(react);
      }
    }
  });
});

describe("부품 꾸미기", () => {
  it("모든 부품이 그려지고 발이 바닥에 닿는다", () => {
    const base = PRESETS[1].look;
    for (const kind of Object.keys(PARTS) as PartKind[]) {
      for (const [id] of PARTS[kind]) {
        const m = lookMotions({ ...base, [kind]: id } as Look);
        expect(Object.keys(m)).toHaveLength(ACTIONS.length);
        // 유령은 물결 모양 자락이라 바닥에서 조금 떠 있다.
        if (id !== "ghost") expect(Math.abs(reach(m.idle[0]).bottom)).toBeLessThanOrEqual(1);
      }
    }
    for (let i = 0; i < 20; i++) expect(visibleRect(lookMotions(randomLook()).idle[0].pixels)).toBeDefined();
  });
});

it("시트의 칸 수를 짐작한다", () => {
  expect(guessGrid(256, 64)).toEqual([4, 1]);
  expect(guessGrid(192, 128)).toEqual([3, 2]);
  expect(guessGrid(100, 100)).toEqual([1, 1]);
});

it("그림이 없는 동작이 무엇을 대신 쓰는지 안다", () => {
  const c = newCharacter();
  c.animations = [{ action: "idle", looped: true, frames: [{ image: "a", durationMs: 1, anchorX: 0, anchorY: 0 }] }];
  expect(standIn(c, "drag")).toBe("idle");
  expect(standIn(c, "walk")).toBeUndefined();
  // 사용자 동작은 반응 그림을 거쳐 대기로 간다.
  expect(standIn(c, "춤추기")).toBe("idle");
  c.animations.push({ action: "react", looped: true, frames: [{ image: "b", durationMs: 1, anchorX: 0, anchorY: 0 }] });
  expect(standIn(c, "춤추기")).toBe("react");
});

describe("사용자 동작", () => {
  it("이름 규칙을 지킨다", () => {
    expect(addActionProblem("", [])).toBeDefined();
    expect(addActionProblem("   ", [])).toBeDefined();
    expect(addActionProblem("춤추기", [])).toBeUndefined();
    expect(addActionProblem("가".repeat(MAX_CUSTOM_ACTION), [])).toBeUndefined();
    expect(addActionProblem("가".repeat(MAX_CUSTOM_ACTION + 1), [])).toBeDefined();
    expect(addActionProblem("춤\n추기", [])).toBeDefined();
    expect(addActionProblem("Idle", [])).toBeDefined();
    expect(addActionProblem("춤추기", ["춤추기"])).toBeDefined();
    expect(addActionProblem("Dance", ["dance"])).toBeDefined();
    expect(addActionProblem("새 동작", Array.from({ length: MAX_ACTIONS - 1 }, (_, i) => `a${i}`))).toBeUndefined();
    expect(addActionProblem("새 동작", Array.from({ length: MAX_ACTIONS }, (_, i) => `a${i}`))).toBeDefined();
  });
  it("기본 동작과 사용자 동작의 이름과 설명을 보여 준다", () => {
    expect(isBuiltinAction("idle")).toBe(true);
    expect(isBuiltinAction("춤추기")).toBe(false);
    expect(actionLabel("laugh")).toBe("웃음");
    expect(actionLabel("춤추기")).toBe("춤추기");
    expect(actionHint("춤추기")).toContain("춤추기");
    expect(actionHint("춤추기")).toContain("우클릭");
  });
  it("부드러운 그림으로도 모든 동작을 만든다", () => {
    const smooth = makeMotions({ stand, smooth: true });
    const hard = makeMotions({ stand });
    for (const { id } of ACTIONS) expect(smooth[id].length).toBeGreaterThan(0);
    expect(smooth.walk[0].pixels.data).not.toEqual(hard.walk[0].pixels.data);
    expect(Object.keys(smooth)).toHaveLength(ACTIONS.length);
  });
});
