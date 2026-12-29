// @ts-check
// Images from files and into files, and with them all that is done to one in memory (pixels.mjs).

import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { decodePNG, encodePNG, isPNG } from './png.mjs';
import { ffmpegBin } from './ffmpeg.mjs';
import { tempBase } from './cli.mjs';

export * from './pixels.mjs';

// Load any image. PNGs are decoded natively; everything else (jpg, webp, gif,
// bmp, a video's first frame ...) is converted to PNG by ffmpeg (sips fallback).
export function loadImage(file) {
  const buf = fs.readFileSync(file);
  if (isPNG(buf)) return decodePNG(buf);
  let png;
  try {
    png = execFileSync(ffmpegBin() || 'ffmpeg', ['-v', 'error', '-nostdin', '-i', file, '-frames:v', '1', '-f', 'image2pipe', '-c:v', 'png',
      '-pix_fmt', 'rgba', '-compression_level', '1', 'pipe:1'], { maxBuffer: 1 << 30, stdio: ['ignore', 'pipe', 'pipe'] });
  } catch (e) {
    const tmp = path.join(tempBase(), `pc-img-${process.pid}-${Date.now()}.png`);
    try {
      execFileSync('sips', ['-s', 'format', 'png', file, '--out', tmp], { stdio: 'ignore' });
      png = fs.readFileSync(tmp);
    } catch {
      throw new Error(`loadImage: cannot decode ${file} (ffmpeg: ${String(e.stderr || e.message).trim().split('\n').pop()})`);
    } finally {
      fs.rmSync(tmp, { force: true });
    }
  }
  return decodePNG(png);
}

export function saveImage(file, img, opts) {
  const dir = path.dirname(file);
  if (dir && dir !== '.') fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(file, encodePNG(img, opts));
  return file;
}
