import { getCurrentWindow } from "@tauri-apps/api/window";
import {
  ArrowLeft, ChevronLeft, ChevronRight, Copy, Crosshair, Eraser, CaretsToAxisDashedHorizontal, CaretsToAxisDashedVertical, Grid3x3,
  ImagePlus, Layers, PaintBucket, Pencil, Pipette, Plus, Redo2, Save, Scissors, Trash2, Undo2, ZoomIn, ZoomOut,
} from "lucide-react";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { Player } from "../../components/Player";
import { Modal, NumberField, Toggle, useUi } from "../../components/ui";
import { api } from "../../lib/api";
import { decode, loadPixels, storePixels, useImageUrl } from "../../lib/images";
import { blank, flipX, flipY, shift, sliceSheet, type Pixels } from "../../lib/pixels";
import { ACTIONS, type Action, type Animation, type Character, type Frame } from "../../lib/types";
import { BehaviorPanel } from "./BehaviorPanel";
import { PixelCanvas, type Tool } from "./PixelCanvas";
import { useHistory } from "./useHistory";

const ZOOMS = [0.25, 0.5, 1, 2, 3, 4, 6, 8, 12, 16, 24, 32];
const FRAME_SIZES = [32, 48, 64, 96, 128, 192, 256, 384, 512, 1024, 2048];
/** Rust의 MAX_IMAGE_SIDE와 같은 값 */
const MAX_SIDE = 2048;
/** 처음 열었을 때 캔버스가 대략 이 크기로 보이게 한다. */
const FIT_PX = 460;
const TOOLS: { id: Tool; label: string; key: string; icon: ReactNode }[] = [
  { id: "pencil", label: "연필", key: "b", icon: <Pencil size={18} /> },
  { id: "eraser", label: "지우개", key: "e", icon: <Eraser size={18} /> },
  { id: "fill", label: "채우기", key: "g", icon: <PaintBucket size={18} /> },
  { id: "picker", label: "색 추출", key: "i", icon: <Pipette size={18} /> },
  { id: "anchor", label: "기준점", key: "a", icon: <Crosshair size={18} /> },
];
const SWATCHES = [
  "#2b1b26", "#ffffff", "#8b8794", "#d97757", "#ee9c76", "#f2c14e", "#6fbf73", "#428a58", "#4e9ed9", "#7a6ad8", "#e07aa8", "#7b4b3a",
];

function Thumb({ hash }: { hash: string }) {
  return <img src={useImageUrl(hash)} alt="" draggable={false} />;
}

export function Editor({ initial, onClose }: { initial: Character; onClose: () => void }) {
  const ui = useUi();
  const history = useHistory(initial);
  const c = history.value;
  const [tab, setTab] = useState<"frames" | "behavior">("frames");
  const [action, setAction] = useState<Action>("idle");
  const [selected, setSelected] = useState(0);
  const [tool, setTool] = useState<Tool>("pencil");
  const [color, setColor] = useState("#d97757");
  const [size, setSize] = useState(1);
  const [zoom, setZoom] = useState(12);
  const [grid, setGrid] = useState(true);
  const [onionOn, setOnionOn] = useState(false);
  const [saving, setSaving] = useState(false);
  const [creating, setCreating] = useState(false);
  const [sheet, setSheet] = useState<Pixels>();
  const [loaded, setLoaded] = useState<{ hash: string; pixels: Pixels }>();
  const [onion, setOnion] = useState<Pixels>();
  const files = useRef<HTMLInputElement>(null);
  const sheetFile = useRef<HTMLInputElement>(null);
  /** 그림 저장은 비동기라 순서를 지켜 하나씩 처리한다. */
  const queue = useRef<Promise<unknown>>(Promise.resolve());

  const anim: Animation = c.animations.find((a) => a.action === action) ?? { action, looped: action !== "land", frames: [] };
  const index = Math.min(selected, Math.max(anim.frames.length - 1, 0));
  const frame = anim.frames[index] as Frame | undefined;
  const dirty = c !== history.saved;

  const patch = useCallback((p: Partial<Character>, merge?: string) => history.update((v) => ({ ...v, ...p }), merge), [history.update]);

  const updateAnim = useCallback(
    (fn: (a: Animation) => Animation, target: Action = action, merge?: string) =>
      history.update((v) => {
        const current = v.animations.find((a) => a.action === target) ?? { action: target, looped: target !== "land", frames: [] };
        const next = fn(current);
        const rest = v.animations.filter((a) => a.action !== target);
        // 순서를 고정해 저장 결과가 편집 순서에 따라 달라지지 않게 한다.
        const animations = ACTIONS.flatMap(({ id }) => (id === target ? [next] : rest.filter((a) => a.action === id)));
        return { ...v, animations };
      }, merge),
    [action, history.update],
  );
  const updateFrame = (p: Partial<Frame>, merge?: string) =>
    updateAnim((a) => ({ ...a, frames: a.frames.map((f, i) => (i === index ? { ...f, ...p } : f)) }), action, merge);

  // 선택한 프레임의 픽셀을 불러온다.
  const hash = frame?.image;
  useEffect(() => {
    if (!hash || loaded?.hash === hash) return;
    let live = true;
    void ui.attempt(loadPixels(hash)).then((p) => live && p && setLoaded({ hash, pixels: p }));
    return () => {
      live = false;
    };
  }, [hash, loaded?.hash, ui]);

  const pixels = loaded && loaded.hash === hash ? loaded.pixels : undefined;

  // 그림 크기가 달라질 때만 배율을 다시 맞춰, 사용자가 고른 배율을 지킨다.
  const side = pixels && Math.max(pixels.width, pixels.height);
  useEffect(() => {
    if (side) setZoom(ZOOMS.findLast((z) => z * side <= FIT_PX) ?? ZOOMS[0]);
  }, [side]);

  const onionHash = onionOn && index > 0 ? anim.frames[index - 1].image : undefined;
  useEffect(() => {
    setOnion(undefined);
    if (!onionHash) return;
    let live = true;
    void loadPixels(onionHash).then((p) => live && setOnion(p), () => {});
    return () => {
      live = false;
    };
  }, [onionHash]);

  // 바뀐 그림을 저장소에 넣고, 끝나면 그 프레임이 새 그림을 가리키게 한다.
  const commitPixels = (next: Pixels) => {
    if (!hash) return;
    const target = { action, index };
    setLoaded({ hash, pixels: next });
    queue.current = queue.current.then(async () => {
      const info = await ui.attempt(storePixels(next));
      if (!info) return;
      setLoaded((l) => (l?.pixels === next ? { hash: info.hash, pixels: next } : l));
      updateAnim(
        (a) => ({ ...a, frames: a.frames.map((f, i) => (i === target.index ? { ...f, image: info.hash } : f)) }),
        target.action,
      );
    });
  };

  const addFrames = async (list: Pixels[]) => {
    const made: Frame[] = [];
    for (const p of list) {
      const info = await ui.attempt(storePixels(p));
      if (!info) break;
      const base = frame;
      made.push({
        image: info.hash,
        durationMs: base?.durationMs ?? 150,
        anchorX: base?.anchorX ?? Math.round(p.width / 2),
        anchorY: base?.anchorY ?? (action === "ceiling" ? 0 : p.height),
      });
    }
    if (!made.length) return;
    const at = anim.frames.length ? index + 1 : 0;
    updateAnim((a) => ({ ...a, frames: [...a.frames.slice(0, at), ...made, ...a.frames.slice(at)] }));
    setSelected(at);
  };

  const pickImages = async (list: FileList | null) => {
    const picked: Pixels[] = [];
    for (const f of list ?? []) {
      const p = await ui.attempt(decode(f));
      if (p) picked.push(p);
    }
    await addFrames(picked);
  };

  const move = (d: number) => {
    const to = index + d;
    if (to < 0 || to >= anim.frames.length) return;
    updateAnim((a) => {
      const frames = [...a.frames];
      [frames[index], frames[to]] = [frames[to], frames[index]];
      return { ...a, frames };
    });
    setSelected(to);
  };

  const save = async () => {
    if (saving) return;
    setSaving(true);
    await queue.current;
    const value = history.current();
    const saved = await ui.attempt(api.saveCharacter(value));
    if (saved) {
      history.markSaved(value, saved);
      ui.toast("저장했습니다.");
    }
    setSaving(false);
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

  const shortcuts = (e: KeyboardEvent) => {
    if (document.querySelector("dialog[open]")) return;
    const ctrl = e.ctrlKey || e.metaKey;
    const key = e.key.toLowerCase();
    if (ctrl && key === "s") {
      e.preventDefault();
      void save();
      return;
    }
    if (e.target instanceof HTMLInputElement && e.target.type !== "range" && e.target.type !== "checkbox") return;
    if (e.target instanceof HTMLTextAreaElement) return;
    if (ctrl && (key === "z" || key === "y")) {
      e.preventDefault();
      if (key === "y" || e.shiftKey) history.redo();
      else history.undo();
    } else if (!ctrl && tab === "frames") {
      const t = TOOLS.find((x) => x.key === key);
      if (t) setTool(t.id);
    }
  };
  const latest = useRef(shortcuts);
  latest.current = shortcuts;
  useEffect(() => {
    const fn = (e: KeyboardEvent) => latest.current(e);
    window.addEventListener("keydown", fn);
    return () => window.removeEventListener("keydown", fn);
  }, []);

  const stepZoom = (d: number) => setZoom((z) => ZOOMS[Math.max(0, Math.min(ZOOMS.length - 1, ZOOMS.indexOf(z) + d))]);
  const current = ACTIONS.find((a) => a.id === action)!;

  return (
    <div className="editor">
      <header className="page-head">
        <button className="icon" aria-label="라이브러리로" title="라이브러리로" onClick={async () => (!dirty || (await confirmDiscard())) && onClose()}>
          <ArrowLeft size={18} />
        </button>
        <h1 className="ellipsis">{c.name || "이름 없음"}</h1>
        {dirty && <span className="muted">저장 안 됨</span>}
        <div className="tabs">
          <button aria-pressed={tab === "frames"} onClick={() => setTab("frames")}>프레임</button>
          <button aria-pressed={tab === "behavior"} onClick={() => setTab("behavior")}>정보와 행동</button>
        </div>
        <button className="icon" title="실행 취소 (Ctrl+Z)" aria-label="실행 취소" disabled={!history.canUndo} onClick={history.undo}><Undo2 size={18} /></button>
        <button className="icon" title="다시 실행 (Ctrl+Y)" aria-label="다시 실행" disabled={!history.canRedo} onClick={history.redo}><Redo2 size={18} /></button>
        <button className="primary" disabled={!dirty || saving} onClick={() => void save()}><Save size={16} /> 저장</button>
      </header>

      {tab === "behavior" ? (
        <BehaviorPanel character={c} onChange={(p) => patch(p, Object.keys(p).join())} />
      ) : (
        <div className="workspace">
          <aside className="actions">
            {ACTIONS.map((a) => {
              const n = c.animations.find((x) => x.action === a.id)?.frames.length ?? 0;
              return (
                <button key={a.id} aria-current={a.id === action} onClick={() => { setAction(a.id); setSelected(0); }}>
                  {a.label}<small>{n || "–"}</small>
                </button>
              );
            })}
          </aside>

          <section className="canvas-area">
            <div className="toolbar">
              {TOOLS.map((t) => (
                <button key={t.id} className="icon" aria-pressed={tool === t.id} aria-label={t.label} title={`${t.label} (${t.key.toUpperCase()})`} onClick={() => setTool(t.id)}>
                  {t.icon}
                </button>
              ))}
              <input type="color" aria-label="색" value={color} onChange={(e) => setColor(e.target.value)} />
              <select aria-label="붓 크기" value={size} onChange={(e) => setSize(Number(e.target.value))}>
                {[1, 2, 3, 4, 6, 8, 12, 16, 32, 64].map((n) => <option key={n} value={n}>{n}px</option>)}
              </select>
              <i />
              <button className="icon" title="좌우 뒤집기" aria-label="좌우 뒤집기" disabled={!pixels} onClick={() => commitPixels(flipX(pixels!))}><CaretsToAxisDashedVertical size={18} /></button>
              <button className="icon" title="상하 뒤집기" aria-label="상하 뒤집기" disabled={!pixels} onClick={() => commitPixels(flipY(pixels!))}><CaretsToAxisDashedHorizontal size={18} /></button>
              <button className="icon" title="왼쪽으로 1px" aria-label="왼쪽으로 1px" disabled={!pixels} onClick={() => commitPixels(shift(pixels!, -1, 0))}><ChevronLeft size={18} /></button>
              <button className="icon" title="오른쪽으로 1px" aria-label="오른쪽으로 1px" disabled={!pixels} onClick={() => commitPixels(shift(pixels!, 1, 0))}><ChevronRight size={18} /></button>
              <i />
              <button className="icon" title="격자" aria-label="격자" aria-pressed={grid} onClick={() => setGrid(!grid)}><Grid3x3 size={18} /></button>
              <button className="icon" title="이전 프레임 비쳐 보기" aria-label="이전 프레임 비쳐 보기" aria-pressed={onionOn} onClick={() => setOnionOn(!onionOn)}><Layers size={18} /></button>
              <button className="icon" title="축소" aria-label="축소" onClick={() => stepZoom(-1)}><ZoomOut size={18} /></button>
              <output>{zoom * 100}%</output>
              <button className="icon" title="확대" aria-label="확대" onClick={() => stepZoom(1)}><ZoomIn size={18} /></button>
            </div>
            <div className="swatches">
              {SWATCHES.map((s) => (
                <button key={s} style={{ background: s }} aria-label={`색 ${s}`} aria-pressed={s === color} onClick={() => { setColor(s); if (tool === "eraser" || tool === "picker") setTool("pencil"); }} />
              ))}
            </div>
            <div className="viewport">
              {frame && pixels ? (
                <PixelCanvas
                  pixels={pixels} onion={onion} anchor={{ x: frame.anchorX, y: frame.anchorY }}
                  tool={tool} color={color} size={size} zoom={zoom} grid={grid}
                  onStroke={commitPixels}
                  onPick={(hex) => { setColor(hex); setTool("pencil"); }}
                  onAnchor={(anchorX, anchorY) => updateFrame({ anchorX, anchorY })}
                />
              ) : !frame ? (
                <div className="empty">
                  <p>'{current.label}' 동작에 프레임이 없습니다.</p>
                  <button className="primary" onClick={() => files.current?.click()}><ImagePlus size={16} /> 이미지 추가</button>
                  <button onClick={() => setCreating(true)}><Plus size={16} /> 빈 프레임</button>
                </div>
              ) : null}
            </div>
            <div className="strip">
              <ol>
                {anim.frames.map((f, i) => (
                  <li key={i}>
                    <button aria-current={i === index} aria-label={`프레임 ${i + 1}`} onClick={() => setSelected(i)}>
                      <Thumb hash={f.image} />
                      <small>{f.durationMs}ms</small>
                    </button>
                  </li>
                ))}
              </ol>
              <button className="icon" title="이미지 추가" aria-label="이미지 추가" onClick={() => files.current?.click()}><ImagePlus size={18} /></button>
              <button className="icon" title="시트 잘라 넣기" aria-label="시트 잘라 넣기" onClick={() => sheetFile.current?.click()}><Scissors size={18} /></button>
              <button className="icon" title="빈 프레임 추가" aria-label="빈 프레임 추가" onClick={() => (pixels ? void addFrames([blank(pixels.width, pixels.height)]) : setCreating(true))}><Plus size={18} /></button>
            </div>
          </section>

          <aside className="inspector">
            <h2>{current.label}</h2>
            <p className="muted">{current.hint}</p>
            <div className="stage"><Player frames={anim.frames} looped={anim.looped} pixelated={c.pixelated} /></div>
            <Toggle label="반복 재생" value={anim.looped} onChange={(looped) => updateAnim((a) => ({ ...a, looped }))} />
            {frame && (
              <>
                <h2>프레임 {index + 1} / {anim.frames.length}</h2>
                <div className="fields">
                  <NumberField label="시간(ms)" min={10} max={60000} value={frame.durationMs} onChange={(durationMs) => updateFrame({ durationMs })} />
                  <NumberField label="기준점 X" min={-MAX_SIDE} max={MAX_SIDE * 2} value={frame.anchorX} onChange={(anchorX) => updateFrame({ anchorX })} />
                  <NumberField label="기준점 Y" min={-MAX_SIDE} max={MAX_SIDE * 2} value={frame.anchorY} onChange={(anchorY) => updateFrame({ anchorY })} />
                </div>
                <div className="button-row">
                  <button className="icon" title="앞으로" aria-label="앞으로 옮기기" disabled={index === 0} onClick={() => move(-1)}><ChevronLeft size={16} /></button>
                  <button className="icon" title="뒤로" aria-label="뒤로 옮기기" disabled={index === anim.frames.length - 1} onClick={() => move(1)}><ChevronRight size={16} /></button>
                  <button className="icon" title="프레임 복제" aria-label="프레임 복제" onClick={() => { updateAnim((a) => ({ ...a, frames: [...a.frames.slice(0, index + 1), { ...frame }, ...a.frames.slice(index + 1)] })); setSelected(index + 1); }}><Copy size={16} /></button>
                  <button className="icon" title="프레임 삭제" aria-label="프레임 삭제" onClick={() => { updateAnim((a) => ({ ...a, frames: a.frames.filter((_, i) => i !== index) })); setSelected(Math.max(0, index - 1)); }}><Trash2 size={16} /></button>
                </div>
                <button onClick={() => updateAnim((a) => ({ ...a, frames: a.frames.map((f) => ({ ...f, durationMs: frame.durationMs, anchorX: frame.anchorX, anchorY: frame.anchorY })) }))}>
                  시간과 기준점을 모든 프레임에 적용
                </button>
              </>
            )}
          </aside>
        </div>
      )}

      <input ref={files} type="file" accept="image/png,image/gif,image/webp,image/bmp" multiple hidden onChange={(e) => { void pickImages(e.target.files).finally(() => (e.target.value = "")); }} />
      <input ref={sheetFile} type="file" accept="image/png,image/webp,image/bmp" hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) void ui.attempt(decode(f)).then(setSheet); e.target.value = ""; }} />
      {creating && <SizeDialog onClose={() => setCreating(false)} onDone={(w, h) => { setCreating(false); void addFrames([blank(w, h)]); }} />}
      {sheet && <SheetDialog sheet={sheet} onClose={() => setSheet(undefined)} onDone={(cells) => { setSheet(undefined); void addFrames(cells); }} />}
    </div>
  );
}

function SizeDialog({ onClose, onDone }: { onClose: () => void; onDone: (w: number, h: number) => void }) {
  const [w, setW] = useState(64);
  const [h, setH] = useState(64);
  return (
    <Modal title="빈 프레임 크기" onClose={onClose}>
      <p className="muted">단순한 도트는 32~64px, 세밀한 캐릭터는 128~512px가 알맞습니다. 1024px부터는 메모리를 많이 씁니다.</p>
      <div className="size-presets">
        {FRAME_SIZES.map((n) => (
          <button key={n} aria-pressed={w === n && h === n} onClick={() => { setW(n); setH(n); }}>{n}</button>
        ))}
      </div>
      <div className="fields">
        <NumberField label="너비(px)" min={1} max={MAX_SIDE} value={w} onChange={setW} />
        <NumberField label="높이(px)" min={1} max={MAX_SIDE} value={h} onChange={setH} />
      </div>
      <div className="modal-actions">
        <button onClick={onClose}>취소</button>
        <button className="primary" onClick={() => onDone(w, h)}>만들기</button>
      </div>
    </Modal>
  );
}

function SheetDialog({ sheet, onClose, onDone }: { sheet: Pixels; onClose: () => void; onDone: (cells: Pixels[]) => void }) {
  const [columns, setColumns] = useState(4);
  const [rows, setRows] = useState(1);
  const w = Math.floor(sheet.width / columns);
  const h = Math.floor(sheet.height / rows);
  const cells = sliceSheet(sheet, columns, rows);
  return (
    <Modal title="스프라이트 시트 자르기" onClose={onClose}>
      <p className="muted">시트 {sheet.width}×{sheet.height} → 한 칸 {w}×{h}, 프레임 {cells.length}개 (빈 칸 제외)</p>
      <div className="fields">
        <NumberField label="가로 칸 수" min={1} max={64} value={columns} onChange={setColumns} />
        <NumberField label="세로 칸 수" min={1} max={64} value={rows} onChange={setRows} />
      </div>
      <div className="modal-actions">
        <button onClick={onClose}>취소</button>
        <button className="primary" disabled={!cells.length} onClick={() => onDone(cells)}>자르기</button>
      </div>
    </Modal>
  );
}
