import { storePixels } from "../../lib/images";
import { makeMotions, type Motions, type Shot } from "../../lib/motions";
import { toSprites } from "../../lib/pixelize";
import type { Pixels } from "../../lib/pixels";
import { ACTIONS, newCharacter, type Animation, type Character } from "../../lib/types";

/** 배경을 지운 그림을 도트로 바꿔 동작을 만든다. `steps`가 없으면 서 있는 그림을 기울여 걷는다. */
export function animate(base: Pixels, steps: Pixels[], height: number, colors: number, facing: "left" | "right" = "right"): Motions {
  const [stand, ...stride] = toSprites([base, ...steps], height, colors);
  return makeMotions({ stand, stride, facing });
}

/** 바탕화면에서 너무 작거나 크지 않게 처음 크기를 정한다. 픽셀이 많으면 줄여서 세밀하게 보인다. */
export const startScale = (height: number) =>
  height > 256 ? Math.round((256 / height) * 100) / 100 : Math.max(1, Math.round(140 / height));

/** 프레임의 그림을 저장소에 넣는다. 여러 번 쓰는 그림은 한 번만 넣는다. */
export async function storeMotions(motions: Motions): Promise<Animation[]> {
  const stored = new Map<Pixels, Promise<string>>();
  const frame = async (s: Shot) => {
    if (!stored.has(s.pixels)) stored.set(s.pixels, storePixels(s.pixels).then((i) => i.hash));
    return { image: await stored.get(s.pixels)!, durationMs: s.ms, anchorX: s.anchorX, anchorY: s.anchorY };
  };
  return Promise.all(
    ACTIONS.filter(({ id }) => motions[id]?.length).map(async ({ id }) => ({
      action: id, looped: id !== "land", frames: await Promise.all(motions[id]!.map(frame)),
    })),
  );
}

export async function buildCharacter(motions: Motions, patch: Partial<Character>): Promise<Character> {
  return { ...newCharacter(), ...patch, name: patch.name?.trim() || "새 캐릭터", animations: await storeMotions(motions) };
}
