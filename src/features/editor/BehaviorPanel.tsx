import { Slider, Toggle } from "../../components/ui";
import type { Behavior, Character, Weights } from "../../lib/types";

const WEIGHTS: [keyof Weights, string][] = [
  ["idle", "대기"], ["walk", "걷기"], ["run", "달리기"], ["sit", "앉기"], ["sleep", "잠자기"], ["climb", "벽 오르기"],
];

export function BehaviorPanel({ character: c, onChange }: { character: Character; onChange: (patch: Partial<Character>) => void }) {
  const b = c.behavior;
  const set = (patch: Partial<Behavior>) => onChange({ behavior: { ...b, ...patch } });
  const has = (a: string) => a === "idle" || c.animations.some((x) => x.action === a && x.frames.length > 0);
  return (
    <div className="settings">
      <section className="panel">
        <h2>기본 정보</h2>
        <label className="field">이름<input maxLength={80} value={c.name} onChange={(e) => onChange({ name: e.target.value })} /></label>
        <label className="field">만든이<input maxLength={80} value={c.author} onChange={(e) => onChange({ author: e.target.value })} /></label>
        <label className="field">설명<textarea rows={3} maxLength={1000} value={c.description} onChange={(e) => onChange({ description: e.target.value })} /></label>
      </section>
      <section className="panel">
        <h2>모습</h2>
        <Slider label="크기" min={0.25} max={10} step={0.25} value={c.scale} format={(v) => `${Math.round(v * 100)}%`} onChange={(scale) => onChange({ scale })} />
        <Toggle label="픽셀을 선명하게" hint="도트 그림에 알맞습니다. 끄면 부드럽게 확대합니다." value={c.pixelated} onChange={(pixelated) => onChange({ pixelated })} />
        <label className="row">
          <span>그림이 보는 방향<small>반대로 걸을 때는 자동으로 뒤집습니다.</small></span>
          <select value={c.facing} onChange={(e) => onChange({ facing: e.target.value as Character["facing"] })}>
            <option value="right">오른쪽</option>
            <option value="left">왼쪽</option>
          </select>
        </label>
      </section>
      <section className="panel">
        <h2>움직임</h2>
        <Slider label="이동 속도" min={0} max={400} step={5} value={b.speed} format={(v) => `${v}px/초`} onChange={(speed) => set({ speed })} />
        <Slider label="중력" min={100} max={5000} step={100} value={b.gravity} onChange={(gravity) => set({ gravity })} />
        <Toggle label="처음부터 커서 따라오기" hint="공중에서도 커서를 향해 날아옵니다. 우클릭 메뉴에서도 켜고 끌 수 있습니다." value={b.followCursor} onChange={(followCursor) => set({ followCursor })} />
      </section>
      <section className="panel">
        <h2>행동 빈도</h2>
        <p className="muted">값이 클수록 자주 합니다. 0이면 스스로 하지 않습니다.</p>
        {WEIGHTS.map(([key, label]) => (
          <Slider
            key={key} label={label} hint={has(key) ? undefined : "프레임을 추가하면 사용됩니다."}
            min={0} max={10} step={0.5} value={b.weights[key]}
            onChange={(v) => set({ weights: { ...b.weights, [key]: v } })}
          />
        ))}
      </section>
      <section className="panel">
        <h2>상호작용</h2>
        <Toggle label="마우스로 끌기" value={b.draggable} onChange={(draggable) => set({ draggable })} />
        <Toggle label="던지기" hint="끌다가 놓으면 그 속도로 날아갑니다." value={b.throwable} onChange={(throwable) => set({ throwable })} />
        <Toggle label="클릭에 반응" value={b.reactToClick} onChange={(reactToClick) => set({ reactToClick })} />
        <Toggle label="다른 캐릭터와 인사" value={b.reactToOthers} onChange={(reactToOthers) => set({ reactToOthers })} />
      </section>
    </div>
  );
}
