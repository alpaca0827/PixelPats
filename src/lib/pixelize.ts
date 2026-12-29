// 사진이나 AI 그림을 도트 스프라이트나 부드러운 그림 스프라이트로 바꾸는 순수 함수.
import { blank, crop, type Pixels } from "./pixels";

type Rgb = [number, number, number];

interface Box { left: number; top: number; right: number; bottom: number }

/** AI에 부탁할 배경색 후보. 참조 이미지에 적게 쓰인 색을 골라야 배경만 깨끗이 지워진다. */
export const KEYS: { name: string; rgb: Rgb }[] = [
  { name: "pure magenta (#FF00FF)", rgb: [255, 0, 255] },
  { name: "pure green (#00FF00)", rgb: [0, 255, 0] },
  { name: "pure blue (#0000FF)", rgb: [0, 0, 255] },
];

const distance = (d: Uint8ClampedArray, i: number, c: Rgb) =>
  Math.hypot(d[i] - c[0], d[i + 1] - c[1], d[i + 2] - c[2]);

export function pickKey(images: Pixels[]) {
  const near = KEYS.map(({ rgb }) =>
    images.reduce((sum, { data }) => {
      let hits = 0;
      for (let i = 0; i < data.length; i += 16) if (data[i + 3] > 128 && distance(data, i, rgb) < 170) hits++;
      return sum + hits / (data.length / 16);
    }, 0),
  );
  return KEYS[near.indexOf(Math.min(...near))];
}

/** 테두리에서 가장 흔한 색을 배경으로 본다. */
function backdrop(p: Pixels): Rgb {
  const groups = new Map<number, [number, number, number, number]>();
  const add = (x: number, y: number) => {
    const i = (y * p.width + x) * 4;
    const [r, g, b] = [p.data[i], p.data[i + 1], p.data[i + 2]];
    const id = ((r >> 5) << 6) | ((g >> 5) << 3) | (b >> 5);
    const t = groups.get(id) ?? [0, 0, 0, 0];
    groups.set(id, [t[0] + r, t[1] + g, t[2] + b, t[3] + 1]);
  };
  for (let x = 0; x < p.width; x++) { add(x, 0); add(x, p.height - 1); }
  for (let y = 0; y < p.height; y++) { add(0, y); add(p.width - 1, y); }
  const [r, g, b, n] = [...groups.values()].reduce((a, c) => (c[3] > a[3] ? c : a));
  return [r / n, g / n, b / n];
}

/** 이어진 덩어리 중 아주 작은 것을 지워 배경에 남은 티끌을 없앤다. */
function dropSpecks(p: Pixels) {
  const label = new Int32Array(p.width * p.height);
  const sizes = [0];
  const stack: number[] = [];
  for (let start = 0; start < label.length; start++) {
    if (label[start] || !p.data[start * 4 + 3]) continue;
    const id = sizes.push(0) - 1;
    label[start] = id;
    stack.push(start);
    while (stack.length) {
      const i = stack.pop()!;
      sizes[id]++;
      const x = i % p.width;
      const visit = (j: number) => {
        if (!label[j] && p.data[j * 4 + 3]) { label[j] = id; stack.push(j); }
      };
      if (x > 0) visit(i - 1);
      if (x < p.width - 1) visit(i + 1);
      if (i >= p.width) visit(i - p.width);
      if (i < label.length - p.width) visit(i + p.width);
    }
  }
  const min = sizes.reduce((a, b) => Math.max(a, b), 0) * 0.02;
  for (let i = 0; i < label.length; i++) if (sizes[label[i]] < min) p.data[i * 4 + 3] = 0;
}

/** 배경을 투명하게 만든다. 이미 투명한 배경이 있으면 그대로 쓴다. */
export function cutout(p: Pixels, tolerance: number): Pixels {
  const out: Pixels = { ...p, data: new Uint8ClampedArray(p.data) };
  const { data } = out;
  let clear = 0;
  for (let i = 3; i < data.length; i += 4) if (data[i] < 128) clear++;
  if (clear < p.width * p.height * 0.02) {
    const bg = backdrop(p);
    const seen = new Uint8Array(p.width * p.height);
    const stack: number[] = [];
    const visit = (i: number) => {
      if (!seen[i] && distance(p.data, i * 4, bg) <= tolerance) { seen[i] = 1; stack.push(i); }
    };
    for (let x = 0; x < p.width; x++) { visit(x); visit((p.height - 1) * p.width + x); }
    for (let y = 0; y < p.height; y++) { visit(y * p.width); visit(y * p.width + p.width - 1); }
    while (stack.length) {
      const i = stack.pop()!;
      const x = i % p.width;
      if (x > 0) visit(i - 1);
      if (x < p.width - 1) visit(i + 1);
      if (i >= p.width) visit(i - p.width);
      if (i < seen.length - p.width) visit(i + p.width);
    }
    // 배경이 뚜렷한 단색일 때만 팔과 몸 사이처럼 갇힌 배경도 지운다.
    const vivid = Math.max(...bg) - Math.min(...bg) > 150;
    for (let i = 0; i < seen.length; i++) {
      if (seen[i] || (vivid && distance(p.data, i * 4, bg) <= tolerance)) data[i * 4 + 3] = 0;
    }
  }
  dropSpecks(out);
  return out;
}

function bounds(p: Pixels, minAlpha = 128): Box | undefined {
  const b = { left: p.width, top: p.height, right: 0, bottom: 0 };
  for (let y = 0; y < p.height; y++) {
    for (let x = 0; x < p.width; x++) {
      if (p.data[(y * p.width + x) * 4 + 3] < minAlpha) continue;
      b.left = Math.min(b.left, x);
      b.right = Math.max(b.right, x + 1);
      b.top = Math.min(b.top, y);
      b.bottom = Math.max(b.bottom, y + 1);
    }
  }
  return b.right > b.left ? b : undefined;
}

/** 상자 안을 정해진 높이로 줄인다. 절반 넘게 찬 칸만 남겨 가장자리를 또렷하게 한다. */
function shrink(p: Pixels, box: Box, height: number): Pixels {
  const step = (box.bottom - box.top) / height;
  const out = blank(Math.max(1, Math.ceil((box.right - box.left) / step)), height);
  for (let y = 0; y < height; y++) {
    const y0 = Math.floor(box.top + y * step);
    const y1 = Math.min(Math.max(Math.floor(box.top + (y + 1) * step), y0 + 1), p.height);
    for (let x = 0; x < out.width; x++) {
      const x0 = Math.floor(box.left + x * step);
      const x1 = Math.max(Math.floor(box.left + (x + 1) * step), x0 + 1);
      let r = 0, g = 0, b = 0, n = 0;
      for (let sy = y0; sy < y1; sy++) {
        for (let sx = x0; sx < Math.min(x1, p.width); sx++) {
          const i = (sy * p.width + sx) * 4;
          if (p.data[i + 3] < 128) continue;
          r += p.data[i]; g += p.data[i + 1]; b += p.data[i + 2]; n++;
        }
      }
      if (n * 2 >= (y1 - y0) * (x1 - x0)) out.data.set([r / n, g / n, b / n, 255], (y * out.width + x) * 4);
    }
  }
  return out;
}

/** 색 공간을 가장 넓은 쪽으로 계속 나누어 대표 색을 뽑는다. (median cut) */
function palette(images: Pixels[], count: number): Rgb[] {
  const all: Rgb[] = [];
  for (const { data } of images) {
    for (let i = 0; i < data.length; i += 4) if (data[i + 3]) all.push([data[i], data[i + 1], data[i + 2]]);
  }
  if (!all.length) return [];
  const spread = (list: Rgb[]) => {
    let best = { channel: 0, size: 0 };
    for (let c = 0; c < 3; c++) {
      let lo = 255, hi = 0;
      for (const v of list) { lo = Math.min(lo, v[c]); hi = Math.max(hi, v[c]); }
      if (hi - lo > best.size) best = { channel: c, size: hi - lo };
    }
    return best;
  };
  const boxes = [{ list: all, ...spread(all) }];
  while (boxes.length < count) {
    const widest = boxes.reduce((a, b) => (b.size * Math.sqrt(b.list.length) > a.size * Math.sqrt(a.list.length) ? b : a));
    if (!widest.size) break;
    const { list, channel } = widest;
    list.sort((a, b) => a[channel] - b[channel]);
    // 같은 색은 갈라놓지 않는다.
    let cut = list.length >> 1;
    while (cut < list.length && list[cut][channel] === list[cut - 1]?.[channel]) cut++;
    if (cut === list.length) {
      cut = list.length >> 1;
      while (cut > 1 && list[cut][channel] === list[cut - 1][channel]) cut--;
    }
    boxes.splice(boxes.indexOf(widest), 1, ...[list.slice(0, cut), list.slice(cut)].map((l) => ({ list: l, ...spread(l) })));
  }
  return boxes.map(({ list }) => [0, 1, 2].map((c) => Math.round(list.reduce((s, v) => s + v[c], 0) / list.length)) as Rgb);
}

/** 위쪽 절반(머리)의 가로 무게중심. 다리를 벌린 프레임도 머리를 기준으로 맞출 수 있다. */
function headCenter(p: Pixels): number {
  let sum = 0, n = 0;
  for (let y = 0; y < p.height / 2; y++) {
    for (let x = 0; x < p.width; x++) if (p.data[(y * p.width + x) * 4 + 3]) { sum += x + 0.5; n++; }
  }
  return n ? sum / n : p.width / 2;
}

/**
 * 배경을 지운 그림들을 크기, 색, 위치가 같은 스프라이트로 만든다.
 * 색은 모든 프레임에서 함께 뽑아 프레임이 바뀔 때 색이 깜박이지 않게 한다.
 */
export function toSprites(images: Pixels[], height: number, colors: number): Pixels[] {
  const small = images.map((p) => {
    const box = bounds(p);
    if (!box) throw new Error("배경을 지웠더니 남은 그림이 없습니다. 배경 지우기 강도를 낮춰 보세요.");
    return shrink(p, box, height);
  });
  const chosen = palette(small, colors);
  const centers = small.map(headCenter);
  const half = Math.ceil(Math.max(...small.map((p, i) => Math.max(centers[i], p.width - centers[i])))) + 1;
  // 같은 색을 거듭 찾지 않도록 기억해 둔다.
  const known = new Map<number, Rgb>();
  const nearest = (r: number, g: number, b: number): Rgb => {
    const id = (r << 16) | (g << 8) | b;
    let best = known.get(id);
    if (best) return best;
    let least = Infinity;
    for (const c of chosen) {
      const d = (r - c[0]) ** 2 + (g - c[1]) ** 2 + (b - c[2]) ** 2;
      if (d < least) { least = d; best = c; }
    }
    known.set(id, best!);
    return best!;
  };
  return small.map((p, k) => {
    const out = blank(half * 2, height);
    const dx = Math.round(half - centers[k]);
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < p.width; x++) {
        const i = (y * p.width + x) * 4;
        if (!p.data[i + 3]) continue;
        const c = nearest(p.data[i], p.data[i + 1], p.data[i + 2]);
        out.data.set([c[0], c[1], c[2], 255], (y * out.width + x + dx) * 4);
      }
    }
    return out;
  });
}

/** 발은 그대로 두고 위쪽을 `rows`픽셀 낮춘다. 숨쉬기와 착지에 쓴다. */
export function squash(p: Pixels, rows: number): Pixels {
  const out = blank(p.width, p.height);
  for (let y = rows; y < p.height; y++) {
    const from = Math.round(((y - rows) * (p.height - 1)) / (p.height - 1 - rows));
    out.data.set(p.data.subarray(from * p.width * 4, (from + 1) * p.width * 4), y * p.width * 4);
  }
  return out;
}

/** 발을 고정하고 위로 갈수록 옆으로 기울인다. 다리 그림이 없을 때 뒤뚱거리는 걸음에 쓴다. */
export function lean(p: Pixels, amount: number): Pixels {
  const out = blank(p.width, p.height);
  for (let y = 0; y < p.height; y++) {
    const dx = Math.round(amount * (1 - y / Math.max(1, p.height - 1)));
    for (let x = Math.max(0, dx); x < Math.min(p.width, p.width + dx); x++) {
      const i = (y * p.width + x - dx) * 4;
      out.data.set(p.data.subarray(i, i + 4), (y * p.width + x) * 4);
    }
  }
  return out;
}

/** 픽셀 사이를 미리 곱한 알파로 섞어 가장자리에 검은 테가 생기지 않게 한다. 좌표는 픽셀 중심이 정수다. */
function sampleSmooth(p: Pixels, x: number, y: number): [number, number, number, number] {
  const x0 = Math.floor(x), y0 = Math.floor(y);
  const fx = x - x0, fy = y - y0;
  let r = 0, g = 0, b = 0, a = 0;
  const add = (ix: number, iy: number, weight: number) => {
    if (weight <= 0 || ix < 0 || iy < 0 || ix >= p.width || iy >= p.height) return;
    const i = (iy * p.width + ix) * 4;
    const w = (p.data[i + 3] / 255) * weight;
    r += p.data[i] * w;
    g += p.data[i + 1] * w;
    b += p.data[i + 2] * w;
    a += w;
  };
  add(x0, y0, (1 - fx) * (1 - fy));
  add(x0 + 1, y0, fx * (1 - fy));
  add(x0, y0 + 1, (1 - fx) * fy);
  add(x0 + 1, y0 + 1, fx * fy);
  return a > 0 ? [r / a, g / a, b / a, a * 255] : [0, 0, 0, 0];
}

function putSmooth(out: Pixels, x: number, y: number, c: [number, number, number, number]) {
  const i = (y * out.width + x) * 4;
  out.data[i] = Math.round(c[0]);
  out.data[i + 1] = Math.round(c[1]);
  out.data[i + 2] = Math.round(c[2]);
  out.data[i + 3] = Math.round(c[3]);
}

/** 픽셀을 섞어 부드럽게 크기를 바꾼다. 색은 줄이지 않는다. */
export function resampleSmooth(p: Pixels, width: number, height: number): Pixels {
  const out = blank(width, height);
  const sx = p.width / width, sy = p.height / height;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      putSmooth(out, x, y, sampleSmooth(p, (x + 0.5) * sx - 0.5, (y + 0.5) * sy - 0.5));
    }
  }
  return out;
}

/** 발은 그대로 두고 위쪽을 `rows`픽셀 낮춘다. 그림이 부드러워지는 캐릭터에 쓴다. */
export function squashSmooth(p: Pixels, rows: number): Pixels {
  const out = blank(p.width, p.height);
  const shift = Math.max(0, Math.min(p.height, Math.round(rows)));
  if (!shift) return copyPixels(p);
  if (shift >= p.height) return out;
  const span = p.height - 1 - shift;
  for (let y = shift; y < p.height; y++) {
    const sy = span > 0 ? ((y - shift) * (p.height - 1)) / span : p.height - 1;
    for (let x = 0; x < p.width; x++) putSmooth(out, x, y, sampleSmooth(p, x, sy));
  }
  return out;
}

/** 발을 고정하고 위로 갈수록 옆으로 기울인다. 그림이 부드러워지는 캐릭터에 쓴다. */
export function leanSmooth(p: Pixels, amount: number): Pixels {
  const out = blank(p.width, p.height);
  for (let y = 0; y < p.height; y++) {
    const dx = amount * (1 - y / Math.max(1, p.height - 1));
    for (let x = 0; x < p.width; x++) putSmooth(out, x, y, sampleSmooth(p, x - dx, y));
  }
  return out;
}

function copyPixels(p: Pixels): Pixels {
  return { ...p, data: new Uint8ClampedArray(p.data) };
}

/**
 * 배경을 지운 그림들을 부드럽게 줄이고 머리 위치를 맞춘다.
 * 색을 양자화하지 않아 일러스트의 명암과 안티앨리어싱을 그대로 지킨다.
 */
export function toSmoothSprites(images: Pixels[], height: number): Pixels[] {
  const scaled = images.map((p) => {
    const box = bounds(p, 1);
    if (!box) throw new Error("배경을 지웠더니 남은 그림이 없습니다. 배경 지우기 강도를 낮춰 보세요.");
    const cut = crop(p, { x: box.left, y: box.top, width: box.right - box.left, height: box.bottom - box.top });
    const width = Math.max(1, Math.round(cut.width * (height / cut.height)));
    return resampleSmooth(cut, width, height);
  });
  const centers = scaled.map(headCenter);
  const half = Math.ceil(Math.max(...scaled.map((p, i) => Math.max(centers[i], p.width - centers[i])))) + 1;
  return scaled.map((p, k) => {
    const out = blank(half * 2, height);
    const dx = Math.round(half - centers[k]);
    for (let y = 0; y < height; y++) {
      const from = y * p.width * 4;
      out.data.set(p.data.subarray(from, from + p.width * 4), (y * out.width + dx) * 4);
    }
    return out;
  });
}

export function widen(p: Pixels, pad: number): Pixels {
  const out = blank(p.width + pad * 2, p.height);
  for (let y = 0; y < p.height; y++) {
    out.data.set(p.data.subarray(y * p.width * 4, (y + 1) * p.width * 4), (y * out.width + pad) * 4);
  }
  return out;
}
