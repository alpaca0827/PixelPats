import { useEffect, useState } from "react";
import { api } from "./api";
import type { Pixels } from "./pixels";

// 이미지는 내용 해시로 구분되어 바뀌지 않으므로 창이 살아 있는 동안 계속 캐시한다.
const urls = new Map<string, Promise<string>>();

export function imageUrl(hash: string): Promise<string> {
  let url = urls.get(hash);
  if (!url) {
    url = api.getImage(hash).then((b) => URL.createObjectURL(new Blob([b], { type: "image/png" })));
    url.catch(() => urls.delete(hash));
    urls.set(hash, url);
  }
  return url;
}

export function useImageUrl(hash: string | undefined): string | undefined {
  const [state, setState] = useState<{ hash: string; url: string }>();
  useEffect(() => {
    if (!hash) return;
    let live = true;
    imageUrl(hash).then((url) => live && setState({ hash, url }), () => {});
    return () => {
      live = false;
    };
  }, [hash]);
  return state && state.hash === hash ? state.url : undefined;
}

function context(width: number, height: number) {
  const canvas = new OffscreenCanvas(width, height);
  return { canvas, ctx: canvas.getContext("2d", { willReadFrequently: true })! };
}

export async function decode(blob: Blob): Promise<Pixels> {
  const bmp = await createImageBitmap(blob, { premultiplyAlpha: "none" });
  const { ctx } = context(bmp.width, bmp.height);
  ctx.drawImage(bmp, 0, 0);
  const { data } = ctx.getImageData(0, 0, bmp.width, bmp.height);
  bmp.close();
  return { width: data.length / 4 / ctx.canvas.height, height: ctx.canvas.height, data };
}

/** 최근에 쓴 픽셀. 프레임을 넘기거나 실행 취소할 때 다시 읽느라 깜박이지 않게 한다. */
const recent = new Map<string, Pixels>();
const RECENT_BYTES = 96 << 20;

function remember(hash: string, p: Pixels) {
  recent.delete(hash);
  recent.set(hash, p);
  let total = 0;
  for (const v of recent.values()) total += v.data.length;
  for (const [key, v] of recent) {
    if (total <= RECENT_BYTES || key === hash) break;
    total -= v.data.length;
    recent.delete(key);
  }
}

export const peekPixels = (hash: string | undefined) => (hash ? recent.get(hash) : undefined);

export async function loadPixels(hash: string): Promise<Pixels> {
  const p = recent.get(hash) ?? (await decode(new Blob([await api.getImage(hash)], { type: "image/png" })));
  remember(hash, p);
  return p;
}

/** 긴 변이 `side`를 넘지 않게 줄인다. 새로 그리므로 사진에 든 위치 정보 같은 메타데이터도 사라진다. */
export async function decodeWithin(blob: Blob, side: number): Promise<Pixels> {
  const bmp = await createImageBitmap(blob);
  const k = Math.min(1, side / Math.max(bmp.width, bmp.height));
  const { canvas, ctx } = context(Math.max(1, Math.round(bmp.width * k)), Math.max(1, Math.round(bmp.height * k)));
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(bmp, 0, 0, canvas.width, canvas.height);
  bmp.close();
  const { data } = ctx.getImageData(0, 0, canvas.width, canvas.height);
  return { width: canvas.width, height: canvas.height, data };
}

export async function toPng(p: Pixels): Promise<Blob> {
  const { canvas, ctx } = context(p.width, p.height);
  ctx.putImageData(new ImageData(new Uint8ClampedArray(p.data), p.width, p.height), 0, 0);
  return canvas.convertToBlob({ type: "image/png" });
}

export async function toBase64(p: Pixels): Promise<string> {
  const bytes = new Uint8Array(await (await toPng(p)).arrayBuffer());
  let text = "";
  for (let i = 0; i < bytes.length; i += 0x8000) text += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(text);
}

export const fromBase64 = (text: string) => new Blob([Uint8Array.from(atob(text), (c) => c.charCodeAt(0))]);

export async function storePixels(p: Pixels) {
  const info = await api.putImage(new Uint8Array(await (await toPng(p)).arrayBuffer()));
  remember(info.hash, p);
  return info;
}

export const isImagePath = (path: string) => /\.(png|jpe?g|webp|gif|bmp)$/i.test(path);

/** 창에 끌어다 놓은 이미지 파일들을 읽는다. */
export const readDropped = (paths: string[]) =>
  Promise.all(paths.map(async (p) => new File([await api.readImageFile(p)], p.split(/[\\/]/).pop()!)));
