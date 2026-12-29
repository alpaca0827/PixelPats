import { useEffect, useRef } from "react";
import { frameAt } from "../lib/animation";
import type { Motions, Shot } from "../lib/motions";
import { actionLabel, type Action } from "../lib/types";

/** 아직 저장하지 않은 프레임을 기준점에 맞춰 재생한다. */
export function ShotPlayer({ shots, pixelated = true }: { shots: Shot[]; pixelated?: boolean }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = ref.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx || !shots.length) return;
    const left = Math.ceil(Math.max(...shots.map((s) => s.anchorX)));
    const top = Math.ceil(Math.max(...shots.map((s) => s.anchorY)));
    canvas.width = left + Math.ceil(Math.max(...shots.map((s) => s.pixels.width - s.anchorX)));
    canvas.height = top + Math.ceil(Math.max(...shots.map((s) => s.pixels.height - s.anchorY)));
    const draw = (i: number) => {
      const { pixels: p, anchorX, anchorY } = shots[i];
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.putImageData(new ImageData(p.data as Uint8ClampedArray<ArrayBuffer>, p.width, p.height), Math.round(left - anchorX), Math.round(top - anchorY));
    };
    const frames = shots.map((s) => ({ image: "", durationMs: s.ms, anchorX: 0, anchorY: 0 }));
    // 한 장짜리와 한 번만 하는 동작도 같은 방식으로 되풀이해 보여 준다.
    const start = performance.now();
    let shown = 0;
    draw(0);
    if (shots.length < 2) return;
    const timer = setInterval(() => {
      const i = frameAt(frames, true, performance.now() - start);
      if (i !== shown) draw((shown = i));
    }, 33);
    return () => clearInterval(timer);
  }, [shots]);
  return <canvas ref={ref} className="player shot" style={{ imageRendering: pixelated ? "pixelated" : "auto" }} />;
}

export function MotionGrid({ motions, pixelated, only }: { motions: Motions; pixelated?: boolean; only?: Action[] }) {
  return (
    <ul className="motion-grid">
      {(Object.entries(motions) as [Action, Shot[] | undefined][])
        .filter(([id, shots]) => shots?.length && (!only || only.includes(id)))
        .map(([id, shots]) => (
          <li key={id}>
            <div className="stage"><ShotPlayer shots={shots!} pixelated={pixelated} /></div>
            <small>{actionLabel(id)}</small>
          </li>
        ))}
    </ul>
  );
}
