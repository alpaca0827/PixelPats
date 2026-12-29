import { Dices } from "lucide-react";
import { useMemo, useState } from "react";
import { MotionGrid, ShotPlayer } from "../../components/ShotPlayer";
import { Toggle, useUi } from "../../components/ui";
import { api } from "../../lib/api";
import type { Motions } from "../../lib/motions";
import { ACTIONS, INTERACTIONS, isBuiltinAction, type Action, type Character } from "../../lib/types";
import { buildCharacter } from "./build";
import { MotionOptions } from "./MotionOptions";
import { COLORS, lookMotions, PART_LABELS, PARTS, PRESETS, randomLook, type Look, type PartKind } from "./parts";

/** 우클릭 상호작용이 아니어서 늘 저장되는 기본 동작. */
const ALWAYS: Action[] = ACTIONS.filter((a) => !INTERACTIONS.includes(a.id)).map((a) => a.id);

function ColorRow({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) {
  return (
    <div className="part">
      <span>{label}</span>
      <div className="swatches wrap">
        {COLORS.map((c) => (
          <button key={c} style={{ background: c }} aria-label={`${label} ${c}`} aria-pressed={c === value} onClick={() => onChange(c)} />
        ))}
        <input type="color" aria-label={`${label} 직접 고르기`} title="직접 고르기" value={value} onChange={(e) => onChange(e.target.value)} />
      </div>
    </div>
  );
}

/** 부품을 골라 만드는 화면. 그림을 그리지 않아도 모든 동작이 있는 캐릭터가 나온다. */
export function MakerPage({ onDone }: { onDone: (c: Character, edit: boolean) => void }) {
  const ui = useUi();
  const [look, setLook] = useState<Look>(PRESETS[0].look);
  const [name, setName] = useState("");
  const [flows, setFlows] = useState<Action[]>(() => [...INTERACTIONS]);
  const [busy, setBusy] = useState(false);
  const motions = useMemo<Motions>(() => {
    const all = lookMotions(look);
    const out: Motions = {};
    // 기본 이동·반응 동작은 늘 넣고, 우클릭 상호작용은 고른 것만 넣는다.
    for (const { id } of ACTIONS) {
      if (!INTERACTIONS.includes(id) || flows.includes(id)) out[id] = all[id];
    }
    for (const action of flows) {
      if (!isBuiltinAction(action)) out[action] = all.laugh;
    }
    return out;
  }, [look, flows]);
  const set = (p: Partial<Look>) => setLook((l) => ({ ...l, ...p }));

  const finish = async (edit: boolean) => {
    setBusy(true);
    const c = await ui.attempt(
      buildCharacter(motions, { name, scale: 2, pixelated: true }).then(api.saveCharacter),
    );
    setBusy(false);
    if (c) onDone(c, edit);
  };

  return (
    <div className="maker">
      <aside className="maker-view">
        <div className="stage"><ShotPlayer shots={motions.idle!} /></div>
        <MotionGrid motions={motions} only={["walk", "sit", "sleep", "climb", "drag", "react"]} />
        <label className="field">
          이름
          <input value={name} maxLength={80} placeholder="새 캐릭터" onChange={(e) => setName(e.target.value)} />
        </label>
        <button className="primary" disabled={busy} onClick={() => void finish(false)}>완성하고 바탕화면에 부르기</button>
        <button disabled={busy} onClick={() => void finish(true)}>편집기에서 더 다듬기</button>
      </aside>
      <section className="panel">
        <div className="maker-interactions">
          <span>우클릭 상호작용</span>
          <MotionGrid motions={motions} only={flows} />
          <MotionOptions
            value={flows} choices={INTERACTIONS} existing={[...ALWAYS, ...flows]} onChange={setFlows}
            placeholder="새 상호작용 이름 (예: 춤추기)"
          />
        </div>
        <div className="part">
          <span>시작 모습</span>
          <div className="choices">
            {PRESETS.map((p) => <button key={p.name} onClick={() => setLook(p.look)}>{p.name}</button>)}
            <button className="ai" onClick={() => setLook(randomLook())}><Dices size={16} /> 무작위</button>
          </div>
        </div>
        <ColorRow label="몸 색" value={look.color} onChange={(color) => set({ color })} />
        <ColorRow label="포인트 색" value={look.accent} onChange={(accent) => set({ accent })} />
        {(Object.keys(PARTS) as PartKind[]).map((kind) => (
          <div className="part" key={kind}>
            <span>{PART_LABELS[kind]}</span>
            <div className="choices">
              {PARTS[kind].map(([id, label]) => (
                <button key={id} aria-pressed={look[kind] === id} onClick={() => set({ [kind]: id })}>{label}</button>
              ))}
            </div>
          </div>
        ))}
        <Toggle label="볼터치" value={look.cheeks} onChange={(cheeks) => set({ cheeks })} />
      </section>
    </div>
  );
}
