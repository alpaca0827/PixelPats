import { useEffect, useState } from "react";
import { Toggle, useUi } from "../../components/ui";
import { api } from "../../lib/api";
import type { UpdateState } from "../../lib/types";
import { showUpdate } from "../../components/UpdateNotice";

export function UpdatePanel({ auto, onAuto }: { auto: boolean; onAuto: (v: boolean) => void }) {
  const ui = useUi();
  const [state, setState] = useState<UpdateState>();
  const [busy, setBusy] = useState(false);
  useEffect(() => void ui.attempt(api.updateState()).then(setState), [ui]);

  const check = async () => {
    setBusy(true);
    const found = await ui.attempt(api.checkUpdate());
    setBusy(false);
    if (found) showUpdate(found);
    else if (found === null) ui.toast("최신 버전을 쓰고 있습니다.");
  };
  return (
    <section className="panel">
      <h2>업데이트</h2>
      <div className="row">
        <span>
          현재 버전 {state?.version}
          {state && !state.configured && <small>이 빌드는 업데이트를 지원하지 않습니다.</small>}
        </span>
        <button disabled={busy || !state?.configured} onClick={() => void check()}>{busy ? "확인하는 중…" : "지금 확인"}</button>
      </div>
      <Toggle label="자동으로 확인" hint="새 버전이 나오면 알려 줍니다. 설치는 직접 눌러야 시작됩니다." value={auto} onChange={onAuto} />
    </section>
  );
}
