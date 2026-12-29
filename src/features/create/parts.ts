// 부품을 골라 만드는 캐릭터의 그림. 모든 자세를 직접 그려 눈 깜박임과 걸음이 자연스럽다.
import { lying, onCeiling, onWall, type Shot } from "../../lib/motions";
import { blank, crop, fromHex, outline, place, visibleRect, type Pixels, type Rgba } from "../../lib/pixels";
import type { BuiltinAction } from "../../lib/types";

export const PARTS = {
  body: [["blob", "말랑이"], ["kid", "꼬마"], ["ghost", "유령"], ["bean", "콩"]],
  ears: [["none", "없음"], ["cat", "고양이"], ["bear", "곰"], ["bunny", "토끼"], ["horn", "뿔"], ["sprout", "새싹"], ["antenna", "더듬이"]],
  eyes: [["dot", "콩알"], ["shine", "반짝"], ["sleepy", "졸린"], ["happy", "웃는"], ["one", "외눈"]],
  mouth: [["none", "없음"], ["smile", "미소"], ["cat", "고양이"], ["fang", "송곳니"], ["beak", "부리"]],
  mark: [["none", "없음"], ["belly", "배"], ["spots", "점무늬"], ["stripes", "줄무늬"], ["mask", "얼굴"]],
  tail: [["none", "없음"], ["long", "긴 꼬리"], ["puff", "솜뭉치"], ["dragon", "공룡"]],
  item: [["none", "없음"], ["ribbon", "리본"], ["crown", "왕관"], ["scarf", "목도리"], ["glasses", "안경"], ["cap", "모자"]],
} as const;

export type PartKind = keyof typeof PARTS;
export type Look = { [K in PartKind]: (typeof PARTS)[K][number][0] } & { color: string; accent: string; cheeks: boolean };

export const PART_LABELS: Record<PartKind, string> = {
  body: "몸", ears: "귀와 머리", eyes: "눈", mouth: "입", mark: "무늬", tail: "꼬리", item: "꾸미기",
};
export const COLORS = ["#f4a6b8", "#f28b66", "#f6c65b", "#8fce7e", "#6cc5c1", "#6aa8e8", "#9d8be8", "#f3eee6", "#a9795a", "#5a5668"];

export const PRESETS: { name: string; look: Look }[] = [
  { name: "치즈냥", look: { body: "kid", ears: "cat", eyes: "shine", mouth: "cat", mark: "stripes", tail: "long", item: "none", color: "#f6b35b", accent: "#e8823c", cheeks: true } },
  { name: "말랑이", look: { body: "blob", ears: "sprout", eyes: "dot", mouth: "smile", mark: "none", tail: "none", item: "none", color: "#8fce7e", accent: "#4f9a57", cheeks: true } },
  { name: "토끼", look: { body: "bean", ears: "bunny", eyes: "dot", mouth: "smile", mark: "belly", tail: "puff", item: "ribbon", color: "#f3eee6", accent: "#f4a6b8", cheeks: true } },
  { name: "꼬마 유령", look: { body: "ghost", ears: "none", eyes: "shine", mouth: "fang", mark: "none", tail: "none", item: "cap", color: "#e9ecfa", accent: "#6a78d8", cheeks: true } },
  { name: "아기 공룡", look: { body: "kid", ears: "horn", eyes: "shine", mouth: "smile", mark: "belly", tail: "dragon", item: "none", color: "#6cc5c1", accent: "#f6e2a0", cheeks: false } },
];

export function randomLook(): Look {
  const any = <T,>(list: readonly T[]) => list[Math.floor(Math.random() * list.length)];
  const part = Object.fromEntries((Object.keys(PARTS) as PartKind[]).map((k) => [k, any<readonly [string, string]>(PARTS[k])[0]]));
  const color = any(COLORS);
  return { ...part, color, accent: any(COLORS.filter((c) => c !== color)), cheeks: Math.random() < 0.6 } as Look;
}

type Test = (x: number, y: number) => boolean;

const shade = (c: Rgba, k: number): Rgba => [c[0] * k, c[1] * k, c[2] * k, 255].map(Math.round) as Rgba;

function dot(p: Pixels, x: number, y: number, c: Rgba | undefined) {
  x = Math.round(x);
  y = Math.round(y);
  if (c && x >= 0 && y >= 0 && x < p.width && y < p.height) p.data.set(c, (y * p.width + x) * 4);
}
function rect(p: Pixels, x: number, y: number, w: number, h: number, c: Rgba | undefined) {
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) dot(p, x + i, y + j, c);
}
function ellipse(p: Pixels, cx: number, cy: number, rx: number, ry: number, c: Rgba, test?: Test) {
  for (let y = Math.floor(cy - ry); y <= cy + ry; y++) {
    for (let x = Math.floor(cx - rx); x <= cx + rx; x++) {
      if (((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2 <= 1 && (!test || test(x, y))) dot(p, x, y, c);
    }
  }
}
/** 왼쪽 아래에 그늘, 오른쪽 위에 빛이 있는 덩어리 */
function ball(p: Pixels, cx: number, cy: number, rx: number, ry: number, c: Rgba) {
  ellipse(p, cx, cy, rx, ry, shade(c, 0.86));
  ellipse(p, cx + 1.5, cy - 1.5, rx, ry, c, (x, y) => ((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2 <= 1);
  const light = c.map((v, i) => (i < 3 ? Math.round(v + (255 - v) * 0.45) : 255)) as Rgba;
  ellipse(p, cx + rx * 0.45, cy - ry * 0.68, rx * 0.2, ry * 0.12, light);
}
function triangle(p: Pixels, cx: number, top: number, half: number, height: number, c: Rgba) {
  for (let y = 0; y < height; y++) for (let x = -Math.floor((half * (y + 1)) / height); x <= (half * (y + 1)) / height; x++) dot(p, cx + x, top + y, c);
}
/** 이미 칠한 곳에만 가로줄을 긋는다. */
function band(p: Pixels, y: number, x0: number, x1: number, c: Rgba) {
  y = Math.round(y);
  for (let x = x0; x <= x1; x++) for (const d of [0, 1]) if (p.data[((y + d) * p.width + x) * 4 + 3]) dot(p, x, y + d, c);
}

interface Pose {
  /** 몸을 낮추는 픽셀 */
  low?: number;
  /** 걸음. 0은 두 발을 모은 자세 */
  step?: -1 | 0 | 1;
  shut?: boolean;
  open?: boolean;
  up?: boolean;
  dangle?: boolean;
}

/** 그림판 한 변. 바닥은 아래 끝이다. */
export const SIDE = 64;
const MID = 31;

export function drawLook(look: Look, pose: Pose = {}): Pixels {
  const { low = 0, step = 0 } = pose;
  const main = fromHex(look.color);
  const accent = fromHex(look.accent);
  const ink = shade(main, 0.28);
  const eye: Rgba = [43, 30, 44, 255];
  const kid = look.body === "kid";
  const ghost = look.body === "ghost";
  const size = { blob: [18, 15], kid: [15, 12], ghost: [15, 16], bean: [14, 18] }[look.body];
  const [rx, ry] = [size[0] + low / 4, size[1] - low / 3];
  const ground = SIDE - 2;
  // 얼굴이 있는 덩어리의 중심
  const hy = Math.round((kid ? ground - 17 : ghost ? ground - 9 : ground - 3) - ry + (kid ? Math.min(low * 0.7, 8) : 0));

  const back = blank(SIDE, SIDE);
  const legs = blank(SIDE, SIDE);
  const body = blank(SIDE, SIDE);
  const head = blank(SIDE, SIDE);

  // 꼬리는 몸 뒤에 둔다.
  const tx = MID - (kid ? 8 : rx - 2);
  const ty = kid ? ground - 9 + low / 4 : hy + ry * 0.5;
  const wag = step * 2;
  if (look.tail === "long") for (let i = 0; i < 14; i++) ellipse(back, tx - i * 0.75, ty + 2 - (i * i) / 11 + (wag * i) / 14, 2.2, 2.2, i > 10 ? accent : main);
  if (look.tail === "puff") ellipse(back, tx - 1, ty + 2, 4.5, 4.5, accent);
  if (look.tail === "dragon") {
    for (let i = 0; i < 14; i++) ellipse(back, tx + 1 - i, ty + 2 + i * 0.25 - wag * 0.3, 5.2 - i * 0.33, 5 - i * 0.33, main);
    for (const i of [3, 7, 11]) ellipse(back, tx + 1 - i, ty - 3 + i * 0.6, 1.8, 2, accent);
  }

  // 다리
  if (!ghost) {
    const gap = kid ? 4.5 : 7;
    const tall = Math.max(2, (kid ? 7 : 3.5) - low / 3);
    for (const side of [-1, 1]) {
      const swing = step * side * (kid ? 4 : 3.5) + (pose.dangle ? side * 1.5 : 0);
      const lifted = step !== 0 && step === side ? 2 : 0;
      const x = MID + side * gap + swing;
      for (let i = 0; i <= tall; i++) ellipse(legs, MID + side * gap + (swing * i) / tall, ground - 1.5 - tall + i - lifted, 2.6, 2.4, main);
      ellipse(legs, x + 0.8, ground - 2 - lifted, 3.8, 2.4, look.mark === "none" ? main : shade(main, 0.85));
    }
  }

  // 꼬마의 몸통과 팔
  if (kid) {
    const by = ground - 11 + low / 4;
    ball(body, MID, by, 8.5 + low / 5, 8 - low / 6, main);
    if (look.mark === "belly") ellipse(body, MID + 2, by + 1, 5, 5.5, accent);
    if (look.mark === "stripes") for (const y of [-3, 1, 5]) band(body, by + y, MID - 9, MID - 3, accent);
    for (const side of [-1, 1]) {
      const sway = -step * side * 2;
      if (pose.up) for (let i = 0; i < 6; i++) ellipse(body, MID + side * (8 + i * 0.7), by - 3 - i, 2.1, 2.1, main);
      else for (let i = 0; i < 6; i++) ellipse(body, MID + side * 8.5 + (sway * i) / 5, by - 3 + i, 2.1, 2.1, main);
    }
    if (look.item === "scarf") {
      ellipse(body, MID, by - 6, 9.5, 3, accent);
      ellipse(body, MID - 6, by - 1, 2.4, 5, accent);
    }
  }

  // 귀와 머리 장식
  const top = hy - ry;
  const ears = look.ears;
  if (ears === "cat") for (const s of [-1, 1]) {
    triangle(head, MID + s * rx * 0.62, top - 4, 6, 12, main);
    triangle(head, MID + s * rx * 0.62, top - 0.5, 3, 7, accent);
  }
  if (ears === "bear") for (const s of [-1, 1]) {
    ellipse(head, MID + s * rx * 0.68, top + 2, 5, 5, main);
    ellipse(head, MID + s * rx * 0.68, top + 2, 2.6, 2.6, accent);
  }
  if (ears === "bunny") for (const s of [-1, 1]) {
    const tilt = pose.shut || low > 4 ? 3 : 0;
    for (let i = 0; i < 13; i++) ellipse(head, MID + s * (6 + (i * i * (0.015 + tilt * 0.012))), top + 3 - i, 3.4, 3, main);
    for (let i = 2; i < 11; i++) ellipse(head, MID + s * (6 + (i * i * (0.015 + tilt * 0.012))), top + 3 - i, 1.4, 1.5, accent);
  }
  if (ears === "horn") for (const s of [-1, 1]) triangle(head, MID + s * rx * 0.5, top - 4, 3.4, 9, accent);
  if (ears === "sprout") {
    for (let i = 0; i < 6; i++) ellipse(head, MID, top - i, 1, 1, accent);
    ellipse(head, MID - 4, top - 7, 4.2, 2.6, accent);
    ellipse(head, MID + 4, top - 7, 4.2, 2.6, accent);
  }
  if (ears === "antenna") for (const s of [-1, 1]) {
    for (let i = 0; i < 9; i++) ellipse(head, MID + s * (4 + i * 0.6), top + 1 - i, 0.8, 0.9, ink);
    ellipse(head, MID + s * 9.5, top - 8, 2.6, 2.6, accent);
  }

  ball(head, MID, hy, rx, ry, main);
  if (ghost) {
    // 아래로 이어지는 자락을 물결 모양으로 자른다.
    for (let x = Math.ceil(MID - rx); x <= MID + rx; x++) {
      const end = ground - 5 + Math.round(Math.sin((x - MID) / 2.4 + step * 1.6) * 2.4);
      for (let y = Math.round(hy); y < end; y++) dot(head, x, y, x < MID - rx * 0.6 ? shade(main, 0.86) : main);
    }
  }
  const on = (x: number, y: number) => ((x - MID) / rx) ** 2 + ((y - hy) / ry) ** 2 < 0.93;
  if (look.mark === "belly" && !kid) ellipse(head, MID + 3, hy + ry * 0.75, rx * 0.6, ry * 0.4, accent, on);
  if (look.mark === "mask") ellipse(head, MID + 5, hy + 2, rx * 0.72, ry * 0.66, accent, on);
  if (look.mark === "spots") for (const [x, y, r] of [[-0.55, -0.45, 3], [-0.75, 0.2, 2.2], [0.1, -0.75, 2.4], [-0.3, 0.7, 2.6]]) ellipse(head, MID + x * rx, hy + y * ry, r, r * 0.9, accent, on);
  if (look.mark === "stripes") {
    for (const x of [-4, 0, 4]) for (let y = Math.floor(top); y < top + (x ? 5 : 7); y++) for (const d of [0, 1]) if (on(MID + x + d, y)) dot(head, MID + x + d, y, accent);
    for (const y of [-1, 3]) for (let x = Math.ceil(MID - rx); x < MID - rx + 6; x++) for (const d of [0, 1]) if (on(x, hy + y + d)) dot(head, x, hy + y + d, accent);
  }

  // 얼굴은 보는 쪽(오른쪽)으로 조금 치우친다.
  const fx = MID + 4;
  const fy = hy + 1;
  const gap = look.body === "blob" ? 7 : 6;
  const shut = pose.shut || look.eyes === "happy";
  const spots = look.eyes === "one" ? [0] : [-gap, gap];
  for (const s of spots) {
    const x = fx + s;
    if (shut) for (const [dx, dy] of pose.shut ? [[-2, 0], [-1, 1], [0, 1], [1, 1], [2, 0]] : [[-2, 1], [-1, 0], [0, -1], [1, 0], [2, 1]]) dot(head, x + dx, fy + dy, eye);
    else if (look.eyes === "dot") rect(head, x - 1, fy - 2, 3, 4, eye), dot(head, x, fy - 2, [255, 255, 255, 255]);
    else if (look.eyes === "sleepy") rect(head, x - 2, fy - 1, 5, 1, eye), rect(head, x - 1, fy, 3, 2, eye);
    else {
      const r = look.eyes === "one" ? 5.2 : 2.8;
      if (look.eyes === "one") ellipse(head, x, fy, 6.6, 6.4, [255, 255, 255, 255]);
      ellipse(head, x + (r > 5 ? 1 : 0), fy, r * 0.8, r, eye);
      rect(head, x, fy - Math.round(r * 0.6), 2, 2, [255, 255, 255, 255]);
      dot(head, x - 1, fy + 1, [150, 130, 170, 255]);
    }
  }
  if (look.cheeks) for (const s of [-1, 1]) rect(head, fx + s * (gap + 3) - 1, fy + 3, 3, 2, on(fx + s * (gap + 3) + s, fy + 4) ? [240, 128, 140, 255] : undefined);
  const my = fy + (look.eyes === "one" ? 9 : 5);
  if (pose.open && look.mouth !== "beak") {
    rect(head, fx - 1, my - 1, 4, 3, eye);
    rect(head, fx, my + 1, 2, 1, [232, 110, 120, 255]);
  } else if (look.mouth === "smile") [[-2, -1], [-1, 0], [0, 0], [1, 0], [2, -1]].forEach(([x, y]) => dot(head, fx + x, my + y, eye));
  else if (look.mouth === "cat") [[-3, -1], [-2, 0], [-1, 0], [0, -1], [1, 0], [2, 0], [3, -1]].forEach(([x, y]) => dot(head, fx + x, my + y, eye));
  else if (look.mouth === "fang") {
    rect(head, fx - 2, my - 1, 5, 1, eye);
    rect(head, fx + 1, my, 1, 2, [255, 255, 255, 255]);
  } else if (look.mouth === "beak") {
    ellipse(head, fx + 1, my - 1, 3.6, 1.8, [244, 170, 60, 255]);
    if (pose.open) rect(head, fx - 1, my, 4, 2, eye);
    else rect(head, fx - 1, my - 1, 5, 1, [200, 120, 40, 255]);
  }

  if (look.item === "glasses") for (const s of look.eyes === "one" ? [0] : [-gap, gap]) {
    for (let i = 0; i < 40; i++) dot(head, fx + s + Math.cos((i * Math.PI) / 20) * 5, fy + Math.sin((i * Math.PI) / 20) * 4.6, accent);
    rect(head, fx - 2, fy, 4, 1, look.eyes === "one" ? undefined : accent);
  }

  // 머리 위에 얹는 것은 테두리를 따로 둘러 또렷하게 한다.
  const over = blank(SIDE, SIDE);
  if (look.item === "ribbon") {
    for (const s of [-1, 1]) for (let i = 0; i < 5; i++) rect(over, MID - 8 + s * (i + 1), top + 3 - Math.ceil(i * 0.7), 1, 1 + Math.ceil(i * 0.7) * 2, accent);
    rect(over, MID - 9, top + 2, 3, 3, shade(accent, 0.8));
  }
  if (look.item === "crown") {
    rect(over, MID - 6, top - 2, 13, 4, [246, 200, 80, 255]);
    for (const x of [-6, 0, 6]) triangle(over, MID + x, top - 5, 2.6, 7, [246, 200, 80, 255]);
    dot(over, MID, top, accent);
  }
  if (look.item === "cap") {
    ellipse(over, MID, top + 3, rx * 0.72, 7, accent, (_, y) => y < top + 4);
    rect(over, MID + 2, top + 3, rx * 0.95, 2, shade(accent, 0.8));
  }
  if (look.item === "scarf" && !kid) {
    ellipse(over, MID, hy + ry * 0.72, rx * 0.86, 3, accent);
    ellipse(over, MID - rx * 0.5, hy + ry * 0.72 + 4, 2.4, 4, accent);
  }

  return [back, legs, body, head, over].reduce((all, layer) => place(all, outline(layer, ink), 0, 0), blank(SIDE, SIDE));
}

/** 누웠을 때 등이 바닥에 닿도록 왼쪽 여백을 없앤다. */
function sideways(p: Pixels): Pixels {
  const r = visibleRect(p)!;
  return crop(p, { x: r.x, y: 0, width: p.width - r.x, height: p.height });
}

/** 부품으로 만든 캐릭터의 모든 동작 */
export function lookMotions(look: Look): Record<BuiltinAction, Shot[]> {
  const ghost = look.body === "ghost";
  const shot = (pose: Pose, ms: number, lift = 0): Shot => ({ pixels: drawLook(look, pose), ms, anchorX: MID + 0.5, anchorY: SIDE + lift });
  const steps = (ms: number, bounce: number) => [
    shot({ step: 1 }, ms), shot({ low: 1 }, ms, bounce), shot({ step: -1 }, ms), shot({ low: 1 }, ms, bounce),
  ];
  const nap = { shut: true, low: 6 };
  return {
    idle: [shot({}, 900), shot({ low: 2 }, 500), shot({}, 900), shot({ low: 2 }, 400), shot({ shut: true }, 130)],
    walk: steps(150, ghost ? 2 : 1),
    run: steps(80, 3),
    sit: [shot({ low: 8 }, 1200), shot({ low: 9 }, 700), shot({ low: 8, shut: true }, 150)],
    // 동그란 몸은 엎드려 자고, 팔다리가 있으면 누워 잔다.
    sleep: look.body === "kid"
      ? [lying(sideways(drawLook(look, { shut: true })), 1100), lying(sideways(drawLook(look, { shut: true, low: 2 })), 1000)]
      : [shot({ ...nap }, 1100), shot({ ...nap, low: 9 }, 1000)],
    climb: steps(170, 0).map(onWall),
    ceiling: steps(170, 0).map(onCeiling),
    fall: [shot({ up: true, open: true, dangle: true }, 120), shot({ up: true, open: true, step: 1 }, 120)],
    land: [shot({ low: 10, shut: true }, 200)],
    drag: [shot({ up: true, step: 1 }, 170), shot({ up: true, dangle: true }, 120), shot({ up: true, step: -1 }, 170), shot({ up: true, dangle: true }, 120)],
    react: [shot({ low: 5 }, 90), shot({ up: true, open: true }, 100, 6), shot({ up: true, open: true, shut: true }, 160, 10), shot({ up: true, open: true }, 100, 6), shot({ low: 4 }, 100)],
    // 상호작용: 우클릭 메뉴에서 시키면 한 번 재생한다.
    shy: [shot({ low: 3, shut: true }, 260), shot({ low: 2 }, 240), shot({ low: 3, shut: true }, 260), shot({ low: 2 }, 240)],
    laugh: [shot({ low: 2, open: true }, 160), shot({}, 110, 2), shot({ low: 2, open: true }, 160), shot({}, 110, 2), shot({ low: 1, shut: true }, 160)],
    scorn: [shot({ shut: true }, 380), shot({ up: true, shut: true }, 360), shot({ shut: true }, 360), shot({}, 240)],
    curious: [shot({ low: 2 }, 260), shot({ up: true, open: true }, 240, 1), shot({}, 260), shot({ up: true, open: true }, 240, 1)],
    notice: [shot({ low: 4, shut: true }, 120), shot({ open: true, up: true }, 160, 6), shot({ open: true, up: true }, 160, 3), shot({}, 160), shot({ low: 1 }, 140)],
  };
}
