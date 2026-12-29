import { getCurrentWebview } from "@tauri-apps/api/webview";
import { getCurrentWindow } from "@tauri-apps/api/window";
import {
  ArrowLeft, BoxSelect, Brush, CaretsToAxisDashedHorizontal, CaretsToAxisDashedVertical, Circle, Contrast, Crosshair, Eraser,
  Grid3x3, ImagePlus, Keyboard, Layers, Move, PaintBucket, Palette, Pause, Pencil, Pipette, Play, Plus, Redo2, Save, Scaling,
  Slash, Square, SquareSplitHorizontal, Undo2, WandSparkles, X, ZoomIn, ZoomOut,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Player } from "../../components/Player";
import { NumberField, Toggle, useUi } from "../../components/ui";
import { standIn } from "../../lib/animation";
import { api } from "../../lib/api";
import { decode, isImagePath, loadPixels, peekPixels, readDropped, storePixels } from "../../lib/images";
import { makeMotions, type Motions } from "../../lib/motions";
import { resampleSmooth } from "../../lib/pixelize";
import {
  blank, crop, erase, flipX, flipY, place, replaceColor, resample, usedColors, visibleRect, type Pixels, type Rect,
} from "../../lib/pixels";
import {
  ACTIONS, actionHint, actionLabel, addActionProblem, isBuiltinAction, MAX_ACTIONS,
  type Action, type Animation, type Character, type Frame,
} from "../../lib/types";
import { storeMotions } from "../create/build";
import { BehaviorPanel } from "./BehaviorPanel";
import { HelpDialog, MAX_SIDE, RecolorDialog, ResizeDialog, SheetDialog, SizeDialog, type Resize, type Scope } from "./dialogs";
import { PixelCanvas, Viewport, type Piece, type Tool } from "./PixelCanvas";
import { Thumb, Timeline } from "./Timeline";
import { useHistory } from "./useHistory";

const ZOOMS = [0.25, 0.5, 1, 2, 3, 4, 5, 6, 8, 12, 16, 24, 32, 48];
const SIZES = [1, 2, 3, 4, 6, 8, 12, 16, 32, 64];
const OPACITIES = [1, 0.75, 0.5, 0.25, 0.1];
const MODE_KEY = "editor-mode";

const TOOLS: { id: Tool; label: string; key: string; icon: ReactNode; pro?: boolean; hint: string }[] = [
  { id: "pencil", label: "연필", key: "b", icon: <Pencil size={18} />, hint: "끌어서 그립니다. 오른쪽 버튼으로 끌면 지워집니다." },
  { id: "brush", label: "부드러운 붓", key: "p", icon: <Brush size={18} />, hint: "둥근 붓으로 부드럽게 칠합니다. 오른쪽 버튼으로 끌면 부드럽게 지워집니다." },
  { id: "eraser", label: "지우개", key: "e", icon: <Eraser size={18} />, hint: "끌어서 지웁니다." },
  { id: "fill", label: "채우기", key: "g", icon: <PaintBucket size={18} />, hint: "누른 곳과 이어진 같은 색을 채웁니다." },
  { id: "picker", label: "색 추출", key: "i", icon: <Pipette size={18} />, hint: "그림에서 색을 골라 옵니다. 다른 도구에서도 Alt를 누르고 누르면 됩니다." },
  { id: "move", label: "옮기기", key: "v", icon: <Move size={18} />, hint: "그림을 끌거나 방향키로 옮깁니다." },
  { id: "line", label: "직선", key: "l", icon: <Slash size={18} />, pro: true, hint: "끌어서 직선을 긋습니다. Shift를 누르면 반듯해집니다." },
  { id: "rect", label: "사각형", key: "u", icon: <Square size={18} />, pro: true, hint: "끌어서 사각형을 그립니다. Shift를 누르면 정사각형이 됩니다." },
  { id: "ellipse", label: "원", key: "o", icon: <Circle size={18} />, pro: true, hint: "끌어서 타원을 그립니다. Shift를 누르면 동그란 원이 됩니다." },
  { id: "select", label: "영역 선택", key: "m", icon: <BoxSelect size={18} />, pro: true, hint: "끌어서 고르고, 고른 곳을 끌어 옮깁니다. Ctrl+C, X, V와 Delete를 쓸 수 있습니다." },
  { id: "anchor", label: "기준점", key: "a", icon: <Crosshair size={18} />, pro: true, hint: "바닥, 벽, 천장에 닿는 곳을 누릅니다." },
];
const SWATCHES = [
  "#2b1b26", "#ffffff", "#8b8794", "#d97757", "#ee9c76", "#f2c14e", "#6fbf73", "#428a58", "#4e9ed9", "#7a6ad8", "#e07aa8", "#7b4b3a",
];
const emptyAnimation = (action: Action): Animation => ({ action, looped: action !== "land", frames: [] });
const countOf = (c: Character, action: Action) => c.animations.find((a) => a.action === action)?.frames.length ?? 0;
/** 기본 동작은 기본 순서대로, 사용자 동작은 기존 순서를 지켜 뒤에 둔다. */
function orderAnimations(list: Animation[]): Animation[] {
  const by = new Map(list.map((a) => [a.action, a]));
  return [
    ...ACTIONS.flatMap(({ id }) => (by.has(id) ? [by.get(id)!] : [])),
    ...[...by.values()].filter((a) => !isBuiltinAction(a.action)),
  ];
}

/** 기준점은 바닥에서는 발밑, 벽에서는 벽 쪽 끝, 천장에서는 위쪽 끝이다. */
function anchorFor(action: Action, r: Rect, facing: Character["facing"]) {
  if (action === "climb") return { anchorX: facing === "left" ? r.x : r.x + r.width, anchorY: Math.round(r.y + r.height * 0.7) };
  return { anchorX: Math.round(r.x + r.width / 2), anchorY: action === "ceiling" ? r.y : r.y + r.height };
}

interface Props {
  initial: Character;
  onClose: () => void;
}

export function Editor({ initial, onClose }: Props) {
  const ui = useUi();
  const history = useHistory(initial);
  const c = history.value;
  const [pro, setPro] = useState(() => localStorage.getItem(MODE_KEY) === "pro");
  const [tab, setTab] = useState<"frames" | "behavior">("frames");
  const [action, setAction] = useState<Action>("idle");
  const [selected, setSelected] = useState(0);
  const [tool, setTool] = useState<Tool>("pencil");
  const [color, setColor] = useState("#d97757");
  const [size, setSize] = useState(1);
  const [opacity, setOpacity] = useState(1);
  const [newActionName, setNewActionName] = useState("");
  const [filled, setFilled] = useState(false);
  const [everywhere, setEverywhere] = useState(false);
  const [symmetry, setSymmetry] = useState(false);
  const [zoom, setZoom] = useState(12);
  const [grid, setGrid] = useState(true);
  const [light, setLight] = useState(false);
  const [onionOn, setOnionOn] = useState(false);
  const [playing, setPlaying] = useState(true);
  const [selection, setSelection] = useState<Rect>();
  const [busy, setBusy] = useState(false);
  const [dialog, setDialog] = useState<"size" | "resize" | "recolor" | "help">();
  const [sheet, setSheet] = useState<Pixels>();
  /** 저장소에 넣는 중이라 아직 해시가 없는 그림 */
  const [draft, setDraft] = useState<{ key: string; pixels: Pixels }>();
  const [loaded, setLoaded] = useState<{ hash: string; pixels: Pixels }>();
  const [onion, setOnion] = useState<{ pixels: Pixels; dx: number; dy: number }[]>([]);
  const files = useRef<HTMLInputElement>(null);
  const sheetFile = useRef<HTMLInputElement>(null);
  const status = useRef<HTMLSpanElement>(null);
  /** 마지막으로 옮긴 조각. 그림이 그대로면 이어서 옮겨도 밑그림과 잘린 부분이 보존된다. */
  const piece = useRef<Piece & { result: Pixels }>(undefined);
  const clipboard = useRef<{ pixels: Pixels; x: number; y: number }>(undefined);
  /** 그림 저장은 비동기라, 프레임을 바꾸는 모든 작업을 순서대로 하나씩 처리한다. */
  const queue = useRef<Promise<unknown>>(Promise.resolve());

  const anims = useMemo(() => orderAnimations(c.animations), [c.animations]);
  const anim = c.animations.find((a) => a.action === action) ?? emptyAnimation(action);
  const index = Math.min(selected, Math.max(anim.frames.length - 1, 0));
  const frame = anim.frames[index] as Frame | undefined;
  // 시트나 빈 그림판으로 시작한 캐릭터는 고치지 않았어도 아직 저장된 적이 없다.
  const unsaved = (v: Character) => v !== history.saved || !v.id;
  const dirty = unsaved(c);
  const current = { label: actionLabel(action), hint: actionHint(action) };
  /** 지금 있는 동작 중 그림이 아직 없는 것. 사용자 동작도 여기 들어간다. */
  const missing = anims.filter((a) => a.action !== "idle" && !a.frames.length).map((a) => a.action);
  const availableBuiltin = ACTIONS.filter((a) => !anims.some((x) => x.action === a.id));
  const existingActions = anims.map((a) => a.action);
  const newActionProblem = newActionName.trim() ? addActionProblem(newActionName, existingActions) : undefined;
  const shownTool = TOOLS.find((t) => t.id === tool)!;

  // 동작을 지웠거나 다른 캐릭터에서 시작해 지금 동작이 없으면 첫 동작으로 옮긴다.
  useEffect(() => {
    if (anims.length && !anims.some((a) => a.action === action)) {
      setAction(anims[0].action);
      setSelected(0);
      setSelection(undefined);
    }
  }, [anims, action]);

  const enqueue = (job: () => unknown) => {
    const next = queue.current.then(() => ui.attempt((async () => job())()));
    queue.current = next;
    return next;
  };
  const switchMode = (on: boolean) => {
    setPro(on);
    localStorage.setItem(MODE_KEY, on ? "pro" : "easy");
    if (!on) {
      // 간편 모드에 없는 기능이 켜진 채로 남지 않게 한다.
      if (shownTool.pro) setTool("pencil");
      setSymmetry(false);
      setEverywhere(false);
      setSelection(undefined);
    }
  };
  const goTo = (a: Action, i: number) => {
    setAction(a);
    setSelected(i);
    setSelection(undefined);
  };

  const patch = useCallback((p: Partial<Character>, merge?: string) => history.update((v) => ({ ...v, ...p }), merge), [history.update]);
  /** 동작들을 바꾼다. 기본 동작은 기본 순서대로, 사용자 동작은 지금 순서대로 둔다. */
  const updateAnims = (targets: Action[], fn: (a: Animation) => Animation, merge?: string) =>
    history.update((v) => {
      const by = new Map(v.animations.map((a) => [a.action, a]));
      for (const id of targets) by.set(id, fn(by.get(id) ?? emptyAnimation(id)));
      return { ...v, animations: orderAnimations([...by.values()]) };
    }, merge);
  const updateAnim = (fn: (a: Animation) => Animation, merge?: string) => updateAnims([action], fn, merge);
  /** 아직 없는 동작을 빈 상태로 더하고 그 동작을 연다. */
  const addAction = (target: Action) => {
    if (existingActions.includes(target)) {
      goTo(target, 0);
      return;
    }
    if (existingActions.length >= MAX_ACTIONS) {
      ui.toast(`동작은 ${MAX_ACTIONS}개까지 쓸 수 있습니다.`, "error");
      return;
    }
    void enqueue(() => {
      updateAnims([target], (a) => a);
      goTo(target, 0);
    });
  };
  /** 동작을 지운다. 프레임이 있으면 먼저 물어본다. 대기는 지울 수 없다. */
  const removeAction = async (target: Action) => {
    if (target === "idle") return;
    const frames = countOf(c, target);
    if (frames) {
      const ok = await ui.confirm({
        title: `'${actionLabel(target)}' 동작을 지울까요?`,
        body: `이 동작의 프레임 ${frames}개가 함께 사라집니다.`,
        action: "지우기",
        danger: true,
      });
      if (!ok) return;
    }
    await enqueue(() => {
      const list = orderAnimations(history.current().animations);
      const at = list.findIndex((a) => a.action === target);
      const next = list[at + 1]?.action ?? list[at - 1]?.action ?? "idle";
      history.update((v) => ({ ...v, animations: v.animations.filter((a) => a.action !== target) }));
      if (action === target) goTo(next, 0);
    });
  };
  const addNewAction = () => {
    if (addActionProblem(newActionName, existingActions)) return;
    const target = newActionName.trim();
    setNewActionName("");
    addAction(target);
  };
  const updateFrame = (p: Partial<Frame>, merge?: string) =>
    updateAnim((a) => ({ ...a, frames: a.frames.map((f, i) => (i === index ? { ...f, ...p } : f)) }), merge);

  // 선택한 프레임의 픽셀
  const hash = frame?.image;
  const key = `${action}/${index}`;
  const pixels = draft?.key === key ? draft.pixels : peekPixels(hash) ?? (loaded?.hash === hash ? loaded?.pixels : undefined);
  const absent = !!hash && !pixels;
  useEffect(() => {
    if (!hash || !absent) return;
    let live = true;
    void ui.attempt(loadPixels(hash)).then((p) => live && p && setLoaded({ hash, pixels: p }));
    return () => {
      live = false;
    };
  }, [hash, absent, ui]);

  // 그림 크기가 달라질 때만 배율을 다시 맞춰, 사용자가 고른 배율을 지킨다.
  const side = pixels && Math.max(pixels.width, pixels.height);
  useEffect(() => {
    const view = document.querySelector(".viewport");
    if (!side || !view) return;
    const room = Math.min(view.clientWidth, view.clientHeight) - parseFloat(getComputedStyle(view).paddingTop) * 2;
    const fit = ZOOMS.findLast((z) => z * side <= room) ?? ZOOMS[0];
    // 작은 그림은 창이 좁아도 그릴 수 있을 만큼 크게 보여 준다. 넘치면 스크롤한다.
    setZoom(Math.max(fit, side <= 128 ? 2 : 0));
  }, [side]);

  // 앞뒤 프레임을 기준점에 맞춰 비춘다. 간편 모드에서는 앞 프레임만 비춘다.
  const near = onionOn && frame ? [anim.frames[index - 1], pro ? anim.frames[index + 1] : undefined].filter((f): f is Frame => !!f) : [];
  const onionKey = near.map((f) => `${f.image}:${f.anchorX - frame!.anchorX}:${f.anchorY - frame!.anchorY}`).join();
  useEffect(() => {
    let live = true;
    void Promise.all(near.map(async (f) => ({
      pixels: await loadPixels(f.image), dx: frame!.anchorX - f.anchorX, dy: frame!.anchorY - f.anchorY,
    }))).then((list) => live && setOnion(list), () => {});
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [onionKey]);

  // 큰 그림은 줄여서 센다. 획을 그을 때마다 다시 세므로 가벼워야 한다.
  const used = useMemo(() => {
    if (!pixels) return [];
    const k = Math.max(pixels.width, pixels.height) / 256;
    return usedColors(k > 1 ? resample(pixels, Math.ceil(pixels.width / k), Math.ceil(pixels.height / k)) : pixels, 24);
  }, [pixels]);

  /** 바뀐 그림을 바로 보여 주고, 저장소에 들어가면 그 프레임이 새 그림을 가리키게 한다. */
  const commitPixels = (next: Pixels) => {
    if (!hash) return;
    setDraft({ key, pixels: next });
    void enqueue(async () => {
      try {
        const info = await storePixels(next);
        const now = history.current().animations.find((a) => a.action === action)?.frames[index];
        if (now && now.image !== info.hash) updateFrame({ image: info.hash });
      } finally {
        setDraft((d) => (d?.pixels === next ? undefined : d));
      }
    });
  };

  const lift = (): Piece => {
    if (piece.current?.result === pixels) return piece.current!;
    const p = pixels!;
    const r = selection ?? { x: 0, y: 0, width: p.width, height: p.height };
    return { base: erase(p, r), pixels: crop(p, r), x: r.x, y: r.y };
  };
  const drop = (from: Piece, x: number, y: number) => {
    const result = place(from.base, from.pixels, x, y);
    piece.current = { ...from, x, y, result };
    if (selection) setSelection({ x, y, width: from.pixels.width, height: from.pixels.height });
    commitPixels(result);
  };
  const select = (r: Rect | undefined) => {
    piece.current = undefined;
    setSelection(r);
  };
  const nudge = (dx: number, dy: number) => {
    const p = lift();
    drop(p, p.x + dx, p.y + dy);
  };
  const copyPiece = (cut: boolean) => {
    if (!pixels) return;
    const r = selection ?? { x: 0, y: 0, width: pixels.width, height: pixels.height };
    clipboard.current = { pixels: crop(pixels, r), x: r.x, y: r.y };
    if (cut) clearPiece();
  };
  const clearPiece = () => {
    if (!pixels) return;
    commitPixels(erase(pixels, selection ?? { x: 0, y: 0, width: pixels.width, height: pixels.height }));
    select(undefined);
  };
  const pastePiece = () => {
    const clip = clipboard.current;
    if (!clip || !pixels) return;
    const { pixels: p, x, y } = clip;
    const result = place(pixels, p, x, y);
    piece.current = { base: pixels, pixels: p, x, y, result };
    setSelection({ x, y, width: p.width, height: p.height });
    setTool("move");
    commitPixels(result);
  };

  /** 범위 안의 모든 그림에 같은 변환을 한 단계로 적용한다. */
  const rewrite = (scope: Scope, fn: (p: Pixels) => Pixels, reanchor?: (f: Frame, p: Pixels) => Partial<Frame>) =>
    enqueue(async () => {
      const hits = (a: Action, i: number) => scope === "all" || (a === action && (scope === "action" || i === index));
      const made = new Map<string, { image: string; from: Pixels }>();
      for (const a of history.current().animations) {
        for (const [i, f] of a.frames.entries()) {
          if (!hits(a.action, i) || made.has(f.image)) continue;
          const from = await loadPixels(f.image);
          made.set(f.image, { image: (await storePixels(fn(from))).hash, from });
        }
      }
      history.update((v) => ({
        ...v,
        animations: v.animations.map((a) => ({
          ...a,
          frames: a.frames.map((f, i) => {
            const m = hits(a.action, i) ? made.get(f.image) : undefined;
            return m ? { ...f, ...reanchor?.(f, m.from), image: m.image } : f;
          }),
        })),
      }));
    });
  const resize = (r: Resize, scope: Scope) => {
    const offset = (p: Pixels) => [Math.round((r.width - p.width) * r.alignX), Math.round((r.height - p.height) * r.alignY)];
    void rewrite(
      scope,
      (p) => {
        if (r.stretch) return c.pixelated ? resample(p, r.width, r.height) : resampleSmooth(p, r.width, r.height);
        const [x, y] = offset(p);
        return crop(p, { x: -x, y: -y, width: r.width, height: r.height });
      },
      (f, p) => {
        const [x, y] = offset(p);
        return r.stretch
          ? { anchorX: (f.anchorX * r.width) / p.width, anchorY: (f.anchorY * r.height) / p.height }
          : { anchorX: f.anchorX + x, anchorY: f.anchorY + y };
      },
    );
  };

  /** 프레임을 현재 프레임 뒤에 넣는다. */
  const addTo = (target: Action, list: Pixels[]) =>
    enqueue(async () => {
      const base = target === action ? frame : undefined;
      const made: Frame[] = [];
      for (const p of list) {
        made.push({
          image: (await storePixels(p)).hash,
          durationMs: base?.durationMs ?? 150,
          ...(base ? { anchorX: base.anchorX, anchorY: base.anchorY } : anchorFor(target, { x: 0, y: 0, width: p.width, height: p.height }, c.facing)),
        });
      }
      const at = target !== action ? countOf(history.current(), target) : anim.frames.length ? index + 1 : 0;
      updateAnims([target], (a) => ({ ...a, frames: [...a.frames.slice(0, at), ...made, ...a.frames.slice(at)] }));
      goTo(target, at);
    });
  const addFiles = async (list: File[]) => {
    const picked: Pixels[] = [];
    for (const f of list) {
      const p = await ui.attempt(decode(f).catch(() => {
        throw new Error(`'${f.name}' 파일을 읽지 못했습니다.`);
      }));
      if (p) picked.push(p);
    }
    if (picked.length) await addTo(action, picked);
  };
  const duplicate = () => frame && enqueue(() => {
    updateAnim((a) => ({ ...a, frames: a.frames.flatMap((f, i) => (i === index ? [f, { ...f }] : [f])) }));
    goTo(action, index + 1);
  });
  const remove = () => frame && enqueue(() => {
    updateAnim((a) => ({ ...a, frames: a.frames.filter((_, i) => i !== index) }));
    goTo(action, Math.max(0, index - 1));
  });
  const move = (from: number, to: number) => enqueue(() => {
    updateAnim((a) => {
      const frames = [...a.frames];
      frames.splice(to, 0, ...frames.splice(from, 1));
      return { ...a, frames };
    });
    goTo(action, to);
  });
  const copyFrom = (from: Action) => enqueue(() => {
    const frames = history.current().animations.find((a) => a.action === from)?.frames ?? [];
    updateAnim((a) => ({ ...a, frames: [...a.frames, ...frames.map((f) => ({ ...f }))] }));
  });

  /** 대기 그림으로 동작들을 만든다. 이미 있던 프레임은 바뀐다. */
  const autoFill = async (targets: Action[]) => {
    setBusy(true);
    await enqueue(async () => {
      const now = history.current();
      const source = now.animations.find((a) => a.action === "idle")?.frames[0];
      const p = source && (await loadPixels(source.image));
      const box = p && visibleRect(p);
      if (!source || !p || !box) throw new Error("먼저 '대기' 동작에 캐릭터를 그려 주세요. 그 그림으로 나머지를 만듭니다.");
      const motions = makeMotions({
        stand: crop(p, box), anchorX: source.anchorX - box.x, lift: source.anchorY - box.y - box.height,
        facing: now.facing, smooth: !now.pixelated,
      });
      // 사용자 동작은 웃음 동작을 바탕으로 만든다.
      const picked: Motions = {};
      for (const t of targets) {
        const shots = isBuiltinAction(t) ? motions[t] : motions.laugh;
        if (shots?.length) picked[t] = shots;
      }
      const made = await storeMotions(picked);
      updateAnims(targets, (a) => made.find((m) => m.action === a.action) ?? a);
      setSelected(0);
      ui.toast(targets.length > 1 ? `동작 ${targets.length}개를 만들었습니다. 왼쪽에서 하나씩 확인해 보세요.` : `'${actionLabel(targets[0])}' 동작을 만들었습니다.`);
    });
    setBusy(false);
  };
  /** 보이는 그림에 맞춰 기준점을 정한다. 같은 크기의 프레임은 함께 맞춰 뛰거나 흔들리는 움직임을 지킨다. */
  const fitAnchor = () => enqueue(async () => {
    const found = await Promise.all(anim.frames.map(async (f) => {
      const p = await loadPixels(f.image);
      return { size: `${p.width}x${p.height}`, box: visibleRect(p) };
    }));
    const whole = new Map<string, Rect>();
    for (const { size: id, box } of found) {
      const w = whole.get(id);
      if (!box) continue;
      const x = Math.min(box.x, w?.x ?? box.x);
      const y = Math.min(box.y, w?.y ?? box.y);
      whole.set(id, {
        x, y,
        width: Math.max(box.x + box.width, w ? w.x + w.width : 0) - x,
        height: Math.max(box.y + box.height, w ? w.y + w.height : 0) - y,
      });
    }
    if (!whole.size) throw new Error("그림이 비어 있습니다.");
    updateAnim((a) => ({
      ...a,
      frames: a.frames.map((f, i) => {
        const r = whole.get(found[i]?.size);
        return r ? { ...f, ...anchorFor(action, r, c.facing) } : f;
      }),
    }));
  });

  const total = anim.frames.reduce((n, f) => n + f.durationMs, 0);
  const tempo = (k: number) =>
    updateAnim((a) => ({ ...a, frames: a.frames.map((f) => ({ ...f, durationMs: Math.min(60000, Math.max(10, Math.round(f.durationMs * k))) })) }));

  const save = async () => {
    if (busy) return undefined;
    setBusy(true);
    await queue.current;
    const value = history.current();
    const saved = !unsaved(value) ? value : await ui.attempt(api.saveCharacter(value));
    if (saved && saved !== value) history.markSaved(value, saved);
    setBusy(false);
    return saved;
  };
  /** 저장하고 바탕화면에서 확인한다. 이미 나와 있으면 저장만 해도 새 모습으로 바뀐다. */
  const tryOut = async () => {
    const saved = await save();
    if (!saved) return;
    await ui.attempt((async () => {
      const out = (await api.listInstances()).some((i) => i.characterId === saved.id);
      if (!out) await api.spawn(saved.id);
      ui.toast(out ? "바탕화면의 캐릭터에 반영했습니다." : "바탕화면에 불렀습니다. 고치고 다시 누르면 바로 반영됩니다.");
    })());
  };

  const confirmDiscard = useCallback(
    () =>
      ui.confirm({ title: "저장하지 않고 닫을까요?", body: "마지막으로 저장한 뒤 바꾼 내용이 사라집니다.", action: "저장 안 함", danger: true }),
    [ui],
  );

  // 저장하지 않은 내용이 있으면 창을 닫기 전에 묻는다.
  useEffect(() => {
    if (!dirty) return;
    const win = getCurrentWindow();
    const sub = win.onCloseRequested(async (e) => {
      e.preventDefault();
      if (await confirmDiscard()) await win.destroy();
    });
    return () => void sub.then((off) => off());
  }, [dirty, confirmDiscard]);

  const step = (back: boolean) => void enqueue(() => {
    piece.current = undefined;
    setSelection(undefined);
    if (back) history.undo();
    else history.redo();
  });
  const stepZoom = (d: number) => setZoom((z) => ZOOMS[Math.max(0, Math.min(ZOOMS.length - 1, ZOOMS.indexOf(z) + d))]);
  const stepSize = (d: number) => setSize((s) => SIZES[Math.max(0, Math.min(SIZES.length - 1, SIZES.indexOf(s) + d))]);

  const blocked = (e: Event) =>
    !!document.querySelector("dialog[open]") ||
    (e.target instanceof HTMLElement && !!e.target.closest('input:not([type="range"], [type="checkbox"], [type="color"]), textarea, select'));

  const shortcuts = (e: KeyboardEvent) => {
    if (document.querySelector("dialog[open]")) return;
    const ctrl = e.ctrlKey || e.metaKey;
    const pressed = e.key.toLowerCase();
    if (ctrl && pressed === "s") {
      e.preventDefault();
      if (dirty) void save().then((s) => s && ui.toast("저장했습니다."));
      return;
    }
    if (blocked(e)) return;
    if (ctrl && (pressed === "z" || pressed === "y")) {
      e.preventDefault();
      step(pressed === "z" && !e.shiftKey);
      return;
    }
    if (tab !== "frames") return;
    const arrow = { arrowleft: [-1, 0], arrowright: [1, 0], arrowup: [0, -1], arrowdown: [0, 1] }[pressed];
    if (ctrl) {
      if (pressed !== "d") return;
      e.preventDefault();
      void duplicate();
    } else if (arrow && pixels && (tool === "move" || tool === "select") && !(e.target instanceof HTMLInputElement)) {
      e.preventDefault();
      nudge(arrow[0], arrow[1]);
    } else if (pressed === "delete") {
      if (selection) clearPiece();
      else void remove();
    } else if (pressed === "escape") select(undefined);
    else if (pressed === "[") stepSize(-1);
    else if (pressed === "]") stepSize(1);
    else if (pressed === "," && index > 0) goTo(action, index - 1);
    else if (pressed === "." && index < anim.frames.length - 1) goTo(action, index + 1);
    else {
      const t = TOOLS.find((x) => x.key === pressed && (pro || !x.pro));
      if (t) setTool(t.id);
    }
  };
  const clipboardEvent = (e: ClipboardEvent) => {
    if (blocked(e) || tab !== "frames") return;
    if (e.type === "paste") {
      const images = [...(e.clipboardData?.files ?? [])].filter((f) => f.type.startsWith("image/"));
      if (images.length) void addFiles(images);
      else pastePiece();
    } else if (pixels) {
      // 시스템 클립보드도 바꿔, 전에 복사한 다른 이미지가 대신 붙지 않게 한다.
      e.preventDefault();
      e.clipboardData?.setData("text/plain", "PixelPot");
      copyPiece(e.type === "cut");
    }
  };
  const latest = useRef({ shortcuts, clipboardEvent, addFiles });
  latest.current = { shortcuts, clipboardEvent, addFiles };
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => latest.current.shortcuts(e);
    const onClip = (e: ClipboardEvent) => latest.current.clipboardEvent(e);
    window.addEventListener("keydown", onKey);
    for (const type of ["copy", "cut", "paste"] as const) window.addEventListener(type, onClip);
    const sub = getCurrentWebview().onDragDropEvent(({ payload }) => {
      if (payload.type !== "drop") return;
      const paths = payload.paths.filter(isImagePath);
      if (paths.length) void ui.attempt(readDropped(paths)).then((list) => list && latest.current.addFiles(list));
    });
    return () => {
      window.removeEventListener("keydown", onKey);
      for (const type of ["copy", "cut", "paste"] as const) window.removeEventListener(type, onClip);
      void sub.then((off) => off());
    };
  }, [ui]);

  const button = (label: string, icon: ReactNode, onClick: () => void, o: { pressed?: boolean; disabled?: boolean } = {}) => (
    <button className="icon" title={label} aria-label={label} aria-pressed={o.pressed} disabled={o.disabled} onClick={onClick}>{icon}</button>
  );
  const pickColor = (hex: string) => {
    setColor(hex);
    if (tool === "eraser" || tool === "picker") setTool("pencil");
  };
  const swatch = (s: string) => (
    <button key={s} style={{ background: s }} title={s} aria-label={`색 ${s}`} aria-pressed={s === color} onClick={() => pickColor(s)} />
  );
  const extra = used.filter((s) => !SWATCHES.includes(s));
  const filledActions = anims.filter((a) => a.action !== action && a.frames.length).map((a) => a.action);
  const other = standIn(c, action);
  const canFill = countOf(c, "idle") > 0;

  return (
    <div className="editor">
      <header className="page-head">
        <button className="icon" aria-label="라이브러리로" title="라이브러리로" onClick={async () => { await queue.current; if (!unsaved(history.current()) || (await confirmDiscard())) onClose(); }}>
          <ArrowLeft size={18} />
        </button>
        <input className="title-input" aria-label="캐릭터 이름" maxLength={80} value={c.name} placeholder="이름 없음" onChange={(e) => patch({ name: e.target.value }, "name")} />
        <div className="tabs">
          <button aria-pressed={tab === "frames"} onClick={() => setTab("frames")}>그림과 동작</button>
          <button aria-pressed={tab === "behavior"} onClick={() => setTab("behavior")}>성격과 정보</button>
        </div>
        <div className="segmented" role="group" aria-label="편집 모드">
          <button aria-pressed={!pro} title="자주 쓰는 도구만 보여 줍니다" onClick={() => switchMode(false)}>간편</button>
          <button aria-pressed={pro} title="모든 도구와 수치를 보여 줍니다" onClick={() => switchMode(true)}>전문가</button>
        </div>
        {button("실행 취소 (Ctrl+Z)", <Undo2 size={18} />, () => step(true), { disabled: !history.canUndo })}
        {button("다시 실행 (Ctrl+Y)", <Redo2 size={18} />, () => step(false), { disabled: !history.canRedo })}
        {button("단축키", <Keyboard size={18} />, () => setDialog("help"))}
        <button disabled={!dirty || busy} title="저장 (Ctrl+S)" onClick={() => void save().then((s) => s && ui.toast("저장했습니다."))}><Save size={16} /> {dirty ? "저장" : "저장됨"}</button>
        <button className="primary" disabled={busy} title="저장하고 바탕화면에서 움직여 봅니다" onClick={() => void tryOut()}><Play size={16} /> <span><span className="long">바탕화면에서 </span>보기</span></button>
      </header>

      {tab === "behavior" ? (
        <BehaviorPanel character={c} pro={pro} height={action === "idle" ? pixels?.height : undefined} onChange={(p) => patch(p, Object.keys(p).join())} />
      ) : (
        <div className="workspace">
          <aside className="actions">
            {anims.map((a) => (
              <div className="action-item" key={a.action}>
                <button className="action-main" title={actionHint(a.action)} aria-current={a.action === action} onClick={() => goTo(a.action, 0)}>
                  <span className="mini">{a.frames[0] ? <Thumb hash={a.frames[0].image} pixelated={c.pixelated} /> : <Plus size={14} />}</span>
                  <span>{actionLabel(a.action)}</span><small>{a.frames.length || ""}</small>
                </button>
                {a.action !== "idle" && (
                  <button
                    className="action-remove" title={`'${actionLabel(a.action)}' 동작 지우기`}
                    aria-label={`'${actionLabel(a.action)}' 동작 지우기`} onClick={() => void removeAction(a.action)}
                  >
                    <X size={13} />
                  </button>
                )}
              </div>
            ))}
            {missing.length > 0 && (
              <button className="fill" disabled={!canFill || busy} title="대기 그림으로 아직 그림이 없는 동작을 모두 만듭니다" onClick={() => void autoFill(missing)}>
                <WandSparkles size={16} /> 빈 동작 {missing.length}개<br />자동으로 채우기
              </button>
            )}
            <div className="action-add">
              {availableBuiltin.length > 0 && (
                <select
                  aria-label="기본 동작 추가" value="" disabled={existingActions.length >= MAX_ACTIONS}
                  title={existingActions.length >= MAX_ACTIONS ? `동작은 ${MAX_ACTIONS}개까지 쓸 수 있습니다.` : undefined}
                  onChange={(e) => { addAction(e.target.value as Action); e.target.value = ""; }}
                >
                  <option value="" disabled>기본 동작 추가…</option>
                  {availableBuiltin.map((a) => <option key={a.id} value={a.id}>{a.label}</option>)}
                </select>
              )}
              <form onSubmit={(e) => { e.preventDefault(); addNewAction(); }}>
                <input
                  aria-label="새 동작 이름" placeholder="새 동작 (예: 춤추기)" value={newActionName}
                  onChange={(e) => setNewActionName(e.target.value)}
                />
                <button type="submit" disabled={!newActionName.trim() || !!newActionProblem} title="새 이름의 동작을 더합니다">
                  <Plus size={14} /> 추가
                </button>
              </form>
              {newActionProblem && <small className="field-error">{newActionProblem}</small>}
            </div>
          </aside>

          <section className="canvas-area">
            <div className="toolbar">
              {TOOLS.filter((t) => pro || !t.pro).map((t) => (
                <button key={t.id} className="icon" aria-pressed={tool === t.id} aria-label={t.label} title={`${t.label} (${t.key.toUpperCase()})`} onClick={() => setTool(t.id)}>
                  {t.icon}
                </button>
              ))}
              <i />
              <select aria-label="붓 크기" title="붓 크기 ( [ 와 ] )" value={size} onChange={(e) => setSize(Number(e.target.value))}>
                {SIZES.map((n) => <option key={n} value={n}>{n}px</option>)}
              </select>
              {tool === "brush" && (
                <select aria-label="붓 불투명도" title="붓 불투명도" value={opacity} onChange={(e) => setOpacity(Number(e.target.value))}>
                  {OPACITIES.map((n) => <option key={n} value={n}>{Math.round(n * 100)}%</option>)}
                </select>
              )}
              {pro && (tool === "rect" || tool === "ellipse") && <button aria-pressed={filled} onClick={() => setFilled(!filled)}>속 채우기</button>}
              {pro && tool === "fill" && <button aria-pressed={everywhere} title="이어지지 않은 곳의 같은 색도 모두 바꿉니다" onClick={() => setEverywhere(!everywhere)}>떨어진 곳도</button>}
              {pro && button("좌우 대칭으로 그리기", <SquareSplitHorizontal size={18} />, () => setSymmetry(!symmetry), { pressed: symmetry })}
              <i />
              {button("좌우 뒤집기", <CaretsToAxisDashedVertical size={18} />, () => commitPixels(flipX(pixels!)), { disabled: !pixels })}
              {pro && button("상하 뒤집기", <CaretsToAxisDashedHorizontal size={18} />, () => commitPixels(flipY(pixels!)), { disabled: !pixels })}
              {button("색 바꾸기", <Palette size={18} />, () => setDialog("recolor"), { disabled: !used.length })}
              {pro && button("그림판 크기 바꾸기", <Scaling size={18} />, () => setDialog("resize"), { disabled: !pixels })}
              <i />
              {button("앞뒤 프레임 비쳐 보기", <Layers size={18} />, () => setOnionOn(!onionOn), { pressed: onionOn })}
              {pro && button("격자", <Grid3x3 size={18} />, () => setGrid(!grid), { pressed: grid })}
              {button("밝은 배경에서 보기", <Contrast size={18} />, () => setLight(!light), { pressed: light })}
              {button("축소 (Ctrl+휠)", <ZoomOut size={18} />, () => stepZoom(-1))}
              <output>{zoom * 100}%</output>
              {button("확대 (Ctrl+휠)", <ZoomIn size={18} />, () => stepZoom(1))}
            </div>
            <div className="swatches">
              <input type="color" aria-label="색 직접 고르기" title="색 직접 고르기" value={color} onChange={(e) => pickColor(e.target.value)} />
              {SWATCHES.map(swatch)}
              {extra.length > 0 && <><i /><small>그림의 색</small>{extra.map(swatch)}</>}
            </div>
            <Viewport zoom={zoom} onZoom={stepZoom}>
              {frame && pixels ? (
                <PixelCanvas
                  pixels={pixels} onion={onionOn ? onion : []} anchor={{ x: frame.anchorX, y: frame.anchorY }}
                  surface={action === "climb" ? "wall" : action === "ceiling" ? "ceiling" : "floor"} showAnchor={pro}
                  selection={selection} tool={tool} color={color} size={size} filled={filled} everywhere={everywhere} symmetry={symmetry}
                  opacity={opacity} smooth={!c.pixelated}
                  zoom={zoom} grid={grid} light={light} status={status}
                  onStroke={commitPixels} onPick={pickColor} onSelect={select} onLift={lift} onDrop={drop}
                  onAnchor={(anchorX, anchorY) => updateFrame({ anchorX, anchorY })}
                />
              ) : !frame ? (
                <div className="empty">
                  <h2>'{current.label}' 동작의 그림이 없습니다</h2>
                  <p>{current.hint}</p>
                  <p>{other ? `지금은 '${actionLabel(other)}' 그림을 대신 씁니다.` : action === "idle" ? "가장 먼저 그려야 하는 동작입니다." : "그림을 넣기 전에는 이 동작을 하지 않습니다."}</p>
                  {canFill && <button className="primary" disabled={busy} onClick={() => void autoFill([action])}><WandSparkles size={16} /> 대기 그림으로 자동으로 만들기</button>}
                  <div className="button-row">
                    <button onClick={() => (canFill ? void enqueue(async () => { const f = history.current().animations.find((a) => a.action === "idle")!.frames[0]; updateAnim((a) => ({ ...a, frames: [{ ...f }] })); }) : setDialog("size"))}>
                      <Pencil size={16} /> {canFill ? "대기 그림을 고쳐 그리기" : "직접 그리기"}
                    </button>
                    <button onClick={() => files.current?.click()}><ImagePlus size={16} /> 이미지 넣기</button>
                  </div>
                </div>
              ) : null}
            </Viewport>
            <div className="status">
              <span className="ellipsis">{shownTool.hint}</span>
              <span ref={status} />
              {pixels && <span>{pixels.width}×{pixels.height}</span>}
            </div>
            <Timeline
              frames={anim.frames} index={index} detailed={pro} pixelated={c.pixelated} onSelect={(i) => goTo(action, i)} onMove={(a, b) => void move(a, b)}
              onBlank={() => (pixels ? void addTo(action, [blank(pixels.width, pixels.height)]) : setDialog("size"))}
              onImages={() => files.current?.click()} onSheet={() => sheetFile.current?.click()}
              onDuplicate={() => void duplicate()} onDelete={() => void remove()}
            />
          </section>

          <aside className="inspector">
            <h2>{current.label} 미리보기</h2>
            <div className={`stage${light ? " light" : ""}`}><Player frames={anim.frames} looped={anim.looped} pixelated={c.pixelated} playing={playing} /></div>
            {frame && (
              <>
                <div className="tempo">
                  {button(playing ? "멈추기" : "재생", playing ? <Pause size={16} /> : <Play size={16} />, () => setPlaying(!playing))}
                  <button disabled={anim.frames.length < 2} onClick={() => tempo(1.25)}>느리게</button>
                  <button disabled={anim.frames.length < 2} onClick={() => tempo(0.8)}>빠르게</button>
                  <small>{(total / 1000).toFixed(1)}초</small>
                </div>
                {pro && <Toggle label="반복 재생" value={anim.looped} onChange={(looped) => updateAnim((a) => ({ ...a, looped }))} />}
                <button title="보이는 그림의 끝이 바닥, 벽, 천장에 닿게 합니다" onClick={() => void fitAnchor()}><Crosshair size={16} /> {{ climb: "벽", ceiling: "천장" }[action as string] ?? "바닥"}에 맞추기</button>
                {canFill && action !== "idle" && (
                  <button disabled={busy} onClick={() => void autoFill([action])}><WandSparkles size={16} /> 대기 그림으로 다시 만들기</button>
                )}
              </>
            )}
            <p className="muted">{current.hint}</p>
            {pro && frame && (
              <>
                <h2>프레임 {index + 1} / {anim.frames.length}</h2>
                <div className="fields">
                  <NumberField label="시간(ms)" min={10} max={60000} value={frame.durationMs} onChange={(durationMs) => updateFrame({ durationMs })} />
                  <NumberField label="기준점 X" min={-MAX_SIDE} max={MAX_SIDE * 2} value={frame.anchorX} onChange={(anchorX) => updateFrame({ anchorX })} />
                  <NumberField label="기준점 Y" min={-MAX_SIDE} max={MAX_SIDE * 2} value={frame.anchorY} onChange={(anchorY) => updateFrame({ anchorY })} />
                </div>
                <button onClick={() => updateAnim((a) => ({ ...a, frames: a.frames.map((f) => ({ ...f, durationMs: frame.durationMs })) }))}>시간을 모든 프레임에 적용</button>
                <button onClick={() => updateAnim((a) => ({ ...a, frames: a.frames.map((f) => ({ ...f, anchorX: frame.anchorX, anchorY: frame.anchorY })) }))}>기준점을 모든 프레임에 적용</button>
              </>
            )}
            {pro && filledActions.length > 0 && (
              <select aria-label="다른 동작의 프레임 가져오기" value="" onChange={(e) => void copyFrom(e.target.value as Action)}>
                <option value="" disabled>다른 동작의 프레임 가져오기…</option>
                {filledActions.map((a) => <option key={a} value={a}>{actionLabel(a)}</option>)}
              </select>
            )}
          </aside>
        </div>
      )}

      <input ref={files} type="file" accept="image/png,image/jpeg,image/gif,image/webp,image/bmp" multiple hidden onChange={(e) => { void addFiles([...(e.target.files ?? [])]); e.target.value = ""; }} />
      <input ref={sheetFile} type="file" accept="image/png,image/webp,image/bmp" hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) void ui.attempt(decode(f)).then(setSheet); e.target.value = ""; }} />
      {dialog === "size" && <SizeDialog onClose={() => setDialog(undefined)} onDone={(w, h) => { setDialog(undefined); void addTo(action, [blank(w, h)]); }} />}
      {dialog === "resize" && pixels && <ResizeDialog pixels={pixels} onClose={() => setDialog(undefined)} onDone={(r, scope) => { setDialog(undefined); select(undefined); resize(r, scope); }} />}
      {dialog === "recolor" && pixels && <RecolorDialog pixels={pixels} color={color} onClose={() => setDialog(undefined)} onDone={(from, to, scope) => { setDialog(undefined); void rewrite(scope, (p) => replaceColor(p, from, to)); }} />}
      {dialog === "help" && <HelpDialog onClose={() => setDialog(undefined)} />}
      {sheet && (
        <SheetDialog
          sheet={sheet} action={action}
          actions={[...ACTIONS.map((a) => a.id), ...anims.filter((a) => !isBuiltinAction(a.action)).map((a) => a.action)]}
          onClose={() => setSheet(undefined)}
          onDone={(groups) => { setSheet(undefined); for (const [target, list] of groups) void addTo(target, list); }}
        />
      )}
    </div>
  );
}
