import { useEffect, useState } from "react";
import { frameAt } from "../lib/animation";
import { imageUrl } from "../lib/images";
import type { Frame } from "../lib/types";

interface Props {
  frames: Frame[];
  looped: boolean;
  pixelated: boolean;
  playing?: boolean;
}

/** 프레임을 기준점에 맞춰 겹쳐 재생한다. 바탕화면에서 보이는 흔들림을 그대로 확인할 수 있다. */
export function Player({ frames, looped, pixelated, playing = true }: Props) {
  const [images, setImages] = useState<{ url: string; w: number; h: number }[]>([]);
  const [index, setIndex] = useState(0);
  const key = frames.map((f) => f.image).join();

  useEffect(() => {
    let live = true;
    Promise.all(
      frames.map(async (f) => {
        const img = new Image();
        img.src = await imageUrl(f.image);
        await img.decode();
        return { url: img.src, w: img.naturalWidth, h: img.naturalHeight };
      }),
    ).then((list) => live && setImages(list), () => {});
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  useEffect(() => {
    setIndex(0);
    if (!playing || frames.length < 2) return;
    const start = performance.now();
    // 한 번만 재생하는 동작은 잠깐 쉬었다가 다시 보여 준다.
    const total = frames.reduce((n, f) => n + f.durationMs, 0) + (looped ? 0 : 700);
    const timer = setInterval(() => {
      setIndex(frameAt(frames, looped, (performance.now() - start) % total));
    }, 33);
    return () => clearInterval(timer);
  }, [frames, looped, playing]);

  if (images.length !== frames.length || !frames.length) return <div className="player" />;
  const left = Math.max(...frames.map((f) => f.anchorX));
  const top = Math.max(...frames.map((f) => f.anchorY));
  const w = left + Math.max(...frames.map((f, i) => images[i].w - f.anchorX));
  const h = top + Math.max(...frames.map((f, i) => images[i].h - f.anchorY));
  const i = Math.min(index, frames.length - 1);
  return (
    <svg className="player" viewBox={`0 0 ${w} ${h}`} aria-hidden>
      <image
        href={images[i].url}
        x={left - frames[i].anchorX}
        y={top - frames[i].anchorY}
        width={images[i].w}
        height={images[i].h}
        style={{ imageRendering: pixelated ? "pixelated" : "auto" }}
      />
    </svg>
  );
}
