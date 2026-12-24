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

/** 스프라이트 시트를 같은 크기의 칸으로 자른다. 완전히 투명한 칸은 버린다. */
export function sliceSheet(p: Pixels, columns: number, rows: number): Pixels[] {
  const w = Math.floor(p.width / columns);
  const h = Math.floor(p.height / rows);
  if (w < 1 || h < 1) return [];
  const out: Pixels[] = [];
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < columns; c++) {
      const cell = blank(w, h);
      let visible = false;
      for (let y = 0; y < h; y++) {
        const start = ((r * h + y) * p.width + c * w) * 4;
        const row = p.data.subarray(start, start + w * 4);
        cell.data.set(row, y * w * 4);
        for (let i = 3; !visible && i < row.length; i += 4) visible = row[i] > 0;
      }
      if (visible) out.push(cell);
    }
  }
  return out;
}

export function toHex(c: Rgba): string {
  return "#" + c.slice(0, 3).map((v) => v.toString(16).padStart(2, "0")).join("");
}

export function fromHex(hex: string): Rgba {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255, 255];
}
