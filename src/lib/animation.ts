import type { Action, Animation, Character, Frame } from "./types";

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

/** 그림이 없을 때 대신 쓸 동작. Rust의 Action::fallback과 같은 규칙 */
const FALLBACK: Partial<Record<Action, Action>> = {
  walk: "idle", run: "walk", climb: "walk", ceiling: "climb", sit: "idle", sleep: "sit", fall: "idle", drag: "fall", land: "idle", react: "idle",
  shy: "react", laugh: "react", scorn: "react", curious: "react", notice: "react",
};
/** 그림이 있을 때만 스스로 하는 동작 */
const OPTIONAL: Action[] = ["walk", "run", "sit", "sleep", "climb", "ceiling"];

const find = (c: Character, action: Action) => c.animations.find((a) => a.action === action && a.frames.length > 0);

/** 그림이 없는 동작이 바탕화면에서 어떻게 되는지. 대신 쓸 동작이 있으면 그 동작을 돌려준다. */
export function standIn(c: Character, action: Action): Action | undefined {
  if (OPTIONAL.includes(action)) return undefined;
  let next = FALLBACK[action];
  while (next && !find(c, next)) next = FALLBACK[next];
  return next;
}
