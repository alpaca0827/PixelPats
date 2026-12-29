// 픽셀 편집의 순수 함수. 원본을 바꾸지 않고 새 값을 돌려주어 실행 취소가 단순하다.

export interface Pixels {
  width: number;
  height: number;
  data: Uint8ClampedArray;
}

export type Rgba = [number, number, number, number];

export const CLEAR: Rgba = [0, 0, 0, 0];

export function blank(width: number, height: number): Pixels {
  return { width, height, data: new Uint8ClampedArray(width * height * 4) };
}

export function getPixel(p: Pixels, x: number, y: number): Rgba {
  const i = (y * p.width + x) * 4;
  return [p.data[i], p.data[i + 1], p.data[i + 2], p.data[i + 3]];
}

/**
 * 두 점 사이를 정사각형 붓으로 칠한다. 빠르게 움직여도 선이 끊기지 않는다.
 * 큰 그림에서도 붓이 밀리지 않게 `p`를 직접 고치고, 바뀐 영역을 돌려준다.
 */
export function drawLineInto(
  p: Pixels, x0: number, y0: number, x1: number, y1: number, size: number, color: Rgba,
) {
  const { data } = p;
  const steps = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0), 1);
  const offset = Math.floor((size - 1) / 2);
  for (let s = 0; s <= steps; s++) {
    const cx = Math.round(x0 + ((x1 - x0) * s) / steps) - offset;
    const cy = Math.round(y0 + ((y1 - y0) * s) / steps) - offset;
    for (let y = Math.max(cy, 0); y < Math.min(cy + size, p.height); y++) {
      for (let x = Math.max(cx, 0); x < Math.min(cx + size, p.width); x++) {
        data.set(color, (y * p.width + x) * 4);
      }
    }
  }
  const x = Math.min(x0, x1) - offset;
  const y = Math.min(y0, y1) - offset;
  return { x, y, width: Math.abs(x1 - x0) + size, height: Math.abs(y1 - y0) + size };
}

export const copy = (p: Pixels): Pixels => ({ ...p, data: new Uint8ClampedArray(p.data) });

export function drawLine(
  p: Pixels, x0: number, y0: number, x1: number, y1: number, size: number, color: Rgba,
): Pixels {
  const out = copy(p);
  drawLineInto(out, x0, y0, x1, y1, size, color);
  return out;
}

export function floodFill(p: Pixels, x: number, y: number, color: Rgba): Pixels {
  if (x < 0 || y < 0 || x >= p.width || y >= p.height) return p;
  const target = getPixel(p, x, y);
  if (target.every((v, i) => v === color[i])) return p;
  const data = new Uint8ClampedArray(p.data);
  const matches = (i: number) =>
    data[i * 4] === target[0] && data[i * 4 + 1] === target[1] &&
    data[i * 4 + 2] === target[2] && data[i * 4 + 3] === target[3];
  const stack = [y * p.width + x];
  while (stack.length) {
    const i = stack.pop()!;
    if (!matches(i)) continue;
    data.set(color, i * 4);
    const cx = i % p.width;
    if (cx > 0) stack.push(i - 1);
    if (cx < p.width - 1) stack.push(i + 1);
    if (i >= p.width) stack.push(i - p.width);
    if (i < p.width * (p.height - 1)) stack.push(i + p.width);
  }
  return { ...p, data };
}

function remap(p: Pixels, from: (x: number, y: number) => [number, number]): Pixels {
  const out = blank(p.width, p.height);
  for (let y = 0; y < p.height; y++) {
    for (let x = 0; x < p.width; x++) {
      const [sx, sy] = from(x, y);
      if (sx >= 0 && sy >= 0 && sx < p.width && sy < p.height) {
        out.data.set(getPixel(p, sx, sy), (y * p.width + x) * 4);
      }
    }
  }
  return out;
}

export const flipX = (p: Pixels) => remap(p, (x, y) => [p.width - 1 - x, y]);
export const flipY = (p: Pixels) => remap(p, (x, y) => [x, p.height - 1 - y]);
export const shift = (p: Pixels, dx: number, dy: number) => remap(p, (x, y) => [x - dx, y - dy]);

export function toHex(c: Rgba): string {
  return "#" + c.slice(0, 3).map((v) => v.toString(16).padStart(2, "0")).join("");
}

export function fromHex(hex: string): Rgba {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255, 255];
}

export interface Rect { x: number; y: number; width: number; height: number }

/** 두 모서리를 포함하는 사각형. 끄는 방향과 상관없다. */
export const rectOf = (x0: number, y0: number, x1: number, y1: number): Rect => ({
  x: Math.min(x0, x1), y: Math.min(y0, y1), width: Math.abs(x1 - x0) + 1, height: Math.abs(y1 - y0) + 1,
});

/** 그림 밖으로 나간 부분을 뺀다. 남는 곳이 없으면 undefined. */
export function clip(r: Rect, p: Pixels): Rect | undefined {
  const x = Math.max(r.x, 0);
  const y = Math.max(r.y, 0);
  const width = Math.min(r.x + r.width, p.width) - x;
  const height = Math.min(r.y + r.height, p.height) - y;
  return width > 0 && height > 0 ? { x, y, width, height } : undefined;
}

/** 한 번의 부드러운 붓질. 겹쳐 칠한 곳에 불투명도가 쌓이지 않게 시작 그림과 닿은 비율을 함께 들고 있다. */
export interface SoftStroke {
  base: Pixels;
  pixels: Pixels;
  mask: Float32Array;
}

export function startSoftStroke(base: Pixels): SoftStroke {
  return { base, pixels: copy(base), mask: new Float32Array(base.width * base.height) };
}

/**
 * 두 점 사이를 둥근 붓으로 칠한다. 가장자리는 거리에 따라 부드럽게 섞고,
 * 한 획 안에서 겹친 곳은 가장 진하게 닿은 비율만 쓴다. `p`를 직접 고치고 바뀐 영역을 돌려준다.
 */
export function drawSoftLineInto(
  stroke: SoftStroke, x0: number, y0: number, x1: number, y1: number,
  size: number, color: Rgba, opacity = 1, erase = false,
): Rect {
  const { base, pixels, mask } = stroke;
  const alphaScale = Math.max(0, Math.min(1, opacity));
  if (size <= 0 || alphaScale <= 0) return { x: 0, y: 0, width: 0, height: 0 };
  const { width, height, data } = pixels;
  const src = base.data;
  const radius = size / 2;
  const reach = radius + 0.5;
  const ax = x0 + 0.5, ay = y0 + 0.5;
  const bx = x1 + 0.5, by = y1 + 0.5;
  const dx = bx - ax, dy = by - ay;
  const length2 = dx * dx + dy * dy;
  const left = Math.max(0, Math.floor(Math.min(ax, bx) - reach));
  const right = Math.min(width, Math.ceil(Math.max(ax, bx) + reach));
  const top = Math.max(0, Math.floor(Math.min(ay, by) - reach));
  const bottom = Math.min(height, Math.ceil(Math.max(ay, by) + reach));
  let minX = width, minY = height, maxX = -1, maxY = -1;
  for (let y = top; y < bottom; y++) {
    const py = y + 0.5;
    for (let x = left; x < right; x++) {
      const px = x + 0.5;
      const t = length2 > 0 ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / length2)) : 0;
      const distance = Math.hypot(px - (ax + dx * t), py - (ay + dy * t));
      const coverage = Math.max(0, Math.min(1, radius - distance + 0.5));
      const at = y * width + x;
      if (coverage <= 0 || coverage <= mask[at]) continue;
      mask[at] = coverage;
      const i = at * 4;
      const sa = coverage * alphaScale;
      if (erase) {
        data[i] = src[i];
        data[i + 1] = src[i + 1];
        data[i + 2] = src[i + 2];
        data[i + 3] = Math.round(src[i + 3] * (1 - sa));
      } else {
        const da = src[i + 3] / 255;
        const oa = sa + da * (1 - sa);
        if (oa <= 0) {
          data[i] = 0; data[i + 1] = 0; data[i + 2] = 0; data[i + 3] = 0;
        } else {
          data[i] = Math.round((color[0] * sa + src[i] * da * (1 - sa)) / oa);
          data[i + 1] = Math.round((color[1] * sa + src[i + 1] * da * (1 - sa)) / oa);
          data[i + 2] = Math.round((color[2] * sa + src[i + 2] * da * (1 - sa)) / oa);
          data[i + 3] = Math.round(oa * 255);
        }
      }
      minX = Math.min(minX, x);
      minY = Math.min(minY, y);
      maxX = Math.max(maxX, x);
      maxY = Math.max(maxY, y);
    }
  }
  return maxX < 0
    ? { x: 0, y: 0, width: 0, height: 0 }
    : { x: minX, y: minY, width: maxX - minX + 1, height: maxY - minY + 1 };
}

/** 보이는 픽셀을 모두 담는 가장 작은 사각형 */
export function visibleRect(p: Pixels): Rect | undefined {
  let left = p.width, top = p.height, right = -1, bottom = -1;
  for (let y = 0; y < p.height; y++) {
    for (let x = 0; x < p.width; x++) {
      if (!p.data[(y * p.width + x) * 4 + 3]) continue;
      left = Math.min(left, x);
      right = Math.max(right, x);
      top = Math.min(top, y);
      bottom = y;
    }
  }
  return right < 0 ? undefined : rectOf(left, top, right, bottom);
}

/** 사각형만큼 잘라 낸 새 그림. 그림 밖은 투명하게 채운다. */
export function crop(p: Pixels, r: Rect): Pixels {
  const out = blank(r.width, r.height);
  const c = clip(r, p);
  if (!c) return out;
  for (let y = c.y; y < c.y + c.height; y++) {
    const from = (y * p.width + c.x) * 4;
    out.data.set(p.data.subarray(from, from + c.width * 4), ((y - r.y) * r.width + c.x - r.x) * 4);
  }
  return out;
}

export function erase(p: Pixels, r: Rect): Pixels {
  const out = copy(p);
  const c = clip(r, p);
  if (c) for (let y = c.y; y < c.y + c.height; y++) out.data.fill(0, (y * p.width + c.x) * 4, (y * p.width + c.x + c.width) * 4);
  return out;
}

/** `piece`의 보이는 픽셀만 `base` 위에 얹는다. */
export function place(base: Pixels, piece: Pixels, x: number, y: number): Pixels {
  const out = copy(base);
  const c = clip({ x, y, width: piece.width, height: piece.height }, base);
  if (!c) return out;
  for (let py = c.y; py < c.y + c.height; py++) {
    for (let px = c.x; px < c.x + c.width; px++) {
      const i = ((py - y) * piece.width + px - x) * 4;
      if (piece.data[i + 3]) out.data.set(piece.data.subarray(i, i + 4), (py * base.width + px) * 4);
    }
  }
  return out;
}

export type Shape = "line" | "rect" | "ellipse";

/** 도형을 그린 새 그림. 채우지 않으면 `size` 굵기의 테두리만 그린다. */
export function drawShape(
  p: Pixels, shape: Shape, x0: number, y0: number, x1: number, y1: number, size: number, color: Rgba, filled: boolean,
): Pixels {
  if (shape === "line") return drawLine(p, x0, y0, x1, y1, size, color);
  const out = copy(p);
  const r = rectOf(x0, y0, x1, y1);
  const c = clip(r, p);
  if (!c) return out;
  const inside = (x: number, y: number, inset: number) => {
    const w = r.width - inset * 2;
    const h = r.height - inset * 2;
    if (w <= 0 || h <= 0) return false;
    const dx = x + 0.5 - r.x - r.width / 2;
    const dy = y + 0.5 - r.y - r.height / 2;
    return shape === "rect" ? Math.abs(dx) < w / 2 && Math.abs(dy) < h / 2 : (dx * 2 / w) ** 2 + (dy * 2 / h) ** 2 <= 1;
  };
  for (let y = c.y; y < c.y + c.height; y++) {
    for (let x = c.x; x < c.x + c.width; x++) {
      if (inside(x, y, 0) && (filled || !inside(x, y, size))) out.data.set(color, (y * p.width + x) * 4);
    }
  }
  return out;
}

/** `from`과 똑같은 색을 모두 바꾼다. 투명도는 그대로 둔다. */
export function replaceColor(p: Pixels, from: string, to: string): Pixels {
  const a = fromHex(from);
  const b = fromHex(to);
  const out = copy(p);
  const { data } = out;
  for (let i = 0; i < data.length; i += 4) {
    if (data[i + 3] && data[i] === a[0] && data[i + 1] === a[1] && data[i + 2] === a[2]) {
      data[i] = b[0]; data[i + 1] = b[1]; data[i + 2] = b[2];
    }
  }
  return out;
}

/** 많이 쓴 순서로 색을 뽑는다. */
export function usedColors(p: Pixels, limit: number): string[] {
  const counts = new Map<number, number>();
  for (let i = 0; i < p.data.length; i += 4) {
    if (!p.data[i + 3]) continue;
    const id = (p.data[i] << 16) | (p.data[i + 1] << 8) | p.data[i + 2];
    counts.set(id, (counts.get(id) ?? 0) + 1);
  }
  return [...counts].sort((a, b) => b[1] - a[1]).slice(0, limit).map(([id]) => "#" + id.toString(16).padStart(6, "0"));
}

/** 픽셀을 섞지 않고 크기를 바꾼다. */
export function resample(p: Pixels, width: number, height: number): Pixels {
  const out = blank(width, height);
  for (let y = 0; y < height; y++) {
    const sy = Math.floor((y * p.height) / height);
    for (let x = 0; x < width; x++) {
      const i = (sy * p.width + Math.floor((x * p.width) / width)) * 4;
      out.data.set(p.data.subarray(i, i + 4), (y * width + x) * 4);
    }
  }
  return out;
}

/** 시계 반대 방향으로 90° 돌린다. */
export function rotateLeft(p: Pixels): Pixels {
  const out = blank(p.height, p.width);
  for (let y = 0; y < p.height; y++) {
    for (let x = 0; x < p.width; x++) {
      const i = (y * p.width + x) * 4;
      out.data.set(p.data.subarray(i, i + 4), ((p.width - 1 - x) * p.height + y) * 4);
    }
  }
  return out;
}

/** 보이는 픽셀 둘레에 한 줄 테두리를 두른다. */
export function outline(p: Pixels, color: Rgba): Pixels {
  const out = copy(p);
  const solid = (x: number, y: number) => x >= 0 && y >= 0 && x < p.width && y < p.height && p.data[(y * p.width + x) * 4 + 3] > 0;
  for (let y = 0; y < p.height; y++) {
    for (let x = 0; x < p.width; x++) {
      if (!solid(x, y) && (solid(x - 1, y) || solid(x + 1, y) || solid(x, y - 1) || solid(x, y + 1))) {
        out.data.set(color, (y * p.width + x) * 4);
      }
    }
  }
  return out;
}

/** 시트의 모든 칸을 줄 단위로 자른다. 빈 칸은 undefined로 남겨 위치를 지킨다. */
export function sliceGrid(p: Pixels, columns: number, rows: number): (Pixels | undefined)[][] {
  const width = Math.floor(p.width / columns);
  const height = Math.floor(p.height / rows);
  return Array.from({ length: rows }, (_, r) =>
    Array.from({ length: columns }, (_, c) => {
      if (width < 1 || height < 1) return undefined;
      const cell = crop(p, { x: c * width, y: r * height, width, height });
      return visibleRect(cell) && cell;
    }),
  );
}
