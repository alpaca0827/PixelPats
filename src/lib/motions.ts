// 서 있는 그림 한 장으로 모든 동작을 만드는 순수 함수.
import { lean, leanSmooth, squash, squashSmooth, widen } from "./pixelize";
import { flipX, flipY, rotateLeft, type Pixels } from "./pixels";
import type { Action, BuiltinAction } from "./types";

/** 저장하기 전의 프레임 */
export interface Shot { pixels: Pixels; ms: number; anchorX: number; anchorY: number }
export type Motions = Partial<Record<Action, Shot[]>>;

export interface Source {
  /** 발이 아래 끝에 닿게 자른 그림 */
  stand: Pixels;
  /** 다리를 벌린 걷기 자세 두 장. 없으면 몸을 기울여 걷는다. */
  stride?: Pixels[];
  /** 바닥에 닿는 점의 가로 위치. 없으면 한가운데. */
  anchorX?: number;
  /** 바닥에서 떠 있는 높이 */
  lift?: number;
  facing?: "left" | "right";
  /** 일러스트처럼 부드러운 그림이면 픽셀을 섞어 변형한다. */
  smooth?: boolean;
}

/** 오른쪽을 보는 그림의 프레임으로 벽과 천장을 걷는 프레임을 만든다. 발이 벽과 천장에 닿는다. */
export const onWall = (s: Shot): Shot => ({
  pixels: rotateLeft(s.pixels), ms: s.ms,
  anchorX: s.anchorY, anchorY: s.pixels.width - s.anchorX + Math.round(s.pixels.width / 4),
});
export const onCeiling = (s: Shot): Shot => ({ ...s, pixels: flipY(s.pixels), anchorY: s.pixels.height - s.anchorY });
/** 등을 대고 눕힌다. */
export const lying = (p: Pixels, ms: number): Shot => ({ pixels: rotateLeft(p), ms, anchorX: p.height / 2, anchorY: p.width });

const mirror = (s: Shot): Shot => ({ ...s, pixels: flipX(s.pixels), anchorX: s.pixels.width - s.anchorX });

export function makeMotions({
  stand: raw, stride: rawStride = [], anchorX = raw.width / 2, lift = 0, facing = "right", smooth = false,
}: Source): Record<BuiltinAction, Shot[]> {
  const left = facing === "left";
  const unit = Math.max(1, Math.round(raw.height / 48));
  const decl = (p: Pixels, n: number) => (smooth ? leanSmooth(p, n) : lean(p, n));
  const press = (p: Pixels, n: number) => (smooth ? squashSmooth(p, n) : squash(p, n));
  // 기울여도 잘리지 않게 양옆에 여백을 둔다.
  const pad = unit * 4;
  const flat = left ? flipX(raw) : raw;
  const stand = widen(flat, pad);
  const stride = rawStride.map((p) => widen(left ? flipX(p) : p, pad));
  const ax = (left ? raw.width - anchorX : anchorX) + pad;
  const shot = (pixels: Pixels, ms: number, up = 0): Shot => ({ pixels, ms, anchorX: ax, anchorY: pixels.height + lift + up });
  const drawn = stride.length === 2;

  const [a, b] = drawn ? stride : [decl(stand, unit * 2), decl(stand, -unit * 2)];
  const steps = (ms: number) => [shot(a, ms), shot(stand, ms, unit), shot(b, ms), shot(stand, ms, unit)];
  const dash = drawn ? steps(80) : [shot(decl(stand, unit * 4), 80), shot(decl(stand, unit * 2), 80, unit * 2)];
  const nap = lying(flat, 1100);
  const low = Math.round(stand.height / 4);
  // 끌려갈 때는 머리를 고정하고 발을 흔든다.
  const swing = (n: number) => flipY(decl(flipY(stand), n));
  // 상호작용: 메뉴에서 시키면 한 번 재생한다.
  const turned = (ms: number): Shot => ({ ...shot(flipX(stand), ms), anchorX: stand.width - ax });

  const all: Record<BuiltinAction, Shot[]> = {
    idle: [shot(stand, 600), shot(press(stand, unit), 500)],
    walk: steps(150),
    run: dash,
    sit: [shot(press(stand, low), 900), shot(press(stand, low + unit), 700)],
    sleep: [nap, { ...nap, ms: 900, pixels: press(nap.pixels, unit) }],
    climb: steps(170).map(onWall),
    ceiling: steps(170).map(onCeiling),
    fall: [shot(decl(stand, unit * 2), 120), shot(decl(stand, -unit * 2), 120)],
    land: [shot(press(stand, unit * 4), 200)],
    drag: [shot(swing(unit * 3), 180), shot(stand, 120), shot(swing(-unit * 3), 180), shot(stand, 120)],
    react: [0, 4, 6, 4, 0].map((up) => shot(up ? stand : press(stand, unit * 2), 90, up * unit)),
    // 부끄러워 함: 몸을 낮추고 좌우로 조금씩 기울인다.
    shy: [
      shot(press(stand, unit * 2), 260),
      shot(decl(stand, unit * 2), 240, 0),
      shot(decl(stand, -unit * 2), 240, 0),
      shot(decl(stand, unit * 2), 240, 0),
      shot(press(stand, unit * 2), 300),
    ],
    // 웃음: 몸을 낮췄다가 통통 튄다.
    laugh: [0, 1, 2, 1, 2, 1, 0].map((up) => shot(up % 2 ? press(stand, unit) : stand, 90, up * unit)),
    // 한심: 고개를 돌려 등을 보였다가 다시 돌아본다.
    scorn: [shot(stand, 180), turned(520), turned(480), shot(stand, 220)],
    // 궁금함: 이쪽저쪽 기울이며 살핀다.
    curious: [
      shot(decl(stand, unit * 2), 260),
      shot(decl(stand, unit * 3), 260, unit),
      shot(decl(stand, -unit * 2), 280),
      shot(decl(stand, -unit * 3), 260, unit),
      shot(stand, 260),
    ],
    // 유저를 발견: 움찔 놀란 뒤 깡충 뛰어오른다.
    notice: [
      shot(press(stand, unit * 3), 110),
      shot(stand, 180, unit * 5),
      shot(stand, 180, unit * 3),
      shot(stand, 200, 0),
      shot(press(stand, unit), 160),
      shot(stand, 300),
    ],
  };
  if (left) for (const key of Object.keys(all) as BuiltinAction[]) all[key] = all[key].map(mirror);
  return all;
}
