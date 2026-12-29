import { useEffect, useLayoutEffect, useRef, useState, type PointerEvent, type ReactNode, type RefObject } from "react";
import {
  CLEAR, copy, drawLineInto, drawShape, drawSoftLineInto, floodFill, fromHex, getPixel, place, rectOf, replaceColor,
  startSoftStroke, toHex, type Pixels, type Rect, type Rgba, type Shape, type SoftStroke,
} from "../../lib/pixels";

export type Tool = "pencil" | "brush" | "eraser" | "fill" | "picker" | "move" | "select" | "anchor" | Shape;

/** 바탕에서 떼어 낸 조각. 다시 옮겨도 밑의 그림이 지워지지 않게 바탕을 따로 둔다. */
export interface Piece { base: Pixels; pixels: Pixels; x: number; y: number }

interface Point { x: number; y: number }

interface Props {
  pixels: Pixels;
  onion: { pixels: Pixels; dx: number; dy: number }[];
  anchor: Point;
  /** 기준점이 닿는 면 */
  surface: "floor" | "wall" | "ceiling";
  showAnchor: boolean;
  selection: Rect | undefined;
  tool: Tool;
  color: string;
  size: number;
  filled: boolean;
  /** 채우기가 이어지지 않은 같은 색까지 바꾼다. */
  everywhere: boolean;
  symmetry: boolean;
  /** 부드러운 붓의 불투명도 (0~1) */
  opacity: number;
  /** 픽셀을 뭉개지 않고 부드럽게 보여 줄 그림인지 */
  smooth: boolean;
  zoom: number;
  grid: boolean;
  light: boolean;
  /** 커서 좌표를 적을 곳. 움직일 때마다 화면 전체를 다시 그리지 않으려고 직접 고친다. */
  status: RefObject<HTMLElement | null>;
  onStroke: (p: Pixels) => void;
  onPick: (hex: string) => void;
  onAnchor: (x: number, y: number) => void;
  onSelect: (r: Rect | undefined) => void;
  onLift: () => Piece;
  onDrop: (piece: Piece, x: number, y: number) => void;
}

const imageOf = (p: Pixels) => new ImageData(p.data as Uint8ClampedArray<ArrayBuffer>, p.width, p.height);

function paint(canvas: HTMLCanvasElement | null, p: Pixels) {
  const ctx = canvas?.getContext("2d");
  if (!canvas || !ctx) return;
  if (canvas.width !== p.width) canvas.width = p.width;
  if (canvas.height !== p.height) canvas.height = p.height;
  ctx.putImageData(imageOf(p), 0, 0);
}

function Onion({ pixels, dx, dy, zoom }: { pixels: Pixels; dx: number; dy: number; zoom: number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => paint(ref.current, pixels), [pixels]);
  return <canvas ref={ref} className="onion" style={{ width: pixels.width * zoom, height: pixels.height * zoom, left: dx * zoom, top: dy * zoom }} />;
}

/** 끄는 동안의 상태. 손을 떼면 한 번에 기록되어 실행 취소 한 단계가 된다. */
type Drag =
  | { kind: "stroke"; pixels: Pixels; image: ImageData; at: Point; color: Rgba; soft?: SoftStroke; erase: boolean }
  | { kind: "shape"; shape: Shape; from: Point; result?: Pixels }
  | { kind: "select"; from: Point; area?: Rect }
  | { kind: "move"; from: Point; piece: Piece; x: number; y: number };

export function PixelCanvas(props: Props) {
  const { pixels, tool, color, size, zoom, selection, symmetry } = props;
  const canvas = useRef<HTMLCanvasElement>(null);
  const drag = useRef<Drag>(undefined);
  const [hover, setHover] = useState<Point>();
  const [moving, setMoving] = useState<Rect>();

  useEffect(() => paint(canvas.current, pixels), [pixels]);

  const at = (e: PointerEvent): Point => {
    const r = canvas.current!.getBoundingClientRect();
    return { x: Math.floor((e.clientX - r.left) / zoom), y: Math.floor((e.clientY - r.top) / zoom) };
  };
  const inside = (p: Point) => p.x >= 0 && p.y >= 0 && p.x < pixels.width && p.y < pixels.height;
  const pick = (p: Point) => {
    if (!inside(p)) return;
    const c = getPixel(pixels, p.x, p.y);
    if (c[3] > 0) props.onPick(toHex(c));
  };

  const down = (e: PointerEvent) => {
    if (e.button !== 0 && e.button !== 2) return;
    const p = at(e);
    if (e.altKey) return pick(p);
    const drawing = tool === "pencil" || tool === "brush" || tool === "eraser";
    if (e.button === 2 && !drawing) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    if (drawing) {
      const erase = tool === "eraser" || e.button === 2;
      if (tool === "brush") {
        const soft = startSoftStroke(pixels);
        drag.current = { kind: "stroke", pixels: soft.pixels, image: imageOf(soft.pixels), at: p, color: fromHex(color), soft, erase };
      } else {
        const own = copy(pixels);
        // 같은 메모리를 보므로 획을 그으면 이미지에도 바로 반영된다.
        drag.current = { kind: "stroke", pixels: own, image: imageOf(own), at: p, color: erase ? CLEAR : fromHex(color), erase };
      }
      step(p, false);
    } else if (tool === "line" || tool === "rect" || tool === "ellipse") {
      drag.current = { kind: "shape", shape: tool, from: p };
      step(p, false);
    } else if (tool === "select") {
      const s = selection;
      const within = s && p.x >= s.x && p.y >= s.y && p.x < s.x + s.width && p.y < s.y + s.height;
      if (within) lift(p);
      else drag.current = { kind: "select", from: p };
    } else if (tool === "move") {
      lift(p);
    } else if (tool === "anchor") {
      const r = canvas.current!.getBoundingClientRect();
      props.onAnchor(Math.round((e.clientX - r.left) / zoom), Math.round((e.clientY - r.top) / zoom));
    } else if (tool === "picker") {
      pick(p);
    } else if (tool === "fill" && inside(p)) {
      const found = getPixel(pixels, p.x, p.y);
      const next = props.everywhere && found[3] ? replaceColor(pixels, toHex(found), color) : floodFill(pixels, p.x, p.y, fromHex(color));
      if (next !== pixels) props.onStroke(next);
    }
  };
  const lift = (from: Point) => {
    const piece = props.onLift();
    drag.current = { kind: "move", from, piece, x: piece.x, y: piece.y };
  };

  const step = (p: Point, straight: boolean) => {
    const d = drag.current;
    const ctx = canvas.current?.getContext("2d");
    if (!d || !ctx) return;
    if (d.kind === "stroke") {
      const line = (x0: number, x1: number) => {
        const r = d.soft
          ? drawSoftLineInto(d.soft, x0, d.at.y, x1, p.y, size, d.color, props.opacity, d.erase)
          : drawLineInto(d.pixels, x0, d.at.y, x1, p.y, size, d.color);
        if (r.width > 0 && r.height > 0) ctx.putImageData(d.image, 0, 0, r.x, r.y, r.width, r.height);
      };
      line(d.at.x, p.x);
      if (symmetry) {
        // 둥근 붓은 픽셀 중심을 기준으로 뒤집고, 네모 붓은 짝수 크기도 가운데 선에 꼭 맞게 뒤집는다.
        const k = d.soft ? pixels.width - 1 : pixels.width - size + 2 * Math.floor((size - 1) / 2);
        line(k - d.at.x, k - p.x);
      }
      d.at = p;
    } else if (d.kind === "shape") {
      const to = straight ? constrain(d.shape, d.from, p) : p;
      const c = fromHex(color);
      const w = pixels.width - 1;
      let out = drawShape(pixels, d.shape, d.from.x, d.from.y, to.x, to.y, size, c, props.filled);
      if (symmetry) out = drawShape(out, d.shape, w - d.from.x, d.from.y, w - to.x, to.y, size, c, props.filled);
      d.result = out;
      paint(canvas.current, out);
    } else if (d.kind === "select") {
      if (d.area || p.x !== d.from.x || p.y !== d.from.y) setMoving((d.area = rectOf(d.from.x, d.from.y, p.x, p.y)));
    } else {
      d.x = d.piece.x + p.x - d.from.x;
      d.y = d.piece.y + p.y - d.from.y;
      paint(canvas.current, place(d.piece.base, d.piece.pixels, d.x, d.y));
      setMoving({ x: d.x, y: d.y, width: d.piece.pixels.width, height: d.piece.pixels.height });
    }
  };
  const finish = () => {
    const d = drag.current;
    drag.current = undefined;
    if (!d) return;
    if (d.kind === "stroke") props.onStroke(d.pixels);
    else if (d.kind === "shape") {
      if (d.result) props.onStroke(d.result);
    } else if (d.kind === "select") props.onSelect(d.area);
    else if (d.x !== d.piece.x || d.y !== d.piece.y) props.onDrop(d.piece, d.x, d.y);
    setMoving(undefined);
  };

  const w = pixels.width * zoom;
  const h = pixels.height * zoom;
  const softTool = tool === "brush";
  const brush = tool === "pencil" || tool === "eraser" || tool === "line" || softTool ? size : 1;
  const offset = Math.floor((brush - 1) / 2);
  const box = moving ?? selection;
  const { anchor, surface } = props;
  return (
    <div
      className={`pixel-canvas tool-${tool}${props.smooth ? " smooth" : ""}${zoom < 1 ? " reduced" : ""}${props.light ? " light" : ""}`} style={{ width: w, height: h }}
      onPointerDown={down}
      onPointerMove={(e) => {
        const p = at(e);
        if (p.x !== hover?.x || p.y !== hover?.y) setHover(p);
        if (props.status.current) props.status.current.textContent = `${p.x}, ${p.y}`;
        step(p, e.shiftKey);
      }}
      onPointerUp={finish} onPointerCancel={finish} onContextMenu={(e) => e.preventDefault()}
      onPointerLeave={() => {
        setHover(undefined);
        if (props.status.current) props.status.current.textContent = "";
      }}
    >
      {props.onion.map((o, i) => <Onion key={i} {...o} zoom={zoom} />)}
      <canvas ref={canvas} style={{ width: w, height: h }} />
      {props.grid && zoom >= 6 && <div className="pixel-grid" style={{ backgroundSize: `${zoom}px ${zoom}px` }} />}
      {symmetry && <div className="mirror" style={{ left: w / 2 }} />}
      {hover && !["anchor", "move", "select"].includes(tool) && inside(hover) && (
        <div
          className={`brush${softTool ? " round" : ""}`}
          style={softTool
            ? {
              left: (hover.x + 0.5 - brush / 2) * zoom, top: (hover.y + 0.5 - brush / 2) * zoom,
              width: brush * zoom, height: brush * zoom,
            }
            : { left: (hover.x - offset) * zoom, top: (hover.y - offset) * zoom, width: brush * zoom, height: brush * zoom }}
        />
      )}
      {box && (selection || drag.current?.kind === "select") && (
        <div className="selection" style={{ left: box.x * zoom, top: box.y * zoom, width: box.width * zoom, height: box.height * zoom }} />
      )}
      <div className={`surface ${surface}`} style={surface === "wall" ? { left: anchor.x * zoom } : { top: anchor.y * zoom }}>
        <span>{{ floor: "바닥", wall: "벽", ceiling: "천장" }[surface]}</span>
      </div>
      {props.showAnchor && <div className="anchor" style={{ left: anchor.x * zoom, top: anchor.y * zoom }} title="기준점" />}
    </div>
  );
}

/** Shift를 누르면 정사각형, 원, 45° 단위의 직선이 된다. */
function constrain(shape: Shape, from: Point, to: Point): Point {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const side = Math.max(Math.abs(dx), Math.abs(dy));
  if (shape === "line") {
    if (Math.abs(dx) > Math.abs(dy) * 2) return { x: to.x, y: from.y };
    if (Math.abs(dy) > Math.abs(dx) * 2) return { x: from.x, y: to.y };
  }
  return { x: from.x + (dx < 0 ? -side : side), y: from.y + (dy < 0 ? -side : side) };
}

/** 그림판을 담는 스크롤 영역. Ctrl+휠로 커서 자리를 중심으로 확대하고, Space나 가운데 버튼으로 끌어 옮긴다. */
export function Viewport({ zoom, onZoom, children }: { zoom: number; onZoom: (step: 1 | -1) => void; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const focus = useRef<{ fx: number; fy: number; x: number; y: number }>(undefined);
  const space = useRef(false);
  const pan = useRef<Point>(undefined);
  const zoomBy = useRef(onZoom);
  zoomBy.current = onZoom;

  useEffect(() => {
    const el = ref.current!;
    // React의 휠 이벤트는 기본 동작을 막을 수 없어 직접 등록한다.
    const wheel = (e: WheelEvent) => {
      if (!e.ctrlKey) return;
      e.preventDefault();
      const r = el.querySelector(".pixel-canvas")?.getBoundingClientRect();
      if (r) focus.current = { fx: (e.clientX - r.left) / r.width, fy: (e.clientY - r.top) / r.height, x: e.clientX, y: e.clientY };
      zoomBy.current(e.deltaY < 0 ? 1 : -1);
    };
    const key = (e: KeyboardEvent) => {
      if (e.code !== "Space") return;
      const typing = e.target instanceof HTMLElement && e.target.closest("input, textarea, select, dialog");
      if (typing) return;
      // 마지막에 누른 도구 버튼이 Space로 다시 눌리지 않게 한다.
      e.preventDefault();
      space.current = e.type === "keydown";
      el.classList.toggle("panning", space.current);
    };
    const blur = () => {
      space.current = false;
      el.classList.remove("panning");
    };
    el.addEventListener("wheel", wheel, { passive: false });
    window.addEventListener("keydown", key);
    window.addEventListener("keyup", key);
    window.addEventListener("blur", blur);
    return () => {
      el.removeEventListener("wheel", wheel);
      window.removeEventListener("keydown", key);
      window.removeEventListener("keyup", key);
      window.removeEventListener("blur", blur);
    };
  }, []);

  useLayoutEffect(() => {
    const f = focus.current;
    const r = ref.current?.querySelector(".pixel-canvas")?.getBoundingClientRect();
    focus.current = undefined;
    if (f && r) ref.current!.scrollBy(r.left + f.fx * r.width - f.x, r.top + f.fy * r.height - f.y);
  }, [zoom]);

  return (
    <div
      ref={ref} className="viewport"
      onPointerDownCapture={(e) => {
        if (e.button !== 1 && !(space.current && e.button === 0)) return;
        e.preventDefault();
        e.stopPropagation();
        e.currentTarget.setPointerCapture(e.pointerId);
        pan.current = { x: e.clientX, y: e.clientY };
      }}
      onPointerMove={(e) => {
        if (!pan.current) return;
        ref.current!.scrollBy(pan.current.x - e.clientX, pan.current.y - e.clientY);
        pan.current = { x: e.clientX, y: e.clientY };
      }}
      onPointerUp={() => (pan.current = undefined)} onPointerCancel={() => (pan.current = undefined)}
    >
      {children}
    </div>
  );
}
