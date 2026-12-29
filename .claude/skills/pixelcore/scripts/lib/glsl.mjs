// @ts-check
// GLSL ES 3.00 → JavaScript: the engine's own shaders, run on the CPU (lib/softgl.mjs draws with what this makes), so a tool
// that has no GPU shows what a shader says and needs no second copy of its rules.
//
//   const sh = compileGlsl(source, 'vertex' | 'fragment')
//   sh.slots                         name → { kind: 'uniform' | 'in' | 'out' | 'global', type, len, mem: 'F' | 'I' | 'T', at, loc, flat }
//   const { load, run } = sh.build(F, I, T)     run() is main() once. Inputs and results lie in F (Float64Array: float) and I
//                                    (Int32Array: int, uint, bool) at the slots' places, textures in T (softgl.mjs Texture).
//                                    load() after T or a texture in it changed. The code is made for the formats and filters
//                                    T holds when build() is called: sh.key(T) names them, another key needs another build.
//                                    build(…, more): code beside it that may call run(), with functions row() and aim() (softgl.mjs)
//   fixed places: F[0..3] gl_Position / gl_FragCoord, F[4] gl_FragDepth, I[0] gl_VertexID, I[1] gl_InstanceID, I[2] 1 = discarded
//
// Vectors are taken apart into numbers, so a px allocates nothing and the JIT sees plain arithmetic; a uint is kept as the int32
// of the same bits; a function that returns a vector, or has out parameters, leaves them in the shared array R; one that takes a
// sampler is made once for every texture it is called with.
// Numbers are doubles, not 32-bit floats: a px that a shader decides by the last bits may fall the other way.
// Not in it: structs, uniform blocks, derivatives (a texture() reads the largest mipmap), arrays as parameters, writes to v[i]
// of a vector with a computed i. Those throw a GlslError that names the line.

/** a shader this cannot run */
export class GlslError extends Error {}

/** what the last call returned: a vector, then the out parameters */
export const R = new Float64Array(64);

/** @typedef {{ base: string, n: number, col?: number, of?: string, dim?: number }} TypeInfo  col: a matrix, its size */
/** @type {Map<string, TypeInfo>} */
export const TYPES = new Map();
const VEC = /** @type {Record<string, string>} */ ({ float: 'vec', int: 'ivec', uint: 'uvec', bool: 'bvec' });
for (const base in VEC) for (let n = 1; n <= 4; n++) TYPES.set(n === 1 ? base : VEC[base] + n, { base, n });
for (let n = 2; n <= 4; n++) TYPES.set(`mat${n}`, { base: 'float', n: n * n, col: n });
for (const [s, of, dim] of /** @type {Array<[string, string, number]>} */ ([['sampler2D', 'float', 2], ['isampler2D', 'int', 2], ['usampler2D', 'uint', 2], ['sampler3D', 'float', 3]])) TYPES.set(s, { base: 'sampler', n: 1, of, dim });
const nameOf = (/** @type {string} */ base, /** @type {number} */ n) => (n === 1 ? base : VEC[base] + n);
const info = (/** @type {string} */ t) => /** @type {TypeInfo} */ (TYPES.get(t));

// ---- tokens and the preprocessor ---------------------------------------------------------------------------------

/** @typedef {{ s: string, k: 'n' | 'i' | 'o', l: number, hide?: Set<string> }} Token */
const TOKEN = /\s*(?:(0[xX][\da-fA-F]+[uU]?|(?:\d+\.\d*|\.\d+)(?:[eE][+-]?\d+)?[fF]?|\d+[eE][+-]?\d+[fF]?|\d+[uU]?)|([A-Za-z_]\w*)|(<<=|>>=|\+\+|--|[<>=!]=|&&|\|\||\^\^|[-+*/%&|^]=|<<|>>|[-+*/%<>=!~&|^?:;,.(){}[\]]))/y;

/** @param {string} s @param {number} l @param {Token[]} out */
function tokens(s, l, out) {
  TOKEN.lastIndex = 0;
  for (let at = 0; at < s.length;) {
    const m = TOKEN.exec(s);
    if (!m) { if (/^\s*$/.test(s.slice(at))) return; throw new GlslError(`line ${l}: cannot read "${s.slice(at).trim().slice(0, 20)}"`); }
    at = TOKEN.lastIndex;
    out.push({ s: m[1] ?? m[2] ?? m[3], k: m[1] ? 'n' : m[2] ? 'i' : 'o', l });
  }
}

/** @typedef {{ args: string[] | null, body: Token[] }} Macro */
/** Macros replaced, each at most once in what it leaves behind. @param {Token[]} list @param {Map<string, Macro>} macros @returns {Token[]} */
function expand(list, macros) {
  /** @type {Token[]} */ const out = [];
  for (let i = 0; i < list.length; i++) {
    const t = list[i], m = t.k === 'i' && !t.hide?.has(t.s) ? macros.get(t.s) : undefined;
    if (!m || (m.args && list[i + 1]?.s !== '(')) { out.push(t); continue; }
    const hide = new Set(t.hide).add(t.s);
    let body = m.body;
    if (m.args) {
      /** @type {Token[][]} */ const args = [[]];
      let depth = 1;
      for (i += 2; ; i++) {
        const a = list[i];
        if (!a) throw new GlslError(`line ${t.l}: ${t.s}(...) is not closed`);
        if (a.s === ')' && --depth === 0) break;
        if (a.s === '(') depth++;
        if (a.s === ',' && depth === 1) args.push([]); else args[args.length - 1].push(a);
      }
      const names = m.args;
      body = body.flatMap((b) => { const k = b.k === 'i' ? names.indexOf(b.s) : -1; return k < 0 ? [b] : expand(args[k] ?? [], macros); });
    }
    out.push(...expand(body.map((b) => ({ ...b, l: t.l, hide: b.hide ? new Set([...hide, ...b.hide]) : hide })), macros));
  }
  return out;
}

/** @param {string} src @returns {Token[]} */
function preprocess(src) {
  const lines = src.replace(/\/\*[\s\S]*?\*\/|\/\/[^\n]*/g, (m) => m.replace(/[^\n]/g, ' ')).split('\n');
  /** @type {Map<string, Macro>} */ const macros = new Map();
  /** @type {Array<{ on: boolean, done: boolean }>} */ const ifs = [];
  /** @type {Token[]} */ const out = [];
  /** @type {Token[]} */ let run = [];
  const live = () => ifs.every((q) => q.on);
  const flush = () => { for (const t of expand(run, macros)) out.push(t); run = []; };
  const truth = (/** @type {string} */ s, /** @type {number} */ l) => {
    /** @type {Token[]} */ const list = [];
    tokens(s.replace(/\bdefined\s*(?:\(\s*(\w+)\s*\)|(\w+))/g, (_, a, b) => (macros.has(a ?? b) ? '1' : '0')), l, list);
    return !!Function(`return (${expand(list, macros).map((t) => (t.k === 'i' ? '0' : t.s)).join(' ')})`)();
  };
  for (let i = 0; i < lines.length; i++) {
    let s = lines[i];
    const l = i + 1;
    while (s.endsWith('\\') && i + 1 < lines.length) s = s.slice(0, -1) + lines[++i];
    const m = /^\s*#\s*(\w*)\s*(.*?)\s*$/.exec(s);
    if (!m) { if (live()) tokens(s, l, run); continue; }
    const [, word, rest] = m, top = ifs[ifs.length - 1];
    if (word === 'if' || word === 'ifdef' || word === 'ifndef') { const on = live() && (word === 'if' ? truth(rest, l) : macros.has(rest) === (word === 'ifdef')); ifs.push({ on, done: on }); }
    else if (word === 'elif') { top.on = !top.done && ifs.slice(0, -1).every((q) => q.on) && truth(rest, l); top.done ||= top.on; }
    else if (word === 'else') { top.on = !top.done; top.done = true; }
    else if (word === 'endif') ifs.pop();
    else if (!live()) continue;
    else if (word === 'define') {
      const d = /** @type {RegExpExecArray} */ (/^(\w+)(?:\(([^)]*)\))?\s*(.*)$/.exec(rest));
      /** @type {Token[]} */ const body = [];
      flush(); tokens(d[3], l, body);
      macros.set(d[1], { args: d[2] === undefined ? null : d[2].split(',').map((q) => q.trim()).filter(Boolean), body });
    } else if (word === 'undef') { flush(); macros.delete(rest); }
    else if (word === 'error') throw new GlslError(`line ${l}: #error ${rest}`);
  }
  flush();
  return out;
}

// ---- values ------------------------------------------------------------------------------------------------------

/**
 * A value: `c` holds one JavaScript expression a component, free of side effects. `ref`: what to write to, where it can be
 * assigned (b01: as 0 / 1). `len`: an array: `mem` its storage, `at` where it starts.
 * @typedef {{ t: string, c: string[], ref?: string[], b01?: boolean, len?: number, mem?: string, at?: string, items?: Val[] }} Val
 * @typedef {{ kind: 'uniform' | 'in' | 'out' | 'global', type: string, len: number, mem: 'F' | 'I' | 'T', at: number, loc: number, flat: boolean }} Slot
 * @typedef {{ js: string, ret: string, params: Array<{ t: string, dir: string, name: string }>, dis: boolean, made: boolean, cache: Map<string, any>, tops: string[], outs: Val[], body?: number }} Fn
 *   body: a function that takes a sampler: where its body starts in the tokens
 */

/** an expression that costs nothing to repeat */
const cheap = (/** @type {string} */ s) => /^(?:[\w$]+|\d[\w.+-]*|\(-[\d.][\w.+-]*\))$/.test(s);
const number = (/** @type {number} */ v) => (v < 0 || Object.is(v, -0) ? `(${Object.is(v, -0) ? '-0' : v})` : String(v));
/** a constant expression worked out, anything else as it is @param {string} e */
const fold = (e) => (!cheap(e) && /^[\d\s.+\-*/%()|&^<>~]+(?:e[+-]?\d+)?[\d\s.+\-*/%()|&^<>~]*$/.test(e) ? number(Function(`return ${e}`)()) : e);
const PREC = /** @type {Record<string, number>} */ ({ '*': 11, '/': 11, '%': 11, '+': 10, '-': 10, '<<': 9, '>>': 9, '<': 8, '>': 8, '<=': 8, '>=': 8, '==': 7, '!=': 7, '&': 6, '^': 5, '|': 4, '&&': 3, '^^': 2, '||': 1 });
const SWIZZLE = ['xyzw', 'rgba', 'stpq'];

/** One component of a binary operator. @param {string} op @param {string} base @param {string} a @param {string} b @returns {string} */
function op2(op, base, a, b) {
  if (op === '==' || op === '!=') return `(${a} ${op}= ${b})`;
  if (op === '<' || op === '>' || op === '<=' || op === '>=') return base === 'uint' ? `(${a} >>> 0 ${op} ${b} >>> 0)` : `(${a} ${op} ${b})`;
  if (base === 'float') return `(${a} ${op} ${b})`;
  if (op === '*') return `Math.imul(${a}, ${b})`;
  if (op === '+' || op === '-') return `(${a} ${op} ${b} | 0)`;
  if (op === '/' || op === '%') return base === 'uint' ? `((${a} >>> 0) ${op} (${b} >>> 0) | 0)` : op === '/' ? `(${a} / ${b} | 0)` : `(${a} % ${b})`;
  if (op === '>>') return base === 'uint' ? `(${a} >>> ${b} | 0)` : `(${a} >> ${b})`;
  return `(${a} ${op} ${b})`;
}
/** A component made another type. @param {string} from @param {string} to @param {string} e @returns {string} */
function cast(from, to, e) {
  if (from === to) return e;
  if (to === 'bool') return `(${e} !== 0)`;
  if (from === 'bool') return `(${e} ? 1 : 0)`;
  if (to === 'float') return from === 'uint' ? `(${e} >>> 0)` : e;
  return from === 'float' ? (to === 'uint' ? `(${e} >>> 0 | 0)` : `(${e} | 0)`) : e;
}
/** What a number of F, I or R is as a value of a type. @param {string} base @param {string} e @param {boolean} [raw] from I */
const load = (base, e, raw) => (base === 'float' ? e : base === 'bool' ? `(${e} !== 0)` : raw ? e : `(${e} | 0)`);

const BIT_F = new Float32Array(1), BIT_I = new Int32Array(BIT_F.buffer);
/** what the made code calls */
const HELP = {
  even: (/** @type {number} */ v) => { const f = Math.floor(v), d = v - f; return d < 0.5 ? f : d > 0.5 ? f + 1 : f % 2 === 0 ? f : f + 1; },
  bits: (/** @type {number} */ v) => { BIT_F[0] = v; return BIT_I[0]; },
  unbits: (/** @type {number} */ v) => { BIT_I[0] = v; return BIT_F[0]; },
};
/** @type {Record<string, (...a: string[]) => string>} component by component; an argument used twice is held first */
const EACH = {
  radians: (a) => `(${a} * ${Math.PI / 180})`, degrees: (a) => `(${a} * ${180 / Math.PI})`,
  fract: (a) => `(${a} - Math.floor(${a}))`, round: (a) => `Math.floor(${a} + 0.5)`, roundEven: (a) => `H.even(${a})`, exp2: (a) => `Math.pow(2, ${a})`, inversesqrt: (a) => `(1 / Math.sqrt(${a}))`,
  mod: (a, b) => `(${a} - ${b} * Math.floor(${a} / ${b}))`, pow: (a, b) => `Math.pow(${a}, ${b})`, step: (e, a) => `(${a} < ${e} ? 0 : 1)`,
  clamp: (a, lo, hi) => `Math.min(Math.max(${a}, ${lo}), ${hi})`, min: (a, b) => `Math.min(${a}, ${b})`, max: (a, b) => `Math.max(${a}, ${b})`,
  mix: (a, b, k) => `(${a} * (1 - ${k}) + ${b} * ${k})`,
};
for (const f of ['sin', 'cos', 'tan', 'asin', 'acos', 'sinh', 'cosh', 'tanh', 'asinh', 'acosh', 'atanh', 'exp', 'log', 'log2', 'sqrt', 'floor', 'ceil', 'trunc', 'abs', 'sign']) EACH[f] = (a) => `Math.${f}(${a})`;
const TWICE = new Set(['fract', 'mod', 'mix']);
/** @type {Record<string, string>} */
const COMPARE = { lessThan: '<', lessThanEqual: '<=', greaterThan: '>', greaterThanEqual: '>=', equal: '==', notEqual: '!=' };
const QUALIFIERS = new Set(['const', 'uniform', 'in', 'out', 'inout', 'flat', 'smooth', 'centroid', 'invariant', 'highp', 'mediump', 'lowp']);

// ---- the compiler ------------------------------------------------------------------------------------------------

/**
 * @param {string} src GLSL ES 3.00 @param {'vertex' | 'fragment'} stage
 * @returns {{ slots: Map<string, Slot>, code: string, nF: number, nI: number, nT: number, writesDepth: boolean, discards: boolean, key: (T: any[]) => string,
 *   build: (F: Float64Array, I: Int32Array, T: any[], more?: string) => { load: () => void, run: () => void, row?: any, aim?: any } }}
 */
export function compileGlsl(src, stage) {
  const toks = preprocess(src), END = /** @type {Token} */ ({ s: '<end>', k: 'o', l: toks.length ? toks[toks.length - 1].l : 0 });
  let p = 0, uid = 0, nF = 8, nI = 8, nT = 0, writesDepth = false;
  /** @type {Map<string, Slot>} */ const slots = new Map();
  /** @type {Array<Map<string, Val | Slot>>} */ const scopes = [new Map()];
  /** @type {Map<string, Fn>} */ const fns = new Map();
  /** @type {string[]} the finished code */ const code = [];
  /** @type {string[]} globals set anew for every run */ const fresh = [];
  /** @type {string[]} lines of the block being written */ let out = code;
  /** @type {Fn | null} */ let fn = null;
  /** @type {Array<string>} what `continue` is in each loop round here */ let loops = [];
  /** the functions that read a texture, "sample:0" @type {Set<string>} */ const reads = new Set();

  const cur = () => toks[p] ?? END, at = (/** @type {string} */ s) => cur().s === s;
  /** @returns {never} */
  const fail = (/** @type {string} */ m) => { throw new GlslError(`line ${cur().l}: ${m} (at "${toks.slice(p, p + 6).map((t) => t.s).join(' ')}")`); };
  const next = () => { const t = cur(); p++; return t; };
  const accept = (/** @type {string} */ s) => (at(s) ? (p++, true) : false);
  const expect = (/** @type {string} */ s) => { if (!accept(s)) fail(`"${s}" expected`); };
  const emit = (/** @type {string} */ s) => { out.push(s); };
  const tmp = (/** @type {string} */ e) => { const n = `t${uid++}`; emit(`const ${n} = ${e};`); return n; };
  /** the value with every component cheap to repeat @param {Val} v @returns {Val} */
  const hold = (v) => (v.c.every(cheap) ? v : { t: v.t, c: v.c.map((e) => (cheap(e) ? e : tmp(e))) });
  /** What f writes, apart. @template X @param {() => X} f @returns {[string[], X]} */
  const apart = (f) => { const was = out; out = []; const v = f(), lines = out; out = was; return [lines, v]; };
  const scoped = (/** @type {() => void} */ f) => { scopes.push(new Map()); f(); scopes.pop(); };

  // ---- names
  /** @param {string} name @returns {Val | Slot | undefined} */
  const find = (name) => { for (let i = scopes.length - 1; i >= 0; i--) { const v = scopes[i].get(name); if (v) return v; } return undefined; };
  /** @param {Slot['kind']} kind @param {string} name @param {string} type @param {number} len @param {number} loc @param {boolean} flat @returns {Slot} */
  function slot(kind, name, type, len, loc, flat) {
    const T = info(type), mem = T.base === 'sampler' ? 'T' : T.base === 'float' ? 'F' : 'I', n = T.n * Math.max(1, len);
    const s = /** @type {Slot} */ ({ kind, type, len, mem, loc, flat, at: mem === 'F' ? nF : mem === 'I' ? nI : nT });
    if (mem === 'F') nF += n; else if (mem === 'I') nI += n; else nT += n;
    slots.set(name, s); scopes[0].set(name, s);
    return s;
  }
  /** @param {string} type @param {Slot['mem']} mem @param {number} from @param {number} n */
  const cells = (type, mem, from, n) => Array.from({ length: n }, (_, k) => `${mem}[${from + k}]`);
  /** A slot as a value; what a run cannot change is read once at the head of the function. @param {string} name @param {Slot} s @returns {Val} */
  function readSlot(name, s) {
    const T = info(s.type);
    if (s.mem === 'T') return { t: s.type, c: [String(s.at)] };                  // (a texture's value is its place in T)
    if (s.len) return { t: s.type, c: [], len: s.len, mem: s.mem, at: String(s.at), ref: s.kind === 'out' || s.kind === 'global' ? [] : undefined };
    const raw = cells(s.type, s.mem, s.at, T.n);
    if (s.kind === 'out' || s.kind === 'global') return { t: s.type, c: raw.map((e) => load(T.base, e, true)), ref: raw, b01: T.base === 'bool' };
    if (!fn) return { t: s.type, c: raw.map((e) => load(T.base, e, true)) };
    let v = fn.cache.get(name);
    if (!v) {
      const id = uid++;
      v = { t: s.type, c: raw.map((_, k) => `${name}$${id}${k}`) };
      fn.tops.push(...raw.map((e, k) => `const ${name}$${id}${k} = ${load(T.base, e, true)};`));
      fn.cache.set(name, v);
    }
    return v;
  }
  /** Texture k's array and size, read at the head of the function @param {string} k @returns {{ d: string, w: string, h: string }} */
  function texture(k) {
    const f = /** @type {Fn} */ (fn);
    let v = f.cache.get(`texture ${k}`);
    if (!v) { v = { d: `d${k}$`, w: `w${k}$`, h: `h${k}$` }; f.cache.set(`texture ${k}`, v); f.tops.push(`const d${k}$ = D${k}, w${k}$ = W${k}, h${k}$ = H${k};`); }
    return v;
  }
  const inside = (/** @type {string} */ i, /** @type {string} */ n) => `(${i} < 0 ? 0 : ${i} >= ${n} ? ${n} - 1 : ${i})`;
  /** @param {string} name @param {string} t @returns {Val} a local variable, not yet written */
  const local = (name, t) => { const id = uid++, c = Array.from({ length: info(t).n }, (_, k) => `${name}$${id}${k}`); return { t, c, ref: c }; };

  // ---- expressions
  /** f over the components, single numbers spread. @param {string} name @param {Val[]} a @param {(...c: string[]) => string} f @param {string} [base] @param {boolean} [twice] */
  function each(name, a, f, base, twice) {
    const n = Math.max(...a.map((v) => v.c.length));
    if (a.some((v) => v.c.length !== n && v.c.length !== 1)) fail(`${name}(${a.map((v) => v.t).join(', ')})`);
    const h = a.map((v) => (twice || (n > 1 && v.c.length === 1) ? hold(v) : v));
    return /** @type {Val} */ ({ t: nameOf(base ?? info(a[0].t).base, n), c: Array.from({ length: n }, (_, k) => f(...h.map((v) => v.c[v.c.length === 1 ? 0 : k]))) });
  }
  const sum = (/** @type {string[]} */ c) => (c.length === 1 ? c[0] : `(${c.join(' + ')})`);
  const dot = (/** @type {Val} */ a, /** @type {Val} */ b) => sum(a.c.map((e, k) => `${e} * ${b.c[k]}`));

  /** @param {string} op @param {Val} a @param {Val} b @returns {Val} */
  function binary(op, a, b) {
    const A = info(a.t), B = info(b.t);
    if (!A || !B || a.len || b.len) fail(`${a.t} ${op} ${b.t}`);
    if (op === '&&' || op === '||') return { t: 'bool', c: [`(${a.c[0]} ${op} ${b.c[0]})`] };
    if (op === '^^') return { t: 'bool', c: [`(${a.c[0]} !== ${b.c[0]})`] };
    if (A.base !== B.base && op !== '<<' && op !== '>>') fail(`${a.t} ${op} ${b.t}`);
    if (op === '==' || op === '!=') { const c = a.c.map((e, k) => op2(op, A.base, e, b.c[k])); return { t: 'bool', c: [c.length === 1 ? c[0] : `(${c.join(op === '==' ? ' && ' : ' || ')})`] }; }
    if (op === '*' && (A.col || B.col) && A.n > 1 && B.n > 1) {                  // columns first
      const m = /** @type {number} */ (A.col ?? B.col), x = hold(a), y = hold(b), cell = (/** @type {Val} */ v, /** @type {number} */ r, /** @type {number} */ c) => v.c[c * m + r];
      const line = (/** @type {number} */ r, /** @type {number} */ c) => sum(Array.from({ length: m }, (_, k) => `${A.col ? cell(x, r, k) : x.c[k]} * ${B.col ? cell(y, k, c) : y.c[k]}`));
      return A.col && B.col ? { t: a.t, c: Array.from({ length: m * m }, (_, i) => line(i % m, (i / m) | 0)) } : { t: nameOf('float', m), c: Array.from({ length: m }, (_, i) => line(i, i)) };
    }
    const v = each(op, [a, b], (x, y) => op2(op, A.base, x, y), op === '<' || op === '>' || op === '<=' || op === '>=' ? 'bool' : A.base);
    return A.col || B.col ? { t: A.col ? a.t : b.t, c: v.c } : v;
  }

  /** T(args) @param {string} T @param {Val[]} args @returns {Val} */
  function construct(T, args) {
    const t = info(T);
    if (t.col) {
      const n = t.col, one = args.length === 1 ? hold(args[0]) : null, m = one ? info(one.t).col : 0;
      if (one && one.c.length === 1) return { t: T, c: Array.from({ length: t.n }, (_, i) => (i % (n + 1) === 0 ? one.c[0] : '0')) };
      // out of another matrix: the columns and rows both have, and the identity round them
      if (one && m) return { t: T, c: Array.from({ length: t.n }, (_, i) => { const c = (i / n) | 0, r = i % n; return c < m && r < m ? one.c[c * m + r] : c === r ? '1' : '0'; }) };
    }
    const c = args.flatMap((a) => a.c.map((e) => cast(info(a.t).base, t.base, e)));
    if (t.n === 1) return { t: T, c: [c[0]] };
    if (c.length === 1) { const e = hold({ t: t.base, c }).c[0]; return { t: T, c: Array(t.n).fill(e) }; }
    if (c.length < t.n) fail(`${T} from ${c.length} numbers`);
    return { t: T, c: c.slice(0, t.n) };
  }

  /** @param {Val} v @param {Val} i @returns {Val} v[i] */
  function index(v, i) {
    const k = fold(i.c[0]), T = info(v.t), fixed = /^\d+$/.test(k);
    if (v.len) {
      const j = cheap(k) ? k : tmp(k), raw = Array.from({ length: T.n }, (_, q) => `${v.mem}[${fixed ? +(/** @type {string} */ (v.at)) + +k * T.n + q : `${v.at} + ${T.n === 1 ? j : `${j} * ${T.n}`}${q ? ` + ${q}` : ''}`}]`);
      return { t: v.t, c: raw.map((e) => load(T.base, e, v.mem !== 'F')), ref: v.ref && raw, b01: T.base === 'bool' };
    }
    const n = T.col ?? 1, m = T.n / n, t = nameOf(T.base, n);
    if (fixed) return { t, c: v.c.slice(+k * n, +k * n + n), ref: v.ref?.slice(+k * n, +k * n + n), b01: v.b01 };
    const h = hold(v), j = cheap(k) ? k : tmp(k);
    return { t, c: Array.from({ length: n }, (_, q) => Array.from({ length: m }, (_x, r) => (r === m - 1 ? h.c[r * n + q] : `${j} === ${r} ? ${h.c[r * n + q]} : `)).join('')).map((e) => `(${e})`) };
  }

  /** @param {string} name @param {Val[]} a @returns {Val | null} null: no such built-in */
  function builtin(name, a) {
    const base = a.length ? info(a[0].t)?.base : '';
    if (name === 'atan') return each(name, a, a.length === 2 ? (y, x) => `Math.atan2(${y}, ${x})` : (x) => `Math.atan(${x})`);
    if (name === 'mix' && info(a[2].t).base === 'bool') return each(name, [a[0], a[1], hold(a[2])], (x, y, k) => `(${k} ? ${y} : ${x})`);
    if (base === 'uint' && (name === 'min' || name === 'max' || name === 'clamp')) return each(name, a, (x, y, z) => `(${EACH[name](`${x} >>> 0`, `${y} >>> 0`, `${z} >>> 0`)} | 0)`);
    if (EACH[name]) return each(name, a, EACH[name], undefined, TWICE.has(name));
    if (COMPARE[name]) return each(name, a, (x, y) => op2(COMPARE[name], base, x, y), 'bool');
    switch (name) {
      case 'any': return { t: 'bool', c: [`(${a[0].c.join(' || ')})`] };
      case 'all': return { t: 'bool', c: [`(${a[0].c.join(' && ')})`] };
      case 'not': return each(name, a, (x) => `!${x}`);
      case 'isnan': return each(name, a, (x) => `Number.isNaN(${x})`, 'bool');
      case 'isinf': return each(name, a, (x) => `(Math.abs(${x}) === Infinity)`, 'bool');
      case 'floatBitsToInt': case 'floatBitsToUint': return each(name, a, (x) => `H.bits(${x})`, name === 'floatBitsToInt' ? 'int' : 'uint');
      case 'intBitsToFloat': case 'uintBitsToFloat': return each(name, a, (x) => `H.unbits(${x})`, 'float');
      case 'dot': return { t: 'float', c: [dot(hold(a[0]), hold(a[1]))] };
      case 'length': { const v = hold(a[0]); return { t: 'float', c: [v.c.length === 1 ? `Math.abs(${v.c[0]})` : `Math.sqrt${dot(v, v)}`] }; }
      case 'distance': return builtin('length', [binary('-', a[0], a[1])]);
      case 'normalize': { const v = hold(a[0]), k = tmp(`1 / Math.sqrt(${dot(v, v)})`); return { t: a[0].t, c: v.c.map((e) => `(${e} * ${k})`) }; }
      case 'cross': { const [x, y] = [hold(a[0]).c, hold(a[1]).c]; return { t: 'vec3', c: [[1, 2], [2, 0], [0, 1]].map(([i, j]) => `(${x[i]} * ${y[j]} - ${x[j]} * ${y[i]})`) }; }
      case 'reflect': { const [i, n] = [hold(a[0]), hold(a[1])], k = tmp(`2 * ${dot(n, i)}`); return { t: i.t, c: i.c.map((e, q) => `(${e} - ${k} * ${n.c[q]})`) }; }
      case 'smoothstep': {
        const n = a[2].c.length, h = a.map((v) => (n > 1 ? hold(v) : v)), pick = (/** @type {Val} */ v, /** @type {number} */ k) => v.c[v.c.length === 1 ? 0 : k];
        const e0 = hold(h[0]);
        return { t: a[2].t, c: Array.from({ length: n }, (_, k) => { const t = tmp(`Math.min(Math.max((${pick(h[2], k)} - ${pick(e0, k)}) / (${pick(h[1], k)} - ${pick(e0, k)}), 0), 1)`); return `(${t} * ${t} * (3 - 2 * ${t}))`; }) };
      }
      case 'transpose': { const m = /** @type {number} */ (info(a[0].t).col), v = hold(a[0]); return { t: a[0].t, c: v.c.map((_, i) => v.c[(i % m) * m + ((i / m) | 0)]) }; }
      case 'textureSize': {
        const k = a[0].c[0], { w, h } = texture(k), l = fold(a[1].c[0]);
        if (info(a[0].t).dim === 3) return { t: 'ivec3', c: [w, h, `T[${k}].d`] };
        return { t: 'ivec2', c: l === '0' ? [w, h] : [w, h].map((e) => `Math.max(1, ${e} >> ${l})`) };
      }
      case 'texelFetch': case 'texture': case 'textureLod': {
        const k = a[0].c[0], T = info(a[0].t), of = /** @type {string} */ (T.of), lod = a[2] ? fold(a[2].c[0]) : '0', t = nameOf(of, 4), q = hold(a[1]).c;
        if (name === 'texelFetch' && lod === '0') {
          const { w, h } = texture(k), row = T.dim === 3 ? `(${inside(q[2], `T[${k}].d`)} * ${h} + ${inside(q[1], h)})` : inside(q[1], h), i = tmp(`(${row} * ${w} + ${inside(q[0], w)}) * «${k}:n»`);
          return { t, c: [0, 1, 2, 3].map((c) => `«${k}:${c}:${i}»${of === 'float' ? '' : ' | 0'}`).map((e) => (of === 'float' ? e : `(${e})`)) };
        }
        if (T.dim === 3) fail('a 3D texture can only be read with texelFetch(…, 0)');
        const by = lod === '0' ? 'sample' : name === 'texelFetch' ? 'fetch' : 'level';
        reads.add(`${by}:${k}`); emit(`${by}${k}(${q.join(', ')}${lod === '0' ? '' : `, ${lod}`});`);
        return { t, c: [0, 1, 2, 3].map((c) => tmp(load(of, `R[${c}]`))) };
      }
      default: return null;
    }
  }

  /** @param {string} name @param {Val[]} a @returns {Val} */
  function call(name, a) {
    const g = fns.get(`${name}(${a.map((v) => v.t).join()})`);
    if (!g) return builtin(name, a) ?? fail(`no function ${name}(${a.map((v) => v.t).join(', ')}) here`);
    const f = g.body === undefined ? g : made(name, g, a);
    const n = f.ret === 'void' ? 0 : info(f.ret).n, line = `${f.js}(${a.flatMap((v, i) => (f.params[i].dir === 'out' || info(v.t).base === 'sampler' ? [] : v.c)).join(', ')})`;
    /** @type {string[]} */ let c = [];
    if (n === 1) c = [tmp(line)]; else emit(`${line};`);
    let k = n > 1 ? n : 0;
    if (n > 1) c = Array.from({ length: n }, (_, i) => tmp(load(info(f.ret).base, `R[${i}]`)));
    a.forEach((v, i) => {
      if (f.params[i].dir === 'in') return;
      if (!v.ref) fail(`${name}: argument ${i + 1} cannot be written`);
      store(v, v.c.map(() => load(info(v.t).base, `R[${k++}]`)));
    });
    if (fn && (f.dis || !f.made)) { fn.dis = true; emit(`if (I[2] !== 0) return${gone(fn)};`); }   // the call may have discarded the px
    return { t: f.ret, c };
  }
  /** The function g for the textures it is called with. @param {string} name @param {Fn} g @param {Val[]} a @returns {Fn} */
  function made(name, g, a) {
    const key = `${name}(${g.params.map((q) => q.t).join()}) ${a.map((v) => (info(v.t).base === 'sampler' ? v.c[0] : '')).join()}`;
    let f = fns.get(key);
    if (!f) {
      f = { ...g, js: `${name}$${uid++}`, cache: new Map(), tops: [], outs: [], body: undefined };
      fns.set(key, f);
      const was = { p, fn, loops, scopes: scopes.splice(1) };
      p = /** @type {number} */ (g.body);
      write(f, a);
      ({ p, fn, loops } = was); scopes.push(...was.scopes);
    }
    return f;
  }
  /** what a function returns for a px that is gone @param {Fn} f */
  const gone = (f) => (f.ret !== 'void' && info(f.ret).n === 1 ? ' 0' : '');

  /** @param {Val} v @param {string[]} c */
  function store(v, c) {
    const to = /** @type {string[]} */ (v.ref);
    // (a component written may be one the next ones still read)
    if (to.length > 1 && c.some((e, i) => to.some((n, j) => j < i && e.includes(n)))) c = c.map(tmp);
    to.forEach((n, i) => emit(`${n} = ${v.b01 ? `${c[i]} ? 1 : 0` : c[i]};`));
  }
  /** @param {Val} v @param {string} op '+' … or '' @param {Val} r @returns {Val} */
  function assign(v, op, r) {
    if (!v.ref || v.len) fail('this cannot be assigned');
    const w = op ? binary(op, v, r) : r;
    if (w.t !== v.t) fail(`${v.t} = ${w.t}`);
    store(v, w.c);
    return v;
  }

  /** @returns {Val} */
  function primary() {
    const t = next();
    if (t.k === 'n') {
      const u = /[uU]$/.test(t.s), hex = /^0[xX]/.test(t.s), v = Number(hex ? t.s.replace(/[uU]$/, '') : t.s.replace(/[uUfF]$/, ''));
      return !hex && /[.eE]/.test(t.s) ? { t: 'float', c: [number(v)] } : { t: u ? 'uint' : 'int', c: [number(v | 0)] };
    }
    if (t.s === '(') { const v = expr(); expect(')'); return v; }
    if (t.k !== 'i') { p--; fail('a value expected'); }
    if (t.s === 'true' || t.s === 'false') return { t: 'bool', c: [t.s] };
    if (TYPES.has(t.s)) {
      if (accept('[')) {                                                        // T[n](…)
        if (!at(']')) constInt();
        expect(']'); expect('(');
        const items = args();
        return { t: t.s, c: [], len: items.length, items };
      }
      expect('(');
      return construct(t.s, args());
    }
    if (accept('(')) return call(t.s, args());
    const v = find(t.s);
    if (!v) { p--; fail(`no variable ${t.s}`); }
    if (t.s === 'gl_FragDepth') writesDepth = true;
    return 'kind' in /** @type {any} */ (v) ? readSlot(t.s, /** @type {Slot} */ (v)) : /** @type {Val} */ (v);
  }
  /** the arguments up to ")" @returns {Val[]} */
  function args() {
    /** @type {Val[]} */ const a = [];
    if (at('void')) next();
    while (!accept(')')) { a.push(assignment()); if (!at(')')) expect(','); }
    return a;
  }
  /** @returns {Val} */
  function postfix() {
    let v = primary();
    for (;;) {
      if (accept('.')) {
        const s = next().s;
        if (s === 'length') { expect('('); expect(')'); v = { t: 'int', c: [String(v.len ?? v.c.length)] }; continue; }
        const set = SWIZZLE.find((q) => q.includes(s[0])) ?? '', k = Array.from(s, (q) => set.indexOf(q));
        if (v.len || k.some((q) => q < 0 || q >= v.c.length)) { p--; fail(`${v.t}.${s}`); }
        const w = new Set(k).size < k.length ? hold(v) : v, r = v.ref;
        v = { t: nameOf(info(v.t).base, k.length), c: k.map((q) => w.c[q]), ref: r && k.map((q) => r[q]), b01: v.b01 };
      } else if (accept('[')) { const i = expr(); expect(']'); v = index(v, i); }
      else if (at('++') || at('--')) { const op = next().s[0], was = { t: v.t, c: v.c.map(tmp) }; assign(v, op, one(v)); v = was; }
      else return v;
    }
  }
  /** @param {Val} v @returns {Val} */
  const one = (v) => ({ t: info(v.t).base, c: ['1'] });
  /** @returns {Val} */
  function unary() {
    if (accept('+')) return unary();
    if (accept('-')) { const v = unary(), b = info(v.t).base; return { t: v.t, c: v.c.map((e) => (/^[\d.]/.test(e) && cheap(e) ? `(-${e})` : b === 'float' ? `(-${e})` : `(-${e} | 0)`)) }; }
    if (accept('!')) return { t: 'bool', c: [`!${unary().c[0]}`] };
    if (accept('~')) { const v = unary(); return { t: v.t, c: v.c.map((e) => `(~${e})`) }; }
    if (at('++') || at('--')) { const op = next().s[0], v = unary(); return assign(v, op, one(v)); }
    return postfix();
  }
  /** @param {number} least @returns {Val} */
  function operators(least) {
    let a = unary();
    for (;;) {
      const op = cur().s, k = cur().k === 'o' ? PREC[op] : 0;
      if (!k || k < least) return a;
      next();
      if (op === '&&' || op === '||') {                                         // the right side only runs when it is asked for
        const [lines, b] = apart(() => operators(k + 1));
        if (!lines.length) { a = binary(op, a, b); continue; }
        const n = `t${uid++}`;
        emit(`let ${n} = ${a.c[0]};`); emit(`if (${op === '&&' ? n : `!${n}`}) {`); out.push(...lines); emit(`${n} = ${b.c[0]}; }`);
        a = { t: 'bool', c: [n] };
      } else a = binary(op, a, operators(k + 1));
    }
  }
  /** @returns {Val} */
  function ternary() {
    const q = operators(1);
    if (!accept('?')) return q;
    const [la, a] = apart(assignment);
    expect(':');
    const [lb, b] = apart(assignment);
    if (a.t !== b.t || a.len) fail(`? ${a.t} : ${b.t}`);
    const k = a.c.length > 1 || la.length || lb.length ? hold(q).c[0] : q.c[0];
    if (!la.length && !lb.length) return { t: a.t, c: a.c.map((e, i) => `(${k} ? ${e} : ${b.c[i]})`) };
    const n = a.c.map(() => `t${uid++}`);
    emit(`let ${n.join(', ')};`);
    emit(`if (${k}) {`); out.push(...la); a.c.forEach((e, i) => emit(`${n[i]} = ${e};`));
    emit('} else {'); out.push(...lb); b.c.forEach((e, i) => emit(`${n[i]} = ${e};`)); emit('}');
    return { t: a.t, c: n };
  }
  /** @returns {Val} */
  function assignment() {
    const v = ternary(), op = cur().s;
    if (cur().k !== 'o' || !/^(?:<<|>>|[-+*/%&|^])?=$/.test(op)) return v;
    next();
    const r = assignment();
    return assign(v, op.slice(0, -1), r);
  }
  /** @returns {Val} */
  function expr() { let v = assignment(); while (accept(',')) v = assignment(); return v; }
  /** @returns {number} */
  function constInt() { const v = fold(ternary().c[0]); if (!/^\d+$/.test(v)) fail('a constant whole number expected'); return +v; }

  // ---- statements
  /** the qualifiers before a type @returns {{ words: Set<string>, loc: number }} */
  function qualifiers() {
    const words = new Set();
    let loc = -1;
    for (;;) {
      if (accept('layout')) { expect('('); do { const w = next().s; if (accept('=')) { const n = constInt(); if (w === 'location') loc = n; } } while (accept(',')); expect(')'); }
      else if (QUALIFIERS.has(cur().s)) words.add(next().s);
      else return { words, loc };
    }
  }
  /** `precision highp float;`, its first word just read: nothing to do here */
  const precision = () => { next(); next(); expect(';'); };
  const typeWord = () => { const t = next().s; if (!TYPES.has(t)) { p--; fail(`${t === 'struct' ? 'structs are' : `"${t}" is`} not in the CPU's GLSL`); } return t; };
  /** what follows a type: names, sizes, initial values @param {string} t @param {{ words: Set<string>, loc: number }} q */
  function variables(t, q) {
    let len = 0;
    if (accept('[')) { len = at(']') ? -1 : constInt(); expect(']'); }
    do {
      const name = next().s;
      let n = len;
      if (accept('[')) { n = at(']') ? -1 : constInt(); expect(']'); }
      const init = accept('=') ? assignment() : null, scope = scopes[scopes.length - 1], T = info(t);
      if (init && (init.t !== t || !!init.len !== !!n)) fail(`${t}${n ? '[]' : ''} ${name} = ${init.t}${init.len ? '[]' : ''}`);
      if (n) {
        if (n < 0) n = init?.len ?? fail(`${name}[] has no size`);
        if (init && init.len !== n) fail(`${t} ${name}[${n}] = ${init.t}[${init.len}]`);
        if (!fn && !q.words.has('const')) {
          const s = slot(q.words.has('uniform') ? 'uniform' : q.words.has('in') ? 'in' : q.words.has('out') ? 'out' : 'global', name, t, n, q.loc, q.words.has('flat'));
          if (init) for (let i = 0; i < n; i++) { const v = init.items ? init.items[i] : index(init, { t: 'int', c: [String(i)] }); cells(t, s.mem, s.at + i * T.n, T.n).forEach((e, k) => fresh.push(`${e} = ${T.base === 'bool' ? `${v.c[k]} ? 1 : 0` : v.c[k]};`)); }
          continue;
        }
        const mem = `a${uid++}`;                                                // (GLSL has no recursion: one store a declaration will do)
        code.push(`const ${mem} = new ${T.base === 'float' ? 'Float64Array' : 'Int32Array'}(${n * T.n});`);
        const v = /** @type {Val} */ ({ t, c: [], len: n, mem, at: '0', ref: [] });
        scope.set(name, v);
        if (init) for (let i = 0; i < n; i++) { const to = index(v, { t: 'int', c: [String(i)] }); store(to, init.items ? init.items[i].c : index(init, { t: 'int', c: [String(i)] }).c); }
        continue;
      }
      if (T.base === 'sampler' || (!fn && !q.words.has('const'))) {
        const s = slot(q.words.has('uniform') ? 'uniform' : q.words.has('in') ? 'in' : q.words.has('out') ? 'out' : 'global', name, t, 0, q.loc, q.words.has('flat') || T.base !== 'float');
        if (s.kind === 'global') { const raw = cells(t, s.mem, s.at, T.n); raw.forEach((e, k) => fresh.push(`${e} = ${init ? (T.base === 'bool' ? `${init.c[k]} ? 1 : 0` : init.c[k]) : 0};`)); }
        continue;
      }
      if (init && q.words.has('const')) {
        const c = init.c.map(fold);
        if (c.every(cheap)) { scope.set(name, { t, c }); continue; }
      }
      const v = local(name, t);
      emit(`${q.words.has('const') ? 'const' : 'let'} ${v.c.map((e, k) => `${e} = ${init ? init.c[k] : T.base === 'bool' ? 'false' : '0'}`).join(', ')};`);
      scope.set(name, q.words.has('const') ? { t, c: v.c } : v);
    } while (accept(','));
    expect(';');
  }
  const body = () => { const [lines] = apart(() => scoped(statement)); emit('{'); out.push(...lines); emit('}'); };
  /** the body of a loop; `again`: what `continue` is in it @param {string} again */
  const looped = (again) => { loops.push(again); body(); loops.pop(); };

  /** @param {string[]} head lines that work out the test @param {string} test @param {string[]} tail what runs between the body and the test */
  function loop(head, test, tail) {
    tail = tail.filter((s) => { const m = /^const (t\d+) = [\w$]+;$/.exec(s); return !m || tail.some((q) => q !== s && new RegExp(`\\b${m[1]}\\b`).test(q)); });   // (the old value of i++, not asked for)
    if (!head.length && tail.every((s) => /^(?!const |let )[^={;]+ = [^;{]*;$/.test(s))) {
      emit(`for (; ${test}; ${tail.map((s) => s.slice(0, -1)).join(', ')})`);
      looped('continue;');
      return;
    }
    const again = `L${uid++}`;
    emit('for (;;) {'); out.push(...head); emit(`if (!(${test})) break;`); emit(`${again}:`);
    looped(`break ${again};`);
    out.push(...tail); emit('}');
  }

  function statement() {
    const t = cur();
    if (accept(';')) return;
    if (accept('{')) { emit('{'); scoped(() => { while (!accept('}')) { if (cur() === END) fail('"}" expected'); statement(); } }); emit('}'); return; }
    if (accept('if')) {
      expect('('); const c = expr().c[0]; expect(')');
      emit(`if (${c})`); body();
      if (accept('else')) { emit('else'); body(); }
      return;
    }
    if (accept('for')) {
      expect('(');
      emit('{');
      scoped(() => {
        if (!accept(';')) statement();
        const [head, test] = apart(() => (at(';') ? 'true' : expr().c[0]));
        expect(';');
        const [tail] = apart(() => { if (!at(')')) expr(); });
        expect(')');
        loop(head, test, tail);
      });
      emit('}');
      return;
    }
    if (accept('while')) { expect('('); const [head, test] = apart(() => expr().c[0]); expect(')'); loop(head, test, []); return; }
    if (accept('do')) {
      const again = `L${uid++}`;
      emit(`for (;;) { ${again}:`); looped(`break ${again};`);
      expect('while'); expect('('); const c = expr().c[0]; expect(')'); expect(';');
      emit(`if (!(${c})) break; }`);
      return;
    }
    if (accept('switch')) {
      expect('('); const v = expr().c[0]; expect(')'); expect('{');
      emit(`switch (${v}) {`);
      scoped(() => { while (!accept('}')) { if (accept('case')) { emit(`case ${fold(ternary().c[0])}:`); expect(':'); } else if (accept('default')) { emit('default:'); expect(':'); } else statement(); } });
      emit('}');
      return;
    }
    const f = /** @type {Fn} */ (fn);
    if (accept('return')) {
      if (!at(';')) {
        const v = expr(), n = v.c.length;
        if (v.t !== f.ret) fail(`${f.ret} function returns ${v.t}`);
        if (n > 1) v.c.forEach((e, k) => emit(`R[${k}] = ${e};`));
        const only = n === 1 && f.outs.length ? tmp(v.c[0]) : v.c[0];
        writeOuts(f, n > 1 ? n : 0);
        emit(n === 1 ? `return ${only};` : 'return;');
      } else { writeOuts(f, 0); emit('return;'); }
      expect(';');
      return;
    }
    if (accept('break')) { expect(';'); emit('break;'); return; }
    if (accept('continue')) { expect(';'); emit(loops[loops.length - 1]); return; }
    if (accept('discard')) { expect(';'); f.dis = true; emit(`I[2] = 1; return${gone(f)};`); return; }
    if (t.k === 'i' && (QUALIFIERS.has(t.s) || t.s === 'precision' || (TYPES.has(t.s) && toks[p + 1]?.k === 'i') || (TYPES.has(t.s) && toks[p + 1]?.s === '[' && !isCall()))) {
      if (accept('precision')) { precision(); return; }
      const q = qualifiers();
      variables(typeWord(), q);
      return;
    }
    expr(); expect(';');
  }
  /** is "T[" here the start of T[](…)? */
  function isCall() { let k = p + 1; while (toks[k] && toks[k].s !== ']') k++; return toks[k + 1]?.s === '('; }
  /** @param {Fn} f @param {number} k */
  function writeOuts(f, k) { for (const v of f.outs) for (const e of v.c) emit(`R[${k++}] = ${info(v.t).base === 'bool' ? `${e} ? 1 : 0` : e};`); }

  /** a function's head and body, "(" just read @param {string} ret @param {string} name */
  function define(ret, name) {
    /** @type {Fn['params']} */ const params = [];
    if (at('void')) next();
    while (!accept(')')) {
      const q = qualifiers(), t = typeWord();
      params.push({ t, dir: q.words.has('inout') ? 'inout' : q.words.has('out') ? 'out' : 'in', name: at(',') || at(')') ? '' : next().s });
      if (at('[')) fail('arrays as parameters are not in the CPU\'s GLSL');
      accept(',');
    }
    const key = `${name}(${params.map((q) => q.t).join()})`;
    const f = fns.get(key) ?? { js: `${name}$${uid++}`, ret, params, dis: false, made: false, cache: new Map(), tops: [], outs: [] };
    fns.set(key, f);
    if (accept(';')) return;
    expect('{');
    f.params = params;
    if (params.some((q) => info(q.t).base === 'sampler')) {                      // made when it is called, for the textures of the call
      f.body = p; f.made = true;
      for (let depth = 1; depth > 0;) { const s = next().s; if (s === '{') depth++; else if (s === '}') depth--; else if (cur() === END) fail('"}" expected'); }
      return;
    }
    write(f, []);
  }
  /** A function's body, "{" just read. @param {Fn} f @param {Val[]} textures the arguments, for those that are samplers */
  function write(f, textures) {
    const { params, ret } = f, scope = new Map();
    scopes.push(scope);
    fn = f; loops = []; f.outs = [];
    /** @type {string[]} */ const given = [];
    const [lines] = apart(() => {
      for (const [i, q] of params.entries()) {
        if (info(q.t).base === 'sampler') { scope.set(q.name, textures[i]); continue; }
        const v = local(q.name || 'x', q.t);
        scope.set(q.name, v);
        if (q.dir === 'out') emit(`let ${v.c.map((e) => `${e} = ${info(q.t).base === 'bool' ? 'false' : '0'}`).join(', ')};`); else given.push(...v.c);
        if (q.dir !== 'in') f.outs.push(v);
      }
      while (!accept('}')) { if (cur() === END) fail('"}" expected'); statement(); }
      if (ret === 'void') writeOuts(f, 0);
    });
    scopes.pop(); fn = null; f.made = true;
    code.push(`function ${f.js}(${given.join(', ')}) {`, ...f.tops, ...lines, '}');
  }

  // ---- the shader
  if (stage === 'fragment') {
    scopes[0].set('gl_FragCoord', { kind: 'in', type: 'vec4', len: 0, mem: 'F', at: 0, loc: -1, flat: false });
    scopes[0].set('gl_FragDepth', { t: 'float', c: ['F[4]'], ref: ['F[4]'] });
    scopes[0].set('gl_FrontFacing', { t: 'bool', c: ['true'] });
  } else {
    scopes[0].set('gl_Position', { t: 'vec4', c: cells('vec4', 'F', 0, 4), ref: cells('vec4', 'F', 0, 4) });
    scopes[0].set('gl_PointSize', { t: 'float', c: ['F[4]'], ref: ['F[4]'] });
    for (const [n, k] of /** @type {Array<[string, number]>} */ ([['gl_VertexID', 0], ['gl_InstanceID', 1]])) scopes[0].set(n, { kind: 'in', type: 'int', len: 0, mem: 'I', at: k, loc: -1, flat: true });
  }
  while (p < toks.length) {
    if (accept(';')) continue;
    if (accept('precision')) { precision(); continue; }
    const q = qualifiers();
    if (accept(';')) continue;                                                  // (`invariant gl_Position;` and the like)
    if (accept('void')) { const name = next().s; expect('('); define('void', name); continue; }
    if (toks[p + 1]?.s === '{') fail('uniform blocks are not in the CPU\'s GLSL');
    const t = typeWord();
    if (toks[p + 1]?.s === '(') { const name = next().s; next(); define(t, name); } else variables(t, q);
  }
  const main = fns.get('main()');
  if (!main || !main.made) throw new GlslError('no main()');
  const each_ = Array.from({ length: nT }, (_, k) => k), text = code.join('\n');
  const key = (/** @type {any[]} */ T) => each_.map((k) => `${T[k].kind}${T[k].channels}${T[k].linear ? 'l' : ''}${T[k].repeatX ? 'x' : ''}${T[k].repeatY ? 'y' : ''}${T[k].blend ? 'b' : ''}`).join();
  return {
    slots, code: text, nF, nI, nT, writesDepth, discards: main.dis, key,
    build(F, I, T, more = '') {
      const own = text.replace(/«(\d+):(\w+)(?::([\w$]+))?»/g, (_, k, what, i) => (what === 'n' ? T[k].channels : texel(T[k], k, +what, i)));
      return Function('H', 'R', 'F', 'I', 'T', `${each_.map((k) => `let D${k} = T[${k}].data, W${k} = T[${k}].w, H${k} = T[${k}].h;`).join('\n')}
${[...reads].map((q) => { const [by, k] = q.split(':'); return reader(T[+k], k, by); }).join('\n')}\n${own}
function run() { ${main.dis ? 'I[2] = 0;' : ''} ${fresh.join(' ')} ${main.js}(); }
${more}
return { load() { ${each_.map((k) => `D${k} = T[${k}].data; W${k} = T[${k}].w; H${k} = T[${k}].h;`).join(' ')} }, run${more ? ', row, aim' : ''} };`)(HELP, R, F, I, T);
    },
  };
}

/** Component c of the texel that starts at i of texture k, as the shader gets it. @param {any} t @param {string} k @param {number} c @param {string} i */
const texel = (t, k, c, i) => (c >= t.channels ? (c === 3 ? '1' : '0') : `d${k}$[${i}${c ? ` + ${c}` : ''}]${t.one === 1 ? '' : ` / ${t.one}`}`);
/**
 * A function that leaves a texture's value in R: sample(u, v), the nearest px or the four round (u, v) by their share; level(u, v, lod), the same in
 * the levels under the largest; fetch(x, y, lod), one px of one level. @param {any} t @param {string} k @param {string} by
 */
function reader(t, k, by) {
  const at = (/** @type {string} */ i, /** @type {string} */ n, /** @type {boolean} */ round) => (round ? `((${i} % ${n}) + ${n}) % ${n}` : `${i} < 0 ? 0 : ${i} >= ${n} ? ${n} - 1 : ${i}`), n = t.channels;
  const all = (/** @type {(c: number) => string} */ f) => [0, 1, 2, 3].map((c) => `R[${c}] = ${c < n ? f(c) : c === 3 ? 1 : 0};`).join(' ');
  if (by === 'fetch') return `function fetch${k}(x, y, lod) { const l = T[${k}].levels, t = lod > 0 && l.length ? l[Math.min(lod, l.length) - 1] : T[${k}], d${k}$ = t.data, w = t.w, h = t.h, i = ((${at('y', 'h', false)}) * w + (${at('x', 'w', false)})) * ${n}; ${all((c) => texel(t, k, c, 'i'))} }`;
  if (by === 'level') {
    const mix = `if (f > 0) { const r = R[0], g = R[1], b = R[2], a = R[3]; of${k}(l[i], u, v); R[0] = r + (R[0] - r) * f; R[1] = g + (R[1] - g) * f; R[2] = b + (R[2] - b) * f; R[3] = a + (R[3] - a) * f; }`;
    return `${reader(t, k, 'of')}
function level${k}(u, v, lod) { const l = T[${k}].levels, n = lod > 0 ? Math.min(lod, l.length) : 0, i = ${t.blend ? 'Math.floor(n), f = n - i' : 'Math.ceil(n + 0.5) - 1'}; of${k}(i > 0 ? l[i - 1] : T[${k}], u, v); ${t.blend ? mix : ''} }`;
  }
  const head = by === 'of' ? `function of${k}(t, u, v) { const d${k}$ = t.data, w = t.w, h = t.h` : `function sample${k}(u, v) { const d${k}$ = D${k}, w = W${k}, h = H${k}`;
  if (!t.linear) return `${head}, x = Math.floor(u * w), y = Math.floor(v * h), i = ((${at('y', 'h', t.repeatY)}) * w + (${at('x', 'w', t.repeatX)})) * ${n}; ${all((c) => texel(t, k, c, 'i'))} }`;
  return `${head}, x = u * w - 0.5, y = v * h - 0.5, i = Math.floor(x), j = Math.floor(y), i1 = i + 1, j1 = j + 1, f = x - i, g = y - j;
const x0 = (${at('i', 'w', t.repeatX)}) * ${n}, x1 = (${at('i1', 'w', t.repeatX)}) * ${n}, y0 = (${at('j', 'h', t.repeatY)}) * w * ${n}, y1 = (${at('j1', 'h', t.repeatY)}) * w * ${n};
const a = y0 + x0, b = y0 + x1, c = y1 + x0, e = y1 + x1, p = (1 - f) * (1 - g)${t.one === 1 ? '' : ` / ${t.one}`}, q = f * (1 - g)${t.one === 1 ? '' : ` / ${t.one}`}, r = (1 - f) * g${t.one === 1 ? '' : ` / ${t.one}`}, s = f * g${t.one === 1 ? '' : ` / ${t.one}`};
${all((o) => { const z = o ? ` + ${o}` : '', d = `d${k}$`; return `${d}[a${z}] * p + ${d}[b${z}] * q + ${d}[c${z}] * r + ${d}[e${z}] * s`; })} }`;
}
