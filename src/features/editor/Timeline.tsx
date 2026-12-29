import { Copy, Grid2x2, ImagePlus, Plus, Trash2 } from "lucide-react";
import { useRef, useState, type PointerEvent } from "react";
import { useImageUrl } from "../../lib/images";
import type { Frame } from "../../lib/types";

export function Thumb({ hash, faded, pixelated = true }: { hash: string; faded?: boolean; pixelated?: boolean }) {
  return (
    <img
      src={useImageUrl(hash)} alt="" draggable={false} className={faded ? "faded" : undefined}
      style={{ imageRendering: pixelated ? "pixelated" : "auto" }}
    />
  );
}

interface Props {
  frames: Frame[];
  index: number;
  /** 프레임마다 밀리초를 보여 준다. */
  detailed: boolean;
  /** 픽셀을 선명하게 보여 줄지 */
  pixelated?: boolean;
  onSelect: (i: number) => void;
  onMove: (from: number, to: number) => void;
  onBlank: () => void;
  onImages: () => void;
  onSheet: () => void;
  onDuplicate: () => void;
  onDelete: () => void;
}

/** 프레임 목록. 끌어서 순서를 바꾼다. (Tauri가 파일 놓기를 받으려고 HTML 끌어다 놓기를 막으므로 포인터로 처리한다.) */
export function Timeline({ frames, index, detailed, pixelated, onSelect, onMove, ...on }: Props) {
  const list = useRef<HTMLOListElement>(null);
  /** 놓는 순간에는 화면이 아직 안 바뀌었을 수 있어 놓일 자리를 여기에도 적는다. */
  const press = useRef<{ from: number; x: number; gap?: number }>(undefined);
  /** 끌고 있는 프레임과 놓일 자리(0은 맨 앞) */
  const [drag, setDrag] = useState<{ from: number; gap: number }>();

  const move = (e: PointerEvent) => {
    const p = press.current;
    if (!p || (p.gap === undefined && Math.abs(e.clientX - p.x) < 6)) return;
    if (p.gap === undefined) e.currentTarget.setPointerCapture(e.pointerId);
    const boxes = [...list.current!.children].slice(0, frames.length).map((li) => li.getBoundingClientRect());
    p.gap = boxes.filter((b) => e.clientX > b.left + b.width / 2).length;
    setDrag({ from: p.from, gap: p.gap });
  };
  const end = (e: PointerEvent) => {
    const p = press.current;
    press.current = undefined;
    setDrag(undefined);
    if (p?.gap === undefined || e.type === "pointercancel") return;
    const to = p.gap > p.from ? p.gap - 1 : p.gap;
    if (to !== p.from) onMove(p.from, to);
  };

  return (
    <div className="strip">
      <ol ref={list} onPointerMove={move} onPointerUp={end} onPointerCancel={end}>
        {frames.map((f, i) => (
          <li key={i} className={drag ? `${drag.gap === i ? "gap" : ""}${drag.gap === frames.length && i === frames.length - 1 ? " gap-after" : ""}${drag.from === i ? " held" : ""}` : undefined}>
            <button
              aria-current={i === index} aria-label={`프레임 ${i + 1}`} title="끌어서 순서를 바꿉니다"
              onClick={() => onSelect(i)}
              onPointerDown={(e) => {
                if (e.button !== 0) return;
                press.current = { from: i, x: e.clientX };
                onSelect(i);
              }}
            >
              <Thumb hash={f.image} pixelated={pixelated} />
              <small>{detailed ? `${f.durationMs}ms` : i + 1}</small>
            </button>
          </li>
        ))}
        {frames.length > 0 && (
          <li><button className="add" title="이 프레임을 복제해 이어 그리기 (Ctrl+D)" aria-label="이 프레임을 복제해 이어 그리기" onClick={on.onDuplicate}><Copy size={16} /><small>이어 그리기</small></button></li>
        )}
      </ol>
      <button className="icon" title="빈 프레임 추가" aria-label="빈 프레임 추가" onClick={on.onBlank}><Plus size={18} /></button>
      <button className="icon" title="이미지 추가" aria-label="이미지 추가" onClick={on.onImages}><ImagePlus size={18} /></button>
      <button className="icon" title="시트 잘라 넣기" aria-label="시트 잘라 넣기" onClick={on.onSheet}><Grid2x2 size={18} /></button>
      <button className="icon" title="프레임 삭제 (Delete)" aria-label="프레임 삭제" disabled={!frames.length} onClick={on.onDelete}><Trash2 size={18} /></button>
    </div>
  );
}
