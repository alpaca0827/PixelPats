import { useEffect, useState } from "react";
import { Slider, Toggle, useUi } from "../../components/ui";
import { api } from "../../lib/api";
import type { Settings } from "../../lib/types";
import { UpdatePanel } from "./UpdatePanel";
import { AiKeys } from "./AiKeys";

export function SettingsPage() {
  const ui = useUi();
  const [saved, setSaved] = useState<Settings>();
  const [draft, setDraft] = useState<Settings>();

  useEffect(() => {
    void ui.attempt(api.getSettings()).then((s) => {
      setSaved(s);
      setDraft(s);
    });
  }, [ui]);

  // 슬라이더를 끄는 동안 계속 저장하지 않도록 잠시 모았다가 저장한다.
  useEffect(() => {
    if (!draft || draft === saved) return;
    const timer = setTimeout(async () => {
      const s = await ui.attempt(api.saveSettings(draft));
      setSaved(s ?? saved);
      setDraft((d) => (d === draft ? (s ?? saved) : d));
    }, 250);
    return () => clearTimeout(timer);
  }, [draft, saved, ui]);

  if (!draft) return null;
  const set = (patch: Partial<Settings>) => setDraft({ ...draft, ...patch });
  return (
    <>
      <header className="page-head"><h1>설정</h1></header>
      <div className="settings">
        <section className="panel">
          <h2>화면</h2>
          <Slider
            label="전체 크기" hint="모든 캐릭터에 함께 적용됩니다." min={0.25} max={4} step={0.05}
            value={draft.globalScale} format={(v) => `${Math.round(v * 100)}%`} onChange={(globalScale) => set({ globalScale })}
          />
          <Toggle label="항상 위에 표시" value={draft.alwaysOnTop} onChange={(alwaysOnTop) => set({ alwaysOnTop })} />
          <Toggle
            label="전체 화면에서 숨기기" hint="게임, 영상, 발표를 전체 화면으로 볼 때 잠시 숨깁니다."
            value={draft.hideOnFullscreen} onChange={(hideOnFullscreen) => set({ hideOnFullscreen })}
          />
        </section>
        <section className="panel">
          <h2>움직임</h2>
          <Toggle
            label="창 위에서 걷기" hint="열려 있는 프로그램 창의 윗변에 올라설 수 있습니다."
            value={draft.walkOnWindows} onChange={(walkOnWindows) => set({ walkOnWindows })}
          />
          <Slider
            label="최대 캐릭터 수" min={1} max={100} step={1} value={draft.maxPets}
            format={(v) => `${v}개`} onChange={(maxPets) => set({ maxPets })}
          />
        </section>
        <section className="panel">
          <h2>시작</h2>
          <Toggle
            label="마지막 캐릭터 다시 부르기" hint="종료할 때 나와 있던 캐릭터를 같은 자리에 부릅니다."
            value={draft.restoreSession} onChange={(restoreSession) => set({ restoreSession })}
          />
          <Toggle
            label="Windows 시작 시 자동 실행" hint="관리 창 없이 캐릭터만 나타납니다."
            value={draft.launchAtStartup} onChange={(launchAtStartup) => set({ launchAtStartup })}
          />
        </section>
        <UpdatePanel auto={draft.checkUpdates} onAuto={(checkUpdates) => set({ checkUpdates })} />
        <AiKeys />
      </div>
    </>
  );
}
