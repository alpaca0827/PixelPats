import { useEffect, useState } from "react";
import { NumberField, Slider, Toggle } from "../../components/ui";
import { Player } from "../../components/Player";
import { preview } from "../../lib/animation";
import { api } from "../../lib/api";
import type { Behavior, Character, Weights } from "../../lib/types";

const WEIGHTS: [keyof Weights, string][] = [
  ["idle", "대기"], ["walk", "걷기"], ["run", "달리기"], ["sit", "앉기"], ["sleep", "잠자기"], ["climb", "벽 오르기"],
];

const NATURES: { name: string; body: string; speed: number; weights: Weights }[] = [
  { name: "느긋한", body: "주로 서 있거나 앉아 쉬고 천천히 걷습니다.", speed: 40, weights: { idle: 5, walk: 3, run: 0, sit: 4, sleep: 1, climb: 0.5 } },
  { name: "균형 잡힌", body: "골고루 움직입니다.", speed: 60, weights: { idle: 3, walk: 5, run: 1, sit: 2, sleep: 0.5, climb: 2 } },
  { name: "활발한", body: "쉬지 않고 걷고 뛰어다닙니다.", speed: 100, weights: { idle: 1, walk: 5, run: 5, sit: 0.5, sleep: 0, climb: 3 } },
  { name: "잠꾸러기", body: "틈만 나면 앉거나 잠듭니다.", speed: 35, weights: { idle: 2, walk: 1.5, run: 0, sit: 3, sleep: 5, climb: 0 } },
  { name: "탐험가", body: "벽과 천장을 자주 오릅니다.", speed: 75, weights: { idle: 1, walk: 5, run: 1, sit: 0.5, sleep: 0.5, climb: 10 } },
];
const same = (b: Behavior, n: (typeof NATURES)[number]) =>
  b.speed === n.speed && WEIGHTS.every(([k]) => b.weights[k] === n.weights[k]);

export function BehaviorPanel({ character: c, height, pro, onChange }: {
  character: Character;
  /** 대기 그림의 높이(px). 바탕화면에서 보일 크기를 어림하는 데 쓴다. */
  height: number | undefined;
  pro: boolean;
  onChange: (patch: Partial<Character>) => void;
}) {
  const b = c.behavior;
  const [others, setOthers] = useState<Character[]>([]);
  useEffect(() => {
    api.listCharacters().then(setOthers, () => setOthers([]));
  }, []);
  const set = (patch: Partial<Behavior>) => onChange({ behavior: { ...b, ...patch } });
  const has = (a: string) => a === "idle" || c.animations.some((x) => x.action === a && x.frames.length > 0);
  const anim = preview(c);
  const total = WEIGHTS.filter(([k]) => k !== "climb" && has(k)).reduce((n, [k]) => n + b.weights[k], 0);
  return (
    <div className="settings">
      <section className="panel">
        <h2>기본 정보</h2>
        <div className="profile">
          <div className="stage">{anim && <Player frames={anim.frames} looped={anim.looped} pixelated={c.pixelated} />}</div>
          <div>
            <label className="field">이름<input maxLength={80} value={c.name} onChange={(e) => onChange({ name: e.target.value })} /></label>
            <label className="field">만든이<input maxLength={80} value={c.author} onChange={(e) => onChange({ author: e.target.value })} /></label>
          </div>
        </div>
        <label className="field">설명<textarea rows={2} maxLength={1000} value={c.description} onChange={(e) => onChange({ description: e.target.value })} /></label>
      </section>
      <section className="panel">
        <h2>성격</h2>
        <p className="muted">고르면 움직이는 빠르기와 행동 빈도가 정해집니다.{pro && " 아래에서 자세히 고칠 수 있습니다."}</p>
        <div className="natures">
          {NATURES.map((n) => (
            <button key={n.name} aria-pressed={same(b, n)} onClick={() => set({ speed: n.speed, weights: n.weights })}>
              <strong>{n.name}</strong><small>{n.body}</small>
            </button>
          ))}
        </div>
      </section>
      <section className="panel">
        <h2>모습</h2>
        <Slider
          label="크기" hint={height ? `바탕화면에서 높이 약 ${Math.round(height * c.scale)}px` : undefined}
          min={0.25} max={10} step={0.25} value={c.scale} format={(v) => `${Math.round(v * 100)}%`} onChange={(scale) => onChange({ scale })}
        />
        <Toggle label="픽셀을 선명하게" hint="도트 그림에 알맞습니다. 끄면 부드럽게 확대합니다." value={c.pixelated} onChange={(pixelated) => onChange({ pixelated })} />
        <div className="option">
          <span>그림이 보는 방향<small>반대로 걸을 때는 자동으로 뒤집습니다.</small></span>
          <div className="button-row">
            <button aria-pressed={c.facing === "left"} onClick={() => onChange({ facing: "left" })}>← 왼쪽</button>
            <button aria-pressed={c.facing === "right"} onClick={() => onChange({ facing: "right" })}>오른쪽 →</button>
          </div>
        </div>
      </section>
      <section className="panel">
        <h2>함께 놀기</h2>
        <Toggle label="마우스로 끌기" value={b.draggable} onChange={(draggable) => set({ draggable })} />
        <Toggle label="던지기" hint="끌다가 놓으면 그 속도로 날아갑니다." value={b.throwable} onChange={(throwable) => set({ throwable })} />
        <Toggle label="클릭에 반응" value={b.reactToClick} onChange={(reactToClick) => set({ reactToClick })} />
        <Toggle label="다른 캐릭터와 인사" value={b.reactToOthers} onChange={(reactToOthers) => set({ reactToOthers })} />
        <Toggle label="처음부터 커서 따라오기" hint="공중에서도 커서를 향해 날아옵니다. 우클릭 메뉴에서도 켜고 끌 수 있습니다." value={b.followCursor} onChange={(followCursor) => set({ followCursor })} />
      </section>
      <section className="panel">
        <h2>변신</h2>
        <div className="option">
          <span>변신할 모습<small>우클릭 메뉴의 "변신"을 고르면 그 자리에서 이 캐릭터로 바뀝니다. 파일로 내보낼 때도 함께 담깁니다.</small></span>
          <select aria-label="변신할 모습" value={others.some((o) => o.id === c.transform) ? c.transform : ""} onChange={(e) => onChange({ transform: e.target.value })}>
            <option value="">없음</option>
            {others.filter((o) => o.id !== c.id).map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
          </select>
        </div>
      </section>
      {pro && (
        <>
          <section className="panel">
            <h2>행동 빈도</h2>
            <p className="muted">값이 클수록 자주 합니다. 0이면 스스로 하지 않습니다. 벽 오르기는 벽에 닿았을 때 따로 정합니다.</p>
            {WEIGHTS.map(([key, label]) => (
              <Slider
                key={key} label={label} hint={has(key) ? undefined : "프레임을 추가하면 사용됩니다."}
                min={0} max={10} step={0.5} value={b.weights[key]}
                format={(v) => (key === "climb" || !has(key) || !total ? String(v) : `${v} (${Math.round((v / total) * 100)}%)`)}
                onChange={(v) => set({ weights: { ...b.weights, [key]: v } })}
              />
            ))}
          </section>
          <section className="panel">
            <h2>물리</h2>
            <div className="fields">
              <NumberField label="이동 속도 (px/초)" min={0} max={1000} value={b.speed} onChange={(speed) => set({ speed })} />
              <NumberField label="중력" min={100} max={10000} value={b.gravity} onChange={(gravity) => set({ gravity })} />
            </div>
          </section>
        </>
      )}
    </div>
  );
}
