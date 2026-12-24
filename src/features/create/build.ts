import { storePixels } from "../../lib/images";
import { lean, squash, toSprites, widen } from "../../lib/pixelize";
import type { Pixels } from "../../lib/pixels";
import { newCharacter, type Action, type Character, type Frame } from "../../lib/types";

export interface Options {
  name: string;
  height: number;
  colors: number;
}

/** 한 프레임: 그림, 시간, 바닥에서 떠오른 높이 */
export type Draft = [Pixels, number, number];

/** 배경을 지운 그림으로 동작을 만든다. `steps`가 없으면 서 있는 그림을 기울여 걷는다. */
export function animate(base: Pixels, steps: Pixels[], height: number, colors: number): Partial<Record<Action, Draft[]>> {
  const unit = Math.max(1, Math.round(height / 48));
  const pad = steps.length ? 0 : unit * 2;
  const [stand, ...stride] = toSprites([base, ...steps], height, colors).map((p) => widen(p, pad));
  const [a, b] = stride.length === 2 ? stride : [lean(stand, unit * 2), lean(stand, -unit * 2)];
  const walk = (ms: number): Draft[] => [[a, ms, 0], [stand, ms, unit], [b, ms, 0], [stand, ms, unit]];
  return {
    idle: [[stand, 600, 0], [squash(stand, unit), 500, 0]],
    walk: walk(150),
    run: walk(80),
    land: [[squash(stand, unit * 4), 200, 0]],
    react: [0, 4, 6, 4, 0].map((up): Draft => [up ? stand : squash(stand, unit * 2), 90, up * unit]),
  };
}

/** 바탕화면에서 너무 작거나 크지 않게 처음 크기를 정한다. 픽셀이 많으면 줄여서 세밀하게 보인다. */
const startScale = (height: number) => (height > 256 ? 256 / height : Math.max(1, Math.round(140 / height)));

export async function buildCharacter(base: Pixels, steps: Pixels[], o: Options): Promise<Character> {
  const drafts = animate(base, steps, o.height, o.colors);
  const stored = new Map<Pixels, Promise<string>>();
  const frame = async ([p, durationMs, up]: Draft): Promise<Frame> => {
    if (!stored.has(p)) stored.set(p, storePixels(p).then((i) => i.hash));
    return { image: await stored.get(p)!, durationMs, anchorX: p.width / 2, anchorY: p.height + up };
  };
  const animations = await Promise.all(
    (Object.entries(drafts) as [Action, Draft[]][]).map(async ([action, list]) => ({
      action, looped: action !== "land", frames: await Promise.all(list.map(frame)),
    })),
  );
  return { ...newCharacter(), name: o.name.trim() || "새 캐릭터", scale: startScale(o.height), animations };
}
