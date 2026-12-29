// @ts-check
// The part of WebGL2 the engine draws with, on the CPU: code written against a WebGL2RenderingContext (the Batch, the fx and UI
// passes, a live layer's draw()) runs on it as it is, in Node, and leaves its px in plain arrays.
//
//   const gl = createSoftGL({ width, height });       the size of the canvas, which is gl.screen.color[0], drawn to when no framebuffer is bound
//   … createProgram, buffers, vertex arrays, textures, framebuffers, drawArraysInstanced …
//   texture.data      row 0 first: Uint8Array (RGBA8, RG8, R8), Float32Array (16F, 32F), or an integer array of the format's size
//
// Shaders are compiled by lib/glsl.mjs. A triangle covers the px whose centre lies in it, left and top edges included, corners
// rounded to 1/256 px as GPUs do. Depth test, blending, colour masks, scissor, several targets and blits work as in GL.
// Not in it: points and lines, index buffers, stencil, culling, uniform buffers, sRGB formats, half floats as input.
// What it lacks throws where it is called (a missing function is "not a function"), and a shader's error names its line.

import { compileGlsl, TYPES } from './glsl.mjs';

/** the enums, by name */
const ENUMS = {
  DEPTH_BUFFER_BIT: 0x100, STENCIL_BUFFER_BIT: 0x400, COLOR_BUFFER_BIT: 0x4000, NO_ERROR: 0, CONTEXT_LOST_WEBGL: 0x9242, NONE: 0, ZERO: 0, ONE: 1,
  TRIANGLES: 4, TRIANGLE_STRIP: 5, TRIANGLE_FAN: 6,
  SRC_COLOR: 0x300, ONE_MINUS_SRC_COLOR: 0x301, SRC_ALPHA: 0x302, ONE_MINUS_SRC_ALPHA: 0x303, DST_ALPHA: 0x304, ONE_MINUS_DST_ALPHA: 0x305, DST_COLOR: 0x306, ONE_MINUS_DST_COLOR: 0x307,
  FUNC_ADD: 0x8006, MIN: 0x8007, MAX: 0x8008, FUNC_SUBTRACT: 0x800a, FUNC_REVERSE_SUBTRACT: 0x800b,
  ARRAY_BUFFER: 0x8892, STREAM_DRAW: 0x88e0, STATIC_DRAW: 0x88e4, DYNAMIC_DRAW: 0x88e8,
  CULL_FACE: 0xb44, DEPTH_TEST: 0xb71, STENCIL_TEST: 0xb90, DITHER: 0xbd0, BLEND: 0xbe2, SCISSOR_TEST: 0xc11,
  NEVER: 0x200, LESS: 0x201, EQUAL: 0x202, LEQUAL: 0x203, GREATER: 0x204, NOTEQUAL: 0x205, GEQUAL: 0x206, ALWAYS: 0x207,
  BYTE: 0x1400, UNSIGNED_BYTE: 0x1401, SHORT: 0x1402, UNSIGNED_SHORT: 0x1403, INT: 0x1404, UNSIGNED_INT: 0x1405, FLOAT: 0x1406, HALF_FLOAT: 0x140b, UNSIGNED_INT_10F_11F_11F_REV: 0x8c3b, UNSIGNED_NORMALIZED: 0x8c17,
  RED: 0x1903, RG: 0x8227, RGB: 0x1907, RGBA: 0x1908, RED_INTEGER: 0x8d94, RG_INTEGER: 0x8228, RGB_INTEGER: 0x8d98, RGBA_INTEGER: 0x8d99, DEPTH_COMPONENT: 0x1902,
  R8: 0x8229, RG8: 0x822b, RGB8: 0x8051, RGBA8: 0x8058, R16F: 0x822d, R32F: 0x822e, RG16F: 0x822f, RG32F: 0x8230, RGBA16F: 0x881a, RGBA32F: 0x8814, R11F_G11F_B10F: 0x8c3a,
  R8I: 0x8231, R8UI: 0x8232, R16I: 0x8233, R16UI: 0x8234, R32I: 0x8235, R32UI: 0x8236, RG8I: 0x8237, RG8UI: 0x8238, RG16I: 0x8239, RG16UI: 0x823a, RG32I: 0x823b, RG32UI: 0x823c,
  RGBA8UI: 0x8d7c, RGBA8I: 0x8d8e, RGBA16UI: 0x8d76, RGBA16I: 0x8d88, RGBA32UI: 0x8d70, RGBA32I: 0x8d82,
  DEPTH_COMPONENT16: 0x81a5, DEPTH_COMPONENT24: 0x81a6, DEPTH_COMPONENT32F: 0x8cac,
  FRAGMENT_SHADER: 0x8b30, VERTEX_SHADER: 0x8b31, COMPILE_STATUS: 0x8b81, LINK_STATUS: 0x8b82, ACTIVE_UNIFORMS: 0x8b86, ACTIVE_ATTRIBUTES: 0x8b89,
  FLOAT_VEC2: 0x8b50, FLOAT_VEC3: 0x8b51, FLOAT_VEC4: 0x8b52, INT_VEC2: 0x8b53, INT_VEC3: 0x8b54, INT_VEC4: 0x8b55, BOOL: 0x8b56, BOOL_VEC2: 0x8b57, BOOL_VEC3: 0x8b58, BOOL_VEC4: 0x8b59, FLOAT_MAT2: 0x8b5a, FLOAT_MAT3: 0x8b5b, FLOAT_MAT4: 0x8b5c,
  UNSIGNED_INT_VEC2: 0x8dc6, UNSIGNED_INT_VEC3: 0x8dc7, UNSIGNED_INT_VEC4: 0x8dc8, SAMPLER_2D: 0x8b5e, SAMPLER_3D: 0x8b5f, SAMPLER_2D_ARRAY: 0x8dc1, INT_SAMPLER_2D: 0x8dca, UNSIGNED_INT_SAMPLER_2D: 0x8dd2,
  NEAREST: 0x2600, LINEAR: 0x2601, NEAREST_MIPMAP_NEAREST: 0x2700, LINEAR_MIPMAP_NEAREST: 0x2701, NEAREST_MIPMAP_LINEAR: 0x2702, LINEAR_MIPMAP_LINEAR: 0x2703, TEXTURE_MAX_LEVEL: 0x813d, TEXTURE_MAG_FILTER: 0x2800, TEXTURE_MIN_FILTER: 0x2801, TEXTURE_WRAP_S: 0x2802, TEXTURE_WRAP_T: 0x2803, TEXTURE_WRAP_R: 0x8072, REPEAT: 0x2901, CLAMP_TO_EDGE: 0x812f, MIRRORED_REPEAT: 0x8370,
  TEXTURE_2D: 0xde1, TEXTURE_3D: 0x806f, TEXTURE_2D_ARRAY: 0x8c1a, TEXTURE0: 0x84c0, TEXTURE1: 0x84c1, TEXTURE2: 0x84c2, TEXTURE3: 0x84c3, TEXTURE4: 0x84c4, TEXTURE5: 0x84c5, TEXTURE6: 0x84c6, TEXTURE7: 0x84c7,
  TEXTURE8: 0x84c8, TEXTURE9: 0x84c9, TEXTURE10: 0x84ca, TEXTURE11: 0x84cb, TEXTURE12: 0x84cc, TEXTURE13: 0x84cd, TEXTURE14: 0x84ce, TEXTURE15: 0x84cf,
  FRAMEBUFFER: 0x8d40, READ_FRAMEBUFFER: 0x8ca8, DRAW_FRAMEBUFFER: 0x8ca9, RENDERBUFFER: 0x8d41, COLOR_ATTACHMENT0: 0x8ce0, COLOR_ATTACHMENT1: 0x8ce1, COLOR_ATTACHMENT2: 0x8ce2, COLOR_ATTACHMENT3: 0x8ce3,
  DEPTH_ATTACHMENT: 0x8d00, FRAMEBUFFER_COMPLETE: 0x8cd5, FRAMEBUFFER_ATTACHMENT_COMPONENT_TYPE: 0x8211, FRAMEBUFFER_ATTACHMENT_RED_SIZE: 0x8212, COLOR: 0x1800, DEPTH: 0x1801, STENCIL: 0x1802,
  UNPACK_ALIGNMENT: 0xcf5, PACK_ALIGNMENT: 0xd05, UNPACK_ROW_LENGTH: 0xcf2, UNPACK_SKIP_ROWS: 0xcf3, UNPACK_SKIP_PIXELS: 0xcf4, UNPACK_FLIP_Y_WEBGL: 0x9240, UNPACK_PREMULTIPLY_ALPHA_WEBGL: 0x9241,
  MAX_TEXTURE_SIZE: 0xd33, MAX_DRAW_BUFFERS: 0x8824, MAX_COLOR_ATTACHMENTS: 0x8cdf, VERSION: 0x1f02, RENDERER: 0x1f01, VENDOR: 0x1f00,
};
const E = ENUMS;

/** internal format → channels, what a number in it is (norm: a byte that means 0..1), its array */
const FORMATS = /** @type {Map<number, [number, 'norm' | 'float' | 'int', any]>} */ (new Map([
  [E.R8, [1, 'norm', Uint8Array]], [E.RG8, [2, 'norm', Uint8Array]], [E.RGB8, [3, 'norm', Uint8Array]], [E.RGBA8, [4, 'norm', Uint8Array]],
  [E.R16F, [1, 'float', Float32Array]], [E.R32F, [1, 'float', Float32Array]], [E.RG16F, [2, 'float', Float32Array]], [E.RG32F, [2, 'float', Float32Array]],
  [E.RGBA16F, [4, 'float', Float32Array]], [E.RGBA32F, [4, 'float', Float32Array]], [E.R11F_G11F_B10F, [3, 'float', Float32Array]],
  [E.R8I, [1, 'int', Int8Array]], [E.R8UI, [1, 'int', Uint8Array]], [E.R16I, [1, 'int', Int16Array]], [E.R16UI, [1, 'int', Uint16Array]], [E.R32I, [1, 'int', Int32Array]], [E.R32UI, [1, 'int', Uint32Array]],
  [E.RG8I, [2, 'int', Int8Array]], [E.RG8UI, [2, 'int', Uint8Array]], [E.RG16I, [2, 'int', Int16Array]], [E.RG16UI, [2, 'int', Uint16Array]], [E.RG32I, [2, 'int', Int32Array]], [E.RG32UI, [2, 'int', Uint32Array]],
  [E.RGBA8I, [4, 'int', Int8Array]], [E.RGBA8UI, [4, 'int', Uint8Array]], [E.RGBA16I, [4, 'int', Int16Array]], [E.RGBA16UI, [4, 'int', Uint16Array]], [E.RGBA32I, [4, 'int', Int32Array]], [E.RGBA32UI, [4, 'int', Uint32Array]],
]));
const CHANNELS = new Map([[E.RED, 1], [E.RG, 2], [E.RGB, 3], [E.RGBA, 4], [E.RED_INTEGER, 1], [E.RG_INTEGER, 2], [E.RGB_INTEGER, 3], [E.RGBA_INTEGER, 4]]);
/** numbers in a buffer: their array, and what a normalised one is divided by */
const NUMBERS = /** @type {Map<number, [any, number]>} */ (new Map([[E.FLOAT, [Float32Array, 1]], [E.UNSIGNED_BYTE, [Uint8Array, 255]], [E.BYTE, [Int8Array, 127]], [E.UNSIGNED_SHORT, [Uint16Array, 65535]], [E.SHORT, [Int16Array, 32767]], [E.UNSIGNED_INT, [Uint32Array, 4294967295]], [E.INT, [Int32Array, 2147483647]]]));
const TYPE_ENUM = /** @type {Record<string, number>} */ ({ float: E.FLOAT, vec2: E.FLOAT_VEC2, vec3: E.FLOAT_VEC3, vec4: E.FLOAT_VEC4, int: E.INT, ivec2: E.INT_VEC2, ivec3: E.INT_VEC3, ivec4: E.INT_VEC4, uint: E.UNSIGNED_INT, uvec2: E.UNSIGNED_INT_VEC2, uvec3: E.UNSIGNED_INT_VEC3, uvec4: E.UNSIGNED_INT_VEC4,
  bool: E.BOOL, bvec2: E.BOOL_VEC2, bvec3: E.BOOL_VEC3, bvec4: E.BOOL_VEC4, mat2: E.FLOAT_MAT2, mat3: E.FLOAT_MAT3, mat4: E.FLOAT_MAT4, sampler2D: E.SAMPLER_2D, sampler3D: E.SAMPLER_3D, isampler2D: E.INT_SAMPLER_2D, usampler2D: E.UNSIGNED_INT_SAMPLER_2D });

/** A texture. How a shader reads it is code made for its format (glsl.mjs reader). */
export class Texture {
  constructor() {
    this.w = 0; this.h = 0; this.d = 1; this.channels = 4; /** what 1 is stored as */ this.one = 255; /** @type {'norm' | 'float' | 'int'} */ this.kind = 'norm';
    /** @type {any} */ this.data = new Uint8Array(0); this.linear = false; this.repeatX = false; this.repeatY = false;
    /** the levels under the largest @type {Texture[]} */ this.levels = []; /** the last of them that is used */ this.deepest = 1000; /** between two levels too */ this.blend = false; this.format = 0;
  }
  /** @param {number} format @param {number} w @param {number} h @param {number} [d] */
  alloc(format, w, h, d = 1) {
    const f = FORMATS.get(format);
    if (!f) throw new Error(`softgl: no internal format 0x${format.toString(16)}`);
    [this.channels, this.kind] = f; this.one = this.kind === 'norm' ? 255 : 1;
    this.w = w; this.h = h; this.d = d; this.data = new f[2](w * h * d * this.channels); this.format = format; this.levels = [];
  }
  /** The levels under the largest, each sampled from the one above at the middle of its px: the mean of four px, or off by up to a px where that one's size is odd. */
  shrink() {
    this.levels = [];
    for (let a = /** @type {Texture} */ (this); (a.w > 1 || a.h > 1) && this.levels.length < this.deepest;) {
      const b = new Texture(), c = this.channels, up = this.kind === 'norm' ? 0.5 : 0, p = a.data;
      b.alloc(this.format, Math.max(1, a.w >> 1), Math.max(1, a.h >> 1)); b.linear = this.linear; b.repeatX = this.repeatX; b.repeatY = this.repeatY;
      for (let y = 0; y < b.h; y++) {
        const v = (y + 0.5) * a.h / b.h - 0.5, y0 = Math.max(0, Math.floor(v)), g = Math.max(0, v - y0), r0 = y0 * a.w, r1 = Math.min(a.h - 1, y0 + 1) * a.w;
        for (let x = 0; x < b.w; x++) {
          const u = (x + 0.5) * a.w / b.w - 0.5, x0 = Math.max(0, Math.floor(u)), f = Math.max(0, u - x0), x1 = Math.min(a.w - 1, x0 + 1);
          for (let k = 0; k < c; k++) b.data[(y * b.w + x) * c + k] = (p[(r0 + x0) * c + k] * (1 - f) + p[(r0 + x1) * c + k] * f) * (1 - g) + (p[(r1 + x0) * c + k] * (1 - f) + p[(r1 + x1) * c + k] * f) * g + up;
        }
      }
      this.levels.push(b); a = b;
    }
  }
}
const BLACK = new Texture();
BLACK.alloc(E.RGBA8, 1, 1); BLACK.data[3] = 255;

/** @typedef {{ on: boolean, buf: SoftBuffer | null, size: number, type: number, norm: boolean, int: boolean, stride: number, from: number, div: number }} Attrib */
class SoftBuffer {
  constructor() { this.bytes = new ArrayBuffer(0); /** @type {Map<number, any>} */ this.views = new Map(); }
  /** the bytes as numbers of a type @param {number} type */
  as(type) {
    let v = this.views.get(type);
    if (!v) { const A = /** @type {[any, number]} */ (NUMBERS.get(type))[0]; this.views.set(type, v = new A(this.bytes, 0, Math.floor(this.bytes.byteLength / A.BYTES_PER_ELEMENT))); }
    return v;
  }
}
class Framebuffer { constructor() { /** @type {Array<Texture | null>} */ this.color = []; /** @type {{ w: number, h: number, z: Float32Array } | null} */ this.depth = null; /** @type {number[]} */ this.draw = [0]; /** which colour is read */ this.read = 0; } }

/** the blend factors, comparisons and equations, as code: s, d a channel of the shader's colour and of the target, sa, da their alphas */
const FACTOR = /** @type {Record<number, string>} */ ({ [E.ZERO]: '0', [E.ONE]: '1', [E.SRC_COLOR]: 's', [E.ONE_MINUS_SRC_COLOR]: '(1 - s)', [E.SRC_ALPHA]: 'sa', [E.ONE_MINUS_SRC_ALPHA]: '(1 - sa)',
  [E.DST_COLOR]: 'd', [E.ONE_MINUS_DST_COLOR]: '(1 - d)', [E.DST_ALPHA]: 'da', [E.ONE_MINUS_DST_ALPHA]: '(1 - da)' });
const COMPARE = /** @type {Record<number, string>} */ ({ [E.LESS]: '<', [E.LEQUAL]: '<=', [E.EQUAL]: '===', [E.GREATER]: '>', [E.GEQUAL]: '>=', [E.NOTEQUAL]: '!==' });

/**
 * The loop over a row of px, written out for one shader and one state of the context, beside the shader (glsl.mjs build): row(y,
 * x0, x1), after aim() has told it the targets, the depth buffer, their width and the planes of depth and smooth inputs.
 * @param {any} made the fragment shader @param {Array<{ to: number, n: number }>} smooth inputs that change over a triangle
 * @param {Array<{ t: Texture, at: number, int: boolean }>} targets @param {{ mask: boolean[], blend: number[] | null, test: number, write: boolean }} s
 *   blend: factors source, target, the same for alpha, then both equations; test: the depth function, 0 = no depth buffer
 */
function rowCode(made, smooth, targets, s) {
  const own = made.writesDepth, z = s.test > 0, sees = (/** @type {string} */ v) => (s.test === E.ALWAYS ? '' : s.test === E.NEVER ? 'continue;' : `if (!(${v} ${COMPARE[s.test]} z[i])) continue;`);
  const store = (/** @type {Texture} */ t, /** @type {string} */ v) => (t.kind === 'norm' ? `unit(${v}) * 255 + 0.5` : v);
  const writes = targets.map(({ t, at, int }, k) => {
    const c = t.channels, on = [0, 1, 2, 3].slice(0, c).filter((q) => s.mask[q]), src = (/** @type {number} */ q) => `${int ? 'I' : 'F'}[${at + q}]`;
    if (!s.blend || t.kind === 'int') return `{ const o = i * ${c}; ${on.map((q) => `a${k}[o + ${q}] = ${store(t, src(q))};`).join(' ')} }`;
    const [fs, fd, gs, gd, eq, ga] = s.blend, of = (/** @type {string} */ v) => (t.kind === 'norm' ? `unit(${v})` : v), old = (/** @type {number} */ q) => (t.kind === 'norm' ? `a${k}[o + ${q}] / 255` : `a${k}[o + ${q}]`);
    const mix = (/** @type {number} */ q) => {
      const e = q === 3 ? ga : eq, a = FACTOR[q === 3 ? gs : fs], b = FACTOR[q === 3 ? gd : fd];
      if (!a || !b) throw new Error('softgl: a blend factor it does not know');
      return e === E.MAX ? 'Math.max(s, d)' : e === E.MIN ? 'Math.min(s, d)' : e === E.FUNC_SUBTRACT ? `s * ${a} - d * ${b}` : e === E.FUNC_REVERSE_SUBTRACT ? `d * ${b} - s * ${a}` : `s * ${a} + d * ${b}`;
    };
    return `{ const o = i * ${c}, sa = ${of(src(3))}, da = ${c > 3 ? old(3) : 1}; ${on.map((q) => `{ const s = ${of(src(q))}, d = ${old(q)}; a${k}[o + ${q}] = ${store(t, mix(q))}; }`).join(' ')} }`;
  });
  let p = 3;
  return `const unit = (v) => (v <= 0 ? 0 : v >= 1 ? 1 : v);
let ${targets.map((_, k) => `A${k} = null, `).join('')}Z = null, W = 0, P = null;
function aim(a, z, w, p) { ${targets.map((_, k) => `A${k} = a[${k}];`).join(' ')} Z = z; W = w; P = p; }
function row(y, x0, x1) {
  const ${targets.map((_, k) => `a${k} = A${k}, `).join('')}z = Z, p = P, cy = y + 0.5;
  F[1] = cy; F[3] = 1;
  for (let x = x0, i = y * W + x0; x < x1; x++, i++) {
    const cx = x + 0.5, at = Math.fround(p[0] + p[1] * cx + p[2] * cy);
    F[0] = cx; F[2] = at; F[4] = at;
    ${z && !own ? sees('at') : ''}
    ${smooth.flatMap(({ to, n }) => Array.from({ length: n }, (_, c) => { const k = p; p += 3; return `F[${to + c}] = p[${k}] + p[${k + 1}] * cx + p[${k + 2}] * cy;`; })).join(' ')}
    run();
    ${made.discards ? 'if (I[2] !== 0) continue;' : ''}
    ${z && own ? `const depth = Math.fround(unit(F[4])); ${sees('depth')}` : ''}
    ${z && s.write ? `z[i] = ${own ? 'depth' : 'at'};` : ''}
    ${writes.join('\n    ')}
  }
}`;
}

/** A linked program: both shaders' memory, and how the numbers of one become those of the other. */
class Program {
  constructor() {
    /** @type {any} */ this.vs = null; /** @type {any} */ this.fs = null; this.log = '';
    /** @type {Array<{ name: string, type: string, len: number, spots: Array<{ mem: any, at: number }>, unit: number }>} */ this.uniforms = [];
    /** @type {Array<{ name: string, type: string, loc: number, slot: any }>} */ this.attribs = [];
    /** @type {Array<{ float: boolean, from: number, to: number, n: number, flat: boolean }>} */ this.links = [];
    /** @type {Array<{ at: number, int: boolean } | undefined>} */ this.outs = [];
  }
  link() {
    const [v, f] = [this.vs, this.fs];
    for (const s of [v, f]) if (!s || !s.made) throw new Error('softgl: a shader is missing or did not compile');
    for (const s of [v, f]) { s.F = new Float64Array(s.made.nF); s.I = new Int32Array(s.made.nI); s.T = Array(s.made.nT).fill(BLACK); s.builds = new Map(); }
    /** @type {Map<string, any>} */ const all = new Map();
    for (const s of [v, f]) for (const [name, q] of s.made.slots) if (q.kind === 'uniform') {
      let u = all.get(name);
      if (!u) { u = { name, type: q.type, len: q.len, spots: [], unit: 0 }; all.set(name, u); this.uniforms.push(u); }
      if (u.type !== q.type) throw new Error(`softgl: uniform ${name} is ${u.type} and ${q.type}`);
      u.spots.push({ mem: s[q.mem], at: q.at });
    }
    const taken = new Set();
    for (const [, q] of v.made.slots) if (q.kind === 'in' && q.loc >= 0) taken.add(q.loc);
    for (const [name, q] of v.made.slots) if (q.kind === 'in') {
      let loc = q.loc;
      if (loc < 0) { loc = 0; while (taken.has(loc)) loc++; taken.add(loc); }
      this.attribs.push({ name, type: q.type, loc, slot: q });
    }
    for (const [name, q] of f.made.slots) if (q.kind === 'in') {
      const from = v.made.slots.get(name);
      if (!from || from.kind !== 'out' || from.type !== q.type) throw new Error(`softgl: ${name} is not what the vertex shader gives`);
      this.links.push({ float: q.mem === 'F', from: from.at, to: q.at, n: /** @type {any} */ (TYPES.get(q.type)).n * Math.max(1, q.len), flat: q.flat || q.mem !== 'F' });
    }
    for (const [, q] of f.made.slots) if (q.kind === 'out') this.outs[Math.max(0, q.loc)] = { at: q.at, int: q.mem === 'I' };
  }
  /** The shader made for the textures bound now, and for a state of the context. @param {any} s @param {string} [state] @param {() => string} [more] code beside it: rowCode() @returns {any} */
  ready(s, state = '', more) {
    const key = s.made.key(s.T) + state;
    let b = s.builds.get(key);
    if (b) b.load(); else s.builds.set(key, b = s.made.build(s.F, s.I, s.T, more?.()));
    return b;
  }
}

const EDGE = 256;                       // corners are kept in 1/256 px

export class SoftGL {
  /** @param {number} width @param {number} height */
  constructor(width, height) {
    this.canvas = { width, height }; this.drawingBufferWidth = width; this.drawingBufferHeight = height;
    this.screen = new Framebuffer(); this.screen.color[0] = new Texture(); this.screen.color[0].alloc(E.RGBA8, width, height);
    /** @type {Program | null} */ this.program = null;
    /** @type {SoftBuffer | null} */ this.array = null;
    this.home = { attribs: /** @type {Attrib[]} */ ([]) }; this.vao = this.home;
    /** the value of an attribute without an array */ this.loose = Array.from({ length: 16 }, () => new Float64Array([0, 0, 0, 1]));
    /** @type {Array<Record<number, Texture | null>>} */ this.units = Array.from({ length: 32 }, () => ({})); this.unit = 0;
    /** @type {Framebuffer | null} */ this.fb = null; /** @type {Framebuffer | null} */ this.readFb = null; /** @type {any} */ this.rb = null;
    this.on = new Set(); this.view = [0, 0, 0, 0]; this.box = [0, 0, 0, 0]; this.mask = [true, true, true, true]; this.zMask = true; this.zFunc = E.LESS;
    this.factors = [E.ONE, E.ZERO, E.ONE, E.ZERO]; this.equations = [E.FUNC_ADD, E.FUNC_ADD]; this.clearing = { color: [0, 0, 0, 0], depth: 1 };
    this.unpack = new Map([[E.UNPACK_ALIGNMENT, 4], [E.UNPACK_ROW_LENGTH, 0], [E.UNPACK_SKIP_ROWS, 0], [E.UNPACK_SKIP_PIXELS, 0]]);
    /** px that ran a fragment shader since the start (a measure of cost) */ this.shaded = 0;
  }

  // ---- state
  enable(/** @type {number} */ c) { this.on.add(c); }
  disable(/** @type {number} */ c) { this.on.delete(c); }
  isEnabled(/** @type {number} */ c) { return this.on.has(c); }
  viewport(/** @type {number} */ x, /** @type {number} */ y, /** @type {number} */ w, /** @type {number} */ h) { this.view = [x, y, w, h]; }
  scissor(/** @type {number} */ x, /** @type {number} */ y, /** @type {number} */ w, /** @type {number} */ h) { this.box = [x, y, w, h]; }
  colorMask(/** @type {boolean} */ r, /** @type {boolean} */ g, /** @type {boolean} */ b, /** @type {boolean} */ a) { this.mask = [r, g, b, a]; }
  depthMask(/** @type {boolean} */ on) { this.zMask = on; }
  depthFunc(/** @type {number} */ f) { this.zFunc = f; }
  blendFunc(/** @type {number} */ s, /** @type {number} */ d) { this.factors = [s, d, s, d]; }
  blendFuncSeparate(/** @type {number} */ s, /** @type {number} */ d, /** @type {number} */ sa, /** @type {number} */ da) { this.factors = [s, d, sa, da]; }
  blendEquation(/** @type {number} */ e) { this.equations = [e, e]; }
  blendEquationSeparate(/** @type {number} */ e, /** @type {number} */ a) { this.equations = [e, a]; }
  pixelStorei(/** @type {number} */ k, /** @type {any} */ v) { if ((k === E.UNPACK_FLIP_Y_WEBGL || k === E.UNPACK_PREMULTIPLY_ALPHA_WEBGL) && v) throw new Error('softgl: no flipped or premultiplied uploads'); this.unpack.set(k, +v); }
  getParameter(/** @type {number} */ k) { return k === E.MAX_TEXTURE_SIZE ? 8192 : k === E.MAX_DRAW_BUFFERS || k === E.MAX_COLOR_ATTACHMENTS ? 4 : k === E.VERSION ? 'WebGL 2.0 (softgl)' : k === E.RENDERER || k === E.VENDOR ? 'softgl' : null; }
  getExtension(/** @type {string} */ name) { return /timer|debug|lose_context/i.test(name) ? null : {}; }
  isContextLost() { return false; }
  getError() { return 0; }
  flush() {}
  finish() {}

  // ---- buffers and vertex arrays
  createBuffer() { return new SoftBuffer(); }
  deleteBuffer() {}
  bindBuffer(/** @type {number} */ target, /** @type {SoftBuffer | null} */ b) { if (target !== E.ARRAY_BUFFER) throw new Error('softgl: only ARRAY_BUFFER'); this.array = b; }
  bufferData(/** @type {number} */ _t, /** @type {any} */ data) {
    const b = /** @type {SoftBuffer} */ (this.array), n = typeof data === 'number' ? data : data.byteLength;
    if (b.bytes.byteLength !== n) { b.bytes = new ArrayBuffer(n); b.views.clear(); }
    if (typeof data !== 'number') new Uint8Array(b.bytes).set(ArrayBuffer.isView(data) ? new Uint8Array(data.buffer, data.byteOffset, n) : new Uint8Array(data));
  }
  bufferSubData(/** @type {number} */ _t, /** @type {number} */ to, /** @type {any} */ data, from = 0, length = 0) {
    const size = data.BYTES_PER_ELEMENT ?? 1, n = length ? length * size : data.byteLength - from * size;
    new Uint8Array(/** @type {SoftBuffer} */ (this.array).bytes, to, n).set(new Uint8Array(data.buffer ?? data, (data.byteOffset ?? 0) + from * size, n));
  }
  createVertexArray() { return { attribs: [] }; }
  deleteVertexArray() {}
  bindVertexArray(/** @type {any} */ v) { this.vao = v ?? this.home; }
  /** @param {number} loc @returns {Attrib} */
  attrib(loc) { return (this.vao.attribs[loc] ??= { on: false, buf: null, size: 4, type: E.FLOAT, norm: false, int: false, stride: 0, from: 0, div: 0 }); }
  enableVertexAttribArray(/** @type {number} */ loc) { this.attrib(loc).on = true; }
  disableVertexAttribArray(/** @type {number} */ loc) { this.attrib(loc).on = false; }
  vertexAttribPointer(/** @type {number} */ loc, /** @type {number} */ size, /** @type {number} */ type, /** @type {boolean} */ norm, /** @type {number} */ stride, /** @type {number} */ from) { Object.assign(this.attrib(loc), { buf: this.array, size, type, norm, int: false, stride, from }); }
  vertexAttribIPointer(/** @type {number} */ loc, /** @type {number} */ size, /** @type {number} */ type, /** @type {number} */ stride, /** @type {number} */ from) { Object.assign(this.attrib(loc), { buf: this.array, size, type, norm: false, int: true, stride, from }); }
  vertexAttribDivisor(/** @type {number} */ loc, /** @type {number} */ div) { this.attrib(loc).div = div; }
  vertexAttrib1f(/** @type {number} */ loc, /** @type {number} */ x) { this.loose[loc].set([x, 0, 0, 1]); }
  vertexAttrib2f(/** @type {number} */ loc, /** @type {number} */ x, /** @type {number} */ y) { this.loose[loc].set([x, y, 0, 1]); }
  vertexAttrib4f(/** @type {number} */ loc, /** @type {number} */ x, /** @type {number} */ y, /** @type {number} */ z, /** @type {number} */ w) { this.loose[loc].set([x, y, z, w]); }

  // ---- programs
  createShader(/** @type {number} */ type) { return { type, src: '', made: /** @type {any} */ (null), log: '' }; }
  deleteShader() {}
  shaderSource(/** @type {any} */ s, /** @type {string} */ src) { s.src = src; }
  compileShader(/** @type {any} */ s) { s.made = null; s.log = ''; try { s.made = compileGlsl(s.src, s.type === E.VERTEX_SHADER ? 'vertex' : 'fragment'); } catch (e) { s.log = `softgl: ${/** @type {Error} */ (e).message}`; } }
  getShaderParameter(/** @type {any} */ s, /** @type {number} */ k) { return k === E.COMPILE_STATUS ? !!s.made : null; }
  getShaderInfoLog(/** @type {any} */ s) { return s.log; }
  createProgram() { return new Program(); }
  deleteProgram() {}
  attachShader(/** @type {Program} */ p, /** @type {any} */ s) { p[s.type === E.VERTEX_SHADER ? 'vs' : 'fs'] = { made: s.made }; }
  linkProgram(/** @type {Program} */ p) { p.log = ''; try { p.link(); } catch (e) { p.log = /** @type {Error} */ (e).message; } }
  getProgramParameter(/** @type {Program} */ p, /** @type {number} */ k) { return k === E.LINK_STATUS ? !p.log : k === E.ACTIVE_UNIFORMS ? p.uniforms.length : k === E.ACTIVE_ATTRIBUTES ? p.attribs.length : null; }
  getProgramInfoLog(/** @type {Program} */ p) { return p.log; }
  useProgram(/** @type {Program | null} */ p) { this.program = p; }
  getActiveUniform(/** @type {Program} */ p, /** @type {number} */ i) { const u = p.uniforms[i]; return { name: u.len ? `${u.name}[0]` : u.name, type: TYPE_ENUM[u.type], size: u.len || 1 }; }
  getActiveAttrib(/** @type {Program} */ p, /** @type {number} */ i) { const a = p.attribs[i]; return { name: a.name, type: TYPE_ENUM[a.type], size: 1 }; }
  getAttribLocation(/** @type {Program} */ p, /** @type {string} */ name) { return p.attribs.find((a) => a.name === name)?.loc ?? -1; }
  getUniformLocation(/** @type {Program} */ p, /** @type {string} */ name) { const m = /^(\w+)(?:\[(\d+)\])?$/.exec(name), u = m && p.uniforms.find((q) => q.name === m[1]); return u ? { u, skip: m[2] ? +m[2] : 0 } : null; }
  /** @param {any} l @param {ArrayLike<number>} v @param {number} n numbers an element */
  put(l, v, n) {
    if (!l) return;
    const T = /** @type {any} */ (TYPES.get(l.u.type)), room = T.n * Math.max(1, l.u.len) - l.skip * T.n;
    if (T.base === 'sampler') { l.u.unit = v[0]; return; }
    if (T.n !== n) throw new Error(`softgl: uniform ${l.u.name} is ${l.u.type}, given ${n} numbers`);
    for (const s of l.u.spots) for (let i = 0, k = Math.min(v.length, room); i < k; i++) s.mem[s.at + l.skip * T.n + i] = T.base === 'float' ? Math.fround(v[i]) : v[i];
  }

  // ---- textures
  createTexture() { return new Texture(); }
  deleteTexture() {}
  activeTexture(/** @type {number} */ t) { this.unit = t - E.TEXTURE0; }
  bindTexture(/** @type {number} */ target, /** @type {Texture | null} */ t) { this.units[this.unit][target] = t; }
  /** @param {number} target @returns {Texture} */
  bound(target) { const t = this.units[this.unit][target]; if (!t) throw new Error('softgl: no texture is bound'); return t; }
  texParameteri(/** @type {number} */ target, /** @type {number} */ k, /** @type {number} */ v) {
    const t = this.bound(target);
    if (k === E.TEXTURE_MAG_FILTER) t.linear = v === E.LINEAR; else if (k === E.TEXTURE_WRAP_S) t.repeatX = v === E.REPEAT; else if (k === E.TEXTURE_WRAP_T) t.repeatY = v === E.REPEAT;
    else if (k === E.TEXTURE_MIN_FILTER) t.blend = v === E.LINEAR_MIPMAP_LINEAR || v === E.NEAREST_MIPMAP_LINEAR; else if (k === E.TEXTURE_MAX_LEVEL) t.deepest = v;
  }
  generateMipmap(/** @type {number} */ target) { this.bound(target).shrink(); }
  texStorage2D(/** @type {number} */ target, /** @type {number} */ _levels, /** @type {number} */ format, /** @type {number} */ w, /** @type {number} */ h) { this.bound(target).alloc(format, w, h); }
  texImage2D(/** @type {number} */ target, /** @type {number} */ level, /** @type {number} */ inner, /** @type {number} */ w, /** @type {number} */ h, /** @type {number} */ _border, /** @type {number} */ format, /** @type {number} */ type, /** @type {any} */ data, from = 0) {
    if (level) throw new Error('softgl: no mipmaps');
    this.bound(target).alloc(inner, w, h);
    if (data) this.upload(this.bound(target), 0, 0, 0, w, h, 1, format, type, data, from);
  }
  texSubImage2D(/** @type {number} */ target, /** @type {number} */ _level, /** @type {number} */ x, /** @type {number} */ y, /** @type {number} */ w, /** @type {number} */ h, /** @type {number} */ format, /** @type {number} */ type, /** @type {any} */ data, from = 0) { this.upload(this.bound(target), x, y, 0, w, h, 1, format, type, data, from); }
  texImage3D(/** @type {number} */ target, /** @type {number} */ _level, /** @type {number} */ inner, /** @type {number} */ w, /** @type {number} */ h, /** @type {number} */ d, /** @type {number} */ _border, /** @type {number} */ format, /** @type {number} */ type, /** @type {any} */ data, from = 0) {
    this.bound(target).alloc(inner, w, h, d);
    if (data) this.upload(this.bound(target), 0, 0, 0, w, h, d, format, type, data, from);
  }
  /** @param {Texture} t @param {number} x @param {number} y @param {number} z @param {number} w @param {number} h @param {number} d @param {number} format @param {number} type @param {any} data @param {number} from */
  upload(t, x, y, z, w, h, d, format, type, data, from) {
    const c = CHANNELS.get(format) ?? 0, size = data.BYTES_PER_ELEMENT, U = this.unpack, row = (U.get(E.UNPACK_ROW_LENGTH) || w) * c, align = Math.max(1, /** @type {number} */ (U.get(E.UNPACK_ALIGNMENT)) / size), step = Math.ceil(row / align) * align;
    if (c !== t.channels) throw new Error(`softgl: an upload of ${c} channels into a texture of ${t.channels}`);
    if (type === E.HALF_FLOAT || type === E.UNSIGNED_INT_10F_11F_11F_REV) throw new Error('softgl: uploads of half and packed floats are not in it');
    const k = t.kind === 'float' && type === E.UNSIGNED_BYTE ? 1 / 255 : 1, at0 = from + /** @type {number} */ (U.get(E.UNPACK_SKIP_ROWS)) * step + /** @type {number} */ (U.get(E.UNPACK_SKIP_PIXELS)) * c;
    for (let s = 0; s < d; s++) for (let j = 0; j < h; j++) {
      const a = at0 + (s * h + j) * step, b = (((z + s) * t.h + y + j) * t.w + x) * c;
      if (k === 1) t.data.set(data.subarray(a, a + w * c), b); else for (let i = 0; i < w * c; i++) t.data[b + i] = data[a + i] * k;
    }
  }

  copyTexSubImage2D(/** @type {number} */ target, /** @type {number} */ _level, /** @type {number} */ X, /** @type {number} */ Y, /** @type {number} */ x, /** @type {number} */ y, /** @type {number} */ w, /** @type {number} */ h) { this.copy(this.source(), x, y, this.bound(target), X, Y, w, h); }
  /** a rect of px as they are @param {Texture} a @param {number} x @param {number} y @param {Texture | null} b @param {number} X @param {number} Y @param {number} w @param {number} h */
  copy(a, x, y, b, X, Y, w, h) {
    const c = a.channels;
    if (!b || c !== b.channels || a.kind !== b.kind) throw new Error('softgl: px are copied between textures of one format only');
    for (let j = 0; j < h; j++) b.data.set(a.data.subarray(((y + j) * a.w + x) * c, ((y + j) * a.w + x + w) * c), ((Y + j) * b.w + X) * c);
  }

  // ---- framebuffers
  createFramebuffer() { return new Framebuffer(); }
  deleteFramebuffer() {}
  bindFramebuffer(/** @type {number} */ target, /** @type {Framebuffer | null} */ f) { if (target !== E.READ_FRAMEBUFFER) this.fb = f; if (target !== E.DRAW_FRAMEBUFFER) this.readFb = f; }
  drawn() { return this.fb ?? this.screen; }
  framebufferTexture2D(/** @type {number} */ _t, /** @type {number} */ where, /** @type {number} */ _tt, /** @type {Texture | null} */ tex) { this.drawn().color[where - E.COLOR_ATTACHMENT0] = tex; }
  drawBuffers(/** @type {number[]} */ list) { this.drawn().draw = list.map((a) => (a === E.NONE ? -1 : a - E.COLOR_ATTACHMENT0)); }
  readBuffer(/** @type {number} */ a) { (this.readFb ?? this.screen).read = Math.max(0, a - E.COLOR_ATTACHMENT0); }
  /** the texture that is read from @returns {Texture} */
  source() { const f = this.readFb ?? this.screen, t = f.color[f.read]; if (!t) throw new Error('softgl: nothing to read from'); return t; }
  checkFramebufferStatus() { return E.FRAMEBUFFER_COMPLETE; }
  getFramebufferAttachmentParameter(/** @type {number} */ _t, /** @type {number} */ where, /** @type {number} */ k) { const t = /** @type {Texture} */ (this.drawn().color[where - E.COLOR_ATTACHMENT0]); return k === E.FRAMEBUFFER_ATTACHMENT_RED_SIZE ? (t.kind === 'float' ? 32 : 8) : t.kind === 'float' ? E.FLOAT : t.kind === 'int' ? E.INT : E.UNSIGNED_NORMALIZED; }
  createRenderbuffer() { return { w: 0, h: 0, z: new Float32Array(0) }; }
  deleteRenderbuffer() {}
  bindRenderbuffer(/** @type {number} */ _t, /** @type {any} */ b) { this.rb = b; }
  renderbufferStorage(/** @type {number} */ _t, /** @type {number} */ _f, /** @type {number} */ w, /** @type {number} */ h) { Object.assign(this.rb, { w, h, z: new Float32Array(w * h).fill(1) }); }
  framebufferRenderbuffer(/** @type {number} */ _t, /** @type {number} */ _where, /** @type {number} */ _tt, /** @type {any} */ b) { this.drawn().depth = b; }
  clearColor(/** @type {number} */ r, /** @type {number} */ g, /** @type {number} */ b, /** @type {number} */ a) { this.clearing.color = [r, g, b, a]; }
  clearDepth(/** @type {number} */ z) { this.clearing.depth = z; }
  clear(/** @type {number} */ bits) {
    if (bits & E.COLOR_BUFFER_BIT) this.drawn().draw.forEach((_, k) => this.clearBufferfv(E.COLOR, k, this.clearing.color));
    if (bits & E.DEPTH_BUFFER_BIT) this.clearBufferfv(E.DEPTH, 0, [this.clearing.depth]);
  }
  clearBufferfv(/** @type {number} */ what, /** @type {number} */ k, /** @type {ArrayLike<number>} */ v) {
    const f = this.drawn();
    if (what === E.DEPTH) {
      if (!this.zMask || !f.depth) return;
      const { w, h, z } = f.depth, [x0, y0, x1, y1] = this.area(w, h);
      for (let y = y0; y < y1; y++) if (x1 > x0) z.fill(v[0], y * w + x0, y * w + x1);
      return;
    }
    const t = f.color[f.draw[k]];
    if (!t) return;
    const c = t.channels, [x0, y0, x1, y1] = this.area(t.w, t.h), d = t.data, to = Array.from({ length: c }, (_, i) => (t.kind === 'norm' ? Math.round(unit(v[i]) * 255) : v[i]));
    if (this.mask.every(Boolean) && to.every((q) => q === to[0]) && (x1 - x0) * (y1 - y0) === t.w * t.h) { d.fill(to[0]); return; }
    for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) for (let i = 0, o = (y * t.w + x) * c; i < c; i++) if (this.mask[i]) d[o + i] = to[i];
  }
  clearBufferiv(/** @type {number} */ what, /** @type {number} */ k, /** @type {ArrayLike<number>} */ v) { this.clearBufferfv(what, k, v); }
  clearBufferuiv(/** @type {number} */ what, /** @type {number} */ k, /** @type {ArrayLike<number>} */ v) { this.clearBufferfv(what, k, v); }
  /** the part of a w × h target that may be written @param {number} w @param {number} h @returns {number[]} x0, y0, x1, y1 */
  area(w, h) { const [x, y, a, b] = this.box; return this.on.has(E.SCISSOR_TEST) ? [Math.max(0, x), Math.max(0, y), Math.min(w, x + a), Math.min(h, y + b)] : [0, 0, w, h]; }
  blitFramebuffer(/** @type {number} */ x0, /** @type {number} */ y0, /** @type {number} */ x1, /** @type {number} */ y1, /** @type {number} */ X0, /** @type {number} */ Y0, /** @type {number} */ X1, /** @type {number} */ Y1) {
    if (X1 - X0 !== x1 - x0 || Y1 - Y0 !== y1 - y0) throw new Error('softgl: blits do not scale');
    this.copy(this.source(), x0, y0, this.drawn().color[0], X0, Y0, x1 - x0, y1 - y0);
  }
  readPixels(/** @type {number} */ x, /** @type {number} */ y, /** @type {number} */ w, /** @type {number} */ h, /** @type {number} */ _f, /** @type {number} */ _t, /** @type {any} */ out) {
    const t = this.source(), c = t.channels;
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) for (let k = 0; k < 4; k++) out[(j * w + i) * 4 + k] = k < c ? t.data[((y + j) * t.w + x + i) * c + k] : k === 3 ? t.one : 0;
  }

  // ---- drawing
  drawArrays(/** @type {number} */ mode, /** @type {number} */ first, /** @type {number} */ count) { this.drawArraysInstanced(mode, first, count, 1); }
  drawElements() { throw new Error('softgl: no index buffers'); }
  /** @param {number} mode @param {number} first @param {number} count vertices @param {number} n instances */
  drawArraysInstanced(mode, first, count, n) {
    const P = this.program, fb = this.drawn();
    if (!P || P.log) throw new Error('softgl: no program to draw with');
    if (mode !== E.TRIANGLES && mode !== E.TRIANGLE_STRIP && mode !== E.TRIANGLE_FAN) throw new Error('softgl: only triangles are drawn');
    const V = P.vs, S = P.fs, vF = V.F, vI = V.I, sF = S.F, sI = S.I;
    for (const u of P.uniforms) { const T = /** @type {any} */ (TYPES.get(u.type)); if (T.base === 'sampler') for (const s of u.spots) s.mem[s.at] = this.units[u.unit][T.dim === 3 ? E.TEXTURE_3D : E.TEXTURE_2D] ?? BLACK; }

    // what is written: targets with a shader output, the depth
    const targets = fb.draw.flatMap((a, k) => { const t = a < 0 ? null : fb.color[a], o = P.outs[k]; return t && o ? [{ t, at: o.at, int: o.int }] : []; }), size = targets[0]?.t ?? fb.depth;
    if (!size) return;
    const W = size.w, [X0, Y0, X1, Y1] = this.area(W, size.h), [vx, vy, vw, vh] = this.view, x0 = Math.max(X0, vx), y0 = Math.max(Y0, vy), x1 = Math.min(X1, vx + vw), y1 = Math.min(Y1, vy + vh);
    const L = P.links, smooth = L.filter((l) => !l.flat), Z = this.on.has(E.DEPTH_TEST) && fb.depth ? fb.depth.z : null;
    const state = { mask: this.mask, blend: this.on.has(E.BLEND) ? [...this.factors, ...this.equations] : null, test: Z ? this.zFunc : 0, write: this.zMask };
    const vs = P.ready(V).run, { aim, row } = P.ready(S, `|${targets.map((q) => `${q.t.format}@${q.at}`)}|${state.mask.map(Number).join('')}|${state.blend}|${state.test}${state.write}`, () => rowCode(S.made, smooth, targets, state));

    // where the attributes come from
    const feeds = P.attribs.map(({ loc, slot, type }) => {
      const a = this.vao.attribs[loc], to = slot.mem === 'F' ? vF : vI, comps = /** @type {any} */ (TYPES.get(type)).n;
      if (!a || !a.on || !a.buf) { for (let k = 0; k < comps; k++) to[slot.at + k] = this.loose[loc][k]; return null; }
      const [A, one] = /** @type {[any, number]} */ (NUMBERS.get(a.type)), bytes = A.BYTES_PER_ELEMENT;
      return { src: a.buf.as(a.type), at: a.from / bytes, step: (a.stride || a.size * bytes) / bytes, size: Math.min(a.size, comps), comps, one: a.norm ? one : 1, to, slot: slot.at, div: a.div };
    }).filter((f) => f !== null);
    const feed = (/** @type {any} */ f, /** @type {number} */ i) => { const { src, to, slot, one } = f, a = f.at + i * f.step; for (let k = 0; k < f.comps; k++) to[slot + k] = k < f.size ? src[a + k] / one : k === 3 ? 1 : 0; };

    // the numbers of the vertices, and how they reach a px
    const nL = L.reduce((s, l) => s + l.n, 0), pos = new Float64Array(count * 3), keep = new Float64Array(count * nL), plane = new Float64Array(smooth.reduce((s, l) => s + l.n, 1) * 3);
    let shaded = 0;
    aim(targets.map((q) => q.t.data), Z, W, plane);

    /** a triangle; p: its last corner, whose flat values hold @param {number} a @param {number} b @param {number} c @param {number} p */
    const triangle = (a, b, c, p) => {
      let ax = pos[a * 3], ay = pos[a * 3 + 1], bx = pos[b * 3], by = pos[b * 3 + 1], cx = pos[c * 3], cy = pos[c * 3 + 1];
      const det = (bx - ax) * (cy - ay) - (cx - ax) * (by - ay);
      if (det === 0 || det !== det) return;
      // flat values from the last corner; planes of the smooth ones and of the depth
      const fit = (/** @type {number} */ k, /** @type {number} */ va, /** @type {number} */ vb, /** @type {number} */ vc) => {
        const g = (((vb - va) * (cy - ay) - (vc - va) * (by - ay)) / det) * EDGE, h = (((vc - va) * (bx - ax) - (vb - va) * (cx - ax)) / det) * EDGE;
        plane[k] = va - (g * ax + h * ay) / EDGE; plane[k + 1] = g; plane[k + 2] = h;
      };
      fit(0, pos[a * 3 + 2], pos[b * 3 + 2], pos[c * 3 + 2]);
      for (let l = 0, k = 0, s = 3; l < L.length; l++) {
        const { float, to, n: m, flat } = L[l];
        for (let q = 0; q < m; q++, k++) if (flat) { if (float) sF[to + q] = keep[p * nL + k]; else sI[to + q] = keep[p * nL + k]; } else { fit(s, keep[a * nL + k], keep[b * nL + k], keep[c * nL + k]); s += 3; }
      }
      // corners from the top row down, then the two edges a row lies between
      if (by < ay) { let t = ax; ax = bx; bx = t; t = ay; ay = by; by = t; }
      if (cy < ay) { let t = ax; ax = cx; cx = t; t = ay; ay = cy; cy = t; }
      if (cy < by) { let t = bx; bx = cx; cx = t; t = by; by = cy; cy = t; }
      for (let y = Math.max(y0, Math.ceil(ay / EDGE - 0.5)), end = Math.min(y1, Math.ceil(cy / EDGE - 0.5)); y < end; y++) {
        const Y = y * EDGE + EDGE / 2, e = ax + ((Y - ay) * (cx - ax)) / (cy - ay), f = Y < by ? ax + ((Y - ay) * (bx - ax)) / (by - ay) : bx + ((Y - by) * (cx - bx)) / (cy - by);
        const from = Math.max(x0, Math.ceil((e < f ? e : f) / EDGE - 0.5)), stop = Math.min(x1, Math.ceil((e < f ? f : e) / EDGE - 0.5));
        if (from < stop) { row(y, from, stop); shaded += stop - from; }
      }
    };

    for (let i = 0; i < n; i++) {
      for (const f of feeds) if (f.div > 0) feed(f, Math.floor(i / f.div));
      let lx = Infinity, ly = Infinity, hx = -Infinity, hy = -Infinity;
      for (let v = 0; v < count; v++) {
        for (const f of feeds) if (f.div === 0) feed(f, first + v);
        vI[0] = first + v; vI[1] = i;
        vs();
        const w = vF[3], x = Math.round(((vF[0] / w) * 0.5 + 0.5) * vw * EDGE) + vx * EDGE, y = Math.round(((vF[1] / w) * 0.5 + 0.5) * vh * EDGE) + vy * EDGE;
        pos[v * 3] = x; pos[v * 3 + 1] = y; pos[v * 3 + 2] = (vF[2] / w) * 0.5 + 0.5;
        lx = Math.min(lx, x); hx = Math.max(hx, x); ly = Math.min(ly, y); hy = Math.max(hy, y);
        for (let l = 0, k = v * nL; l < L.length; l++) { const q = L[l], s = q.float ? vF : vI; for (let c = 0; c < q.n; c++) keep[k++] = s[q.from + c]; }
      }
      if (!(hx > x0 * EDGE && lx < x1 * EDGE && hy > y0 * EDGE && ly < y1 * EDGE)) continue;
      if (mode === E.TRIANGLES) for (let v = 0; v + 2 < count; v += 3) triangle(v, v + 1, v + 2, v + 2);
      else for (let v = 0; v + 2 < count; v++) triangle(mode === E.TRIANGLE_FAN ? 0 : v, v + 1, v + 2, v + 2);
    }
    this.shaded += shaded;
  }
}
const unit = (/** @type {number} */ v) => (v <= 0 ? 0 : v >= 1 ? 1 : v);

Object.assign(SoftGL.prototype, ENUMS);
// uniform1f … uniform4uiv, uniformMatrix2fv … 4fv
for (let n = 1; n <= 4; n++) for (const t of ['f', 'i', 'ui']) {
  /** @type {any} */ (SoftGL.prototype)[`uniform${n}${t}`] = function (/** @type {any} */ l, /** @type {number[]} */ ...v) { this.put(l, v, n); };
  /** @type {any} */ (SoftGL.prototype)[`uniform${n}${t}v`] = function (/** @type {any} */ l, /** @type {any} */ v, from = 0, len = 0) { this.put(l, from || len ? v.slice(from, len ? from + len : undefined) : v, n); };
}
for (let n = 2; n <= 4; n++) /** @type {any} */ (SoftGL.prototype)[`uniformMatrix${n}fv`] = function (/** @type {any} */ l, /** @type {boolean} */ turned, /** @type {any} */ v) { if (turned) throw new Error('softgl: no transposed matrices'); this.put(l, v, n * n); };

/** @param {{ width?: number, height?: number }} [o] the canvas @returns {WebGL2RenderingContext & SoftGL} */
export const createSoftGL = (o = {}) => /** @type {any} */ (new SoftGL(o.width ?? 1, o.height ?? 1));
