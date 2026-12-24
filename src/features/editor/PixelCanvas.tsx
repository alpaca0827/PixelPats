import { useEffect, useRef, useState, type PointerEvent } from "react";
import { CLEAR, copy, drawLineInto, floodFill, getPixel, toHex, fromHex, type Pixels } from "../../lib/pixels";

export type Tool = "pencil" | "eraser" | "fill" | "picker" | "anchor";

interface Props {
  pixels: Pixels;
  onion?: Pixels;
  anchor: { x: number; y: number };
  tool: Tool;
  color: string;
  size: number;
  zoom: number;
  grid: boolean;
  onStroke: (p: Pixels) => void;
  onPick: (hex: string) => void;
  onAnchor: (x: number, y: number) => void;
}

function paint(canvas: HTMLCanvasElement | null, p: Pixels | undefined) {
  const ctx = canvas?.getContext("2d");
  if (!canvas || !ctx) return;
  if (!p) return ctx.clearRect(0, 0, canvas.width, canvas.height);
  canvas.width = p.width;
  canvas.height = p.height;
  ctx.putImageData(new ImageData(new Uint8ClampedArray(p.data), p.width, p.height), 0, 0);
}

export function PixelCanvas(props: Props) {
  const { pixels, onion, anchor, tool, color, size, zoom, grid } = props;
  const canvas = useRef<HTMLCanvasElement>(null);
  const onionCanvas = useRef<HTMLCanvasElement>(null);
  /** 그리는 중인 획. 손을 떼면 한 번에 기록되어 실행 취소 한 단계가 된다. */
  const stroke = useRef<{ pixels: Pixels; image: ImageData; x: number; y: number }>(undefined);
  const [hover, setHover] = useState<{ x: number; y: number }>();

  useEffect(() => paint(canvas.current, pixels), [pixels]);
  useEffect(() => paint(onionCanvas.current, onion), [onion]);

  const at = (e: PointerEvent) => {
    const r = canvas.current!.getBoundingClientRect();
    return { x: Math.floor((e.clientX - r.left) / zoom), y: Math.floor((e.clientY - r.top) / zoom) };
  };
  const inside = (p: { x: number; y: number }) => p.x >= 0 && p.y >= 0 && p.x < pixels.width && p.y < pixels.height;

  const down = (e: PointerEvent) => {
    if (e.button !== 0) return;
    const p = at(e);
    if (tool === "anchor") {
      const r = canvas.current!.getBoundingClientRect();
      props.onAnchor(Math.round((e.clientX - r.left) / zoom), Math.round((e.clientY - r.top) / zoom));
    } else if (tool === "picker") {
      if (!inside(p)) return;
      const c = getPixel(pixels, p.x, p.y);
      if (c[3] > 0) props.onPick(toHex(c));
    } else if (tool === "fill") {
      const next = floodFill(pixels, p.x, p.y, fromHex(color));
      if (next !== pixels) props.onStroke(next);
    } else {
      e.currentTarget.setPointerCapture(e.pointerId);
      const own = copy(pixels);
      // 같은 메모리를 보므로 획을 그으면 이미지에도 바로 반영된다.
      const image = new ImageData(own.data as Uint8ClampedArray<ArrayBuffer>, own.width, own.height);
      stroke.current = { pixels: own, image, ...p };
      draw(p);
    }
  };
  const draw = (p: { x: number; y: number }) => {
    const s = stroke.current;
    if (!s) return;
    const d = drawLineInto(s.pixels, s.x, s.y, p.x, p.y, size, tool === "eraser" ? CLEAR : fromHex(color));
    stroke.current = { ...s, ...p };
    canvas.current?.getContext("2d")?.putImageData(s.image, 0, 0, d.x, d.y, d.width, d.height);
  };
  const finish = () => {
    const s = stroke.current;
    stroke.current = undefined;
    if (s) props.onStroke(s.pixels);
  };

  const w = pixels.width * zoom;
  const h = pixels.height * zoom;
  const brush = tool === "pencil" || tool === "eraser" ? size : 1;
  const offset = Math.floor((brush - 1) / 2);
  return (
    <div
      className={`pixel-canvas tool-${tool}${zoom < 1 ? " reduced" : ""}`} style={{ width: w, height: h }}
      onPointerDown={down}
      onPointerMove={(e) => {
        const p = at(e);
        setHover(p);
        draw(p);
      }}
      onPointerUp={finish} onPointerCancel={finish} onPointerLeave={() => setHover(undefined)}
    >
      <canvas ref={onionCanvas} className="onion" style={onion && { width: onion.width * zoom, height: onion.height * zoom }} />
      <canvas ref={canvas} style={{ width: w, height: h }} />
      {grid && zoom >= 6 && <div className="pixel-grid" style={{ backgroundSize: `${zoom}px ${zoom}px` }} />}
      {hover && tool !== "anchor" && inside(hover) && (
        <div
          className="brush"
          style={{ left: (hover.x - offset) * zoom, top: (hover.y - offset) * zoom, width: brush * zoom, height: brush * zoom }}
        />
      )}
      <div className="anchor" style={{ left: anchor.x * zoom, top: anchor.y * zoom }} title="기준점" />
    </div>
  );
}
