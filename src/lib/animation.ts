import type { Animation, Character, Frame } from "./types";

export function frameAt(frames: Frame[], looped: boolean, ms: number): number {
  const total = frames.reduce((n, f) => n + f.durationMs, 0);
  let t = looped && total > 0 ? ms % total : ms;
  for (let i = 0; i < frames.length; i++) {
    t -= frames[i].durationMs;
    if (t < 0) return i;
  }
  return Math.max(frames.length - 1, 0);
}

/** 라이브러리 카드에 보여 줄 애니메이션 */
export function preview(c: Character): Animation | undefined {
  const usable = c.animations.filter((a) => a.frames.length > 0);
  return usable.find((a) => a.action === "idle") ?? usable[0];
}
