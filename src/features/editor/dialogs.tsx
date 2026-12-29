import { useEffect, useMemo, useState } from "react";
import { Modal, NumberField, Toggle } from "../../components/ui";
import { toPng } from "../../lib/images";
import { sliceGrid, usedColors, type Pixels } from "../../lib/pixels";
import { ACTIONS, actionLabel, type Action } from "../../lib/types";

const FRAME_SIZES = [32, 48, 64, 96, 128, 192, 256, 384, 512, 1024];
/** Rust의 MAX_IMAGE_SIDE와 같은 값 */
export const MAX_SIDE = 2048;

export function SizeDialog({ onClose, onDone }: { onClose: () => void; onDone: (w: number, h: number) => void }) {
  const [w, setW] = useState(64);
  const [h, setH] = useState(64);
  return (
    <Modal title="그림판 크기" onClose={onClose}>
      <p className="muted">처음이라면 32~64px가 그리기 쉽습니다. 세밀한 캐릭터는 128~512px가 알맞습니다.</p>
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

export type Scope = "frame" | "action" | "all";
const SCOPES: { id: Scope; label: string }[] = [
  { id: "frame", label: "이 프레임" }, { id: "action", label: "이 동작" }, { id: "all", label: "모든 동작" },
];
function ScopeRow({ value, onChange }: { value: Scope; onChange: (s: Scope) => void }) {
  return (
    <div className="option">
      <span>바꿀 곳</span>
      <div className="button-row">
        {SCOPES.map((s) => <button key={s.id} aria-pressed={s.id === value} onClick={() => onChange(s.id)}>{s.label}</button>)}
      </div>
    </div>
  );
}

export interface Resize { width: number; height: number; stretch: boolean; alignX: number; alignY: number }

export function ResizeDialog({ pixels, onClose, onDone }: { pixels: Pixels; onClose: () => void; onDone: (r: Resize, scope: Scope) => void }) {
  const [width, setWidth] = useState(pixels.width);
  const [height, setHeight] = useState(pixels.height);
  const [stretch, setStretch] = useState(false);
  const [align, setAlign] = useState([0.5, 1]);
  const [scope, setScope] = useState<Scope>("action");
  return (
    <Modal title="그림판 크기 바꾸기" onClose={onClose}>
      <p className="muted">지금 {pixels.width}×{pixels.height}px. 기준점도 그림을 따라 옮겨집니다.</p>
      <div className="fields">
        <NumberField label="너비(px)" min={1} max={MAX_SIDE} value={width} onChange={setWidth} />
        <NumberField label="높이(px)" min={1} max={MAX_SIDE} value={height} onChange={setHeight} />
      </div>
      <Toggle label="그림도 함께 늘이기" hint="끄면 여백만 늘거나 잘립니다." value={stretch} onChange={setStretch} />
      {!stretch && (
        <div className="option">
          <span>그림을 붙일 자리</span>
          <div className="align">
            {[0, 0.5, 1].flatMap((y) => [0, 0.5, 1].map((x) => (
              <button
                key={`${x}${y}`} aria-label={`${["위", "가운데", "아래"][y * 2]} ${["왼쪽", "가운데", "오른쪽"][x * 2]}`}
                aria-pressed={align[0] === x && align[1] === y} onClick={() => setAlign([x, y])}
              />
            )))}
          </div>
        </div>
      )}
      <ScopeRow value={scope} onChange={setScope} />
      <div className="modal-actions">
        <button onClick={onClose}>취소</button>
        <button className="primary" onClick={() => onDone({ width, height, stretch, alignX: align[0], alignY: align[1] }, scope)}>바꾸기</button>
      </div>
    </Modal>
  );
}

export function RecolorDialog({ pixels, color, onClose, onDone }: {
  pixels: Pixels; color: string; onClose: () => void; onDone: (from: string, to: string, scope: Scope) => void;
}) {
  const colors = useMemo(() => usedColors(pixels, 40), [pixels]);
  const [from, setFrom] = useState(colors[0]);
  const [to, setTo] = useState(color);
  const [scope, setScope] = useState<Scope>("all");
  return (
    <Modal title="색 바꾸기" onClose={onClose}>
      <p className="muted">그림에 쓴 색을 고르면 같은 색을 한꺼번에 바꿉니다.</p>
      <div className="swatches wrap">
        {colors.map((c) => <button key={c} style={{ background: c }} title={c} aria-label={`바꿀 색 ${c}`} aria-pressed={c === from} onClick={() => setFrom(c)} />)}
      </div>
      <div className="recolor">
        <span style={{ background: from }} /> → <input type="color" aria-label="새 색" value={to} onChange={(e) => setTo(e.target.value)} />
      </div>
      <ScopeRow value={scope} onChange={setScope} />
      <div className="modal-actions">
        <button onClick={onClose}>취소</button>
        <button className="primary" disabled={!from || from === to} onClick={() => onDone(from, to, scope)}>바꾸기</button>
      </div>
    </Modal>
  );
}

/** 칸 크기를 짐작한다. 흔한 크기로 나누어떨어지면 그 크기, 아니면 정사각형 한 줄로 본다. */
export function guessGrid(width: number, height: number): [number, number] {
  if (width % height === 0 && width > height) return [Math.min(width / height, 64), 1];
  const size = [256, 192, 128, 96, 64, 48, 32, 24, 16].find((n) => width % n === 0 && height % n === 0 && (width > n || height > n));
  return size ? [Math.min(width / size, 64), Math.min(height / size, 64)] : [Math.max(1, Math.min(Math.round(width / height), 64)), 1];
}

export function SheetDialog({ sheet, action, actions = ACTIONS.map((a) => a.id), onClose, onDone }: {
  sheet: Pixels;
  /** 모든 줄을 넣을 동작. 없으면 줄마다 다른 동작으로 시작한다. */
  action?: Action;
  /** 고를 수 있는 동작. 기본 동작과 캐릭터의 사용자 동작을 넘긴다. */
  actions?: Action[];
  onClose: () => void;
  onDone: (groups: [Action, Pixels[]][]) => void;
}) {
  const [[columns, rows], setGrid] = useState(() => guessGrid(sheet.width, sheet.height));
  const [targets, setTargets] = useState<Record<number, Action | "">>({});
  const [off, setOff] = useState<ReadonlySet<string>>(new Set());
  const [url, setUrl] = useState<string>();
  useEffect(() => {
    let made: string | undefined;
    let live = true;
    void toPng(sheet).then((b) => live && setUrl((made = URL.createObjectURL(b))));
    return () => {
      live = false;
      if (made) URL.revokeObjectURL(made);
    };
  }, [sheet]);
  const cells = useMemo(() => sliceGrid(sheet, columns, rows), [sheet, columns, rows]);
  const target = (r: number) => targets[r] ?? action ?? actions[r] ?? "";
  const resize = (c: number, r: number) => {
    setGrid([c, r]);
    setOff(new Set());
  };

  const groups = new Map<Action, Pixels[]>();
  cells.forEach((row, r) => {
    const to = target(r);
    const picked = row.filter((p, c): p is Pixels => !!p && !off.has(`${r},${c}`));
    if (to && picked.length) groups.set(to, [...(groups.get(to) ?? []), ...picked]);
  });
  const count = [...groups.values()].reduce((n, g) => n + g.length, 0);
  // 나누어떨어지지 않으면 남는 끝부분은 잘린다. 격자를 실제로 자르는 곳에 맞춘다.
  const used = [(Math.floor(sheet.width / columns) * columns) / sheet.width, (Math.floor(sheet.height / rows) * rows) / sheet.height];

  return (
    <Modal title="스프라이트 시트 자르기" className="wide" onClose={onClose}>
      <p className="muted">
        한 칸 {Math.floor(sheet.width / columns)}×{Math.floor(sheet.height / rows)}px. 칸을 누르면 빼거나 다시 넣고, 줄마다 어떤 동작인지 고를 수 있습니다.
      </p>
      <div className="fields row">
        <NumberField label="가로 칸 수" min={1} max={64} value={columns} onChange={(v) => resize(v, rows)} />
        <NumberField label="세로 칸 수" min={1} max={64} value={rows} onChange={(v) => resize(columns, v)} />
      </div>
      <div className="sheet">
        <div className="sheet-body" style={{ gridTemplateRows: `repeat(${rows}, minmax(38px, 1fr))` }}>
          {cells.map((_, r) => (
            <select key={r} aria-label={`${r + 1}번째 줄의 동작`} value={target(r)} onChange={(e) => setTargets((t) => ({ ...t, [r]: e.target.value as Action | "" }))}>
              <option value="">넣지 않음</option>
              {actions.map((id) => <option key={id} value={id}>{actionLabel(id)}</option>)}
            </select>
          ))}
        </div>
        <div className="sheet-image" style={{ aspectRatio: `${sheet.width} / ${sheet.height}`, minHeight: rows * 38 }}>
          {url && <img src={url} alt="" />}
          <div style={{ width: `${used[0] * 100}%`, height: `${used[1] * 100}%`, gridTemplateColumns: `repeat(${columns}, 1fr)`, gridTemplateRows: `repeat(${rows}, 1fr)` }}>
            {cells.flatMap((row, r) => row.map((p, c) => {
              const id = `${r},${c}`;
              return (
                <button
                  key={id} disabled={!p} aria-label={`${r + 1}줄 ${c + 1}칸`} aria-pressed={!!p && !!target(r) && !off.has(id)}
                  onClick={() => setOff((s) => {
                    const next = new Set(s);
                    if (!next.delete(id)) next.add(id);
                    return next;
                  })}
                />
              );
            }))}
          </div>
        </div>
      </div>
      <div className="modal-actions">
        <button onClick={onClose}>취소</button>
        <button className="primary" disabled={!count} onClick={() => onDone([...groups])}>프레임 {count}개 넣기</button>
      </div>
    </Modal>
  );
}

const KEYS: [string, string][] = [
  ["B / P / E / G / I", "연필 / 부드러운 붓 / 지우개 / 채우기 / 색 추출"], ["V", "그림 옮기기"], ["M", "영역 선택 (전문가)"],
  ["L / U / O", "직선 / 사각형 / 원 (전문가)"], ["A", "기준점 (전문가)"], ["[  ]", "붓 크기 줄이기 / 키우기"],
  ["오른쪽 버튼", "연필이나 부드러운 붓을 쓰다가 바로 지우기"], ["Alt + 클릭", "색 추출"],
  ["Ctrl + 휠", "확대와 축소"], ["Space + 끌기", "화면 옮기기"], [",  .", "이전 / 다음 프레임"], ["방향키", "그림이나 선택 영역을 1px 옮기기 (옮기기, 선택 도구)"],
  ["Ctrl + C / X / V", "복사 / 잘라내기 / 붙여넣기"], ["Delete", "선택 영역 지우기, 선택이 없으면 프레임 삭제"], ["Ctrl + D", "프레임 복제"],
  ["Ctrl + Z / Y", "실행 취소 / 다시 실행"], ["Ctrl + S", "저장"],
];
export function HelpDialog({ onClose }: { onClose: () => void }) {
  return (
    <Modal title="단축키" className="wide" onClose={onClose}>
      <dl className="keys">{KEYS.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
      <div className="modal-actions"><button className="primary" autoFocus onClick={onClose}>닫기</button></div>
    </Modal>
  );
}
