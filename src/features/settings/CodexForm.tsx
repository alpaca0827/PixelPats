import { useCallback, useEffect, useState } from "react";
import { useUi } from "../../components/ui";
import { api } from "../../lib/api";
import type { CodexState } from "../../lib/types";

const INSTALL = 'powershell -ExecutionPolicy ByPass -c "irm https://chatgpt.com/codex/install.ps1 | iex"';

export function CodexForm({ registered, onChanged }: { registered: boolean; onChanged: () => Promise<void> }) {
  const ui = useUi();
  const [state, setState] = useState<CodexState>();
  const [waiting, setWaiting] = useState(false);
  const look = useCallback(async () => {
    setState(undefined);
    setState(await ui.attempt(api.codexState()));
  }, [ui]);
  useEffect(() => void look(), [look]);

  const register = async (on: boolean) => {
    if (!(await ui.attempt(api.setCodex(on).then(() => true)))) return;
    ui.toast(on ? "Codex를 등록했습니다." : "Codex 등록을 풀었습니다.");
    await onChanged();
  };
  const login = async () => {
    setWaiting(true);
    const ok = await ui.attempt(api.codexLogin().then(() => true));
    setWaiting(false);
    await look();
    if (ok) await register(true);
  };
  const usable = state === "signedIn" || state === "apiKey";

  return (
    <div className="key">
      <div className="row">
        <strong>1. Codex CLI (ChatGPT 로그인)</strong>
        {registered && usable && <span className="done">등록됨</span>}
      </div>
      <small>
        이 PC에 설치된 Codex로 그립니다. 로그인은 Codex가 브라우저에서 처리하고 PixelPot은 계정 정보를 받지 않습니다.
        그림은 ChatGPT 요금제의 Codex 사용 한도를 씁니다.
      </small>
      {!state && <small>Codex를 찾고 있습니다…</small>}
      {state === "missing" && (
        <>
          <small>Codex가 설치되어 있지 않습니다. PowerShell에서 아래 명령으로 설치한 뒤 다시 확인하세요.</small>
          <code>{INSTALL}</code>
        </>
      )}
      {state === "apiKey" && <small>Codex가 API 키로 로그인되어 있어 그릴 때마다 OpenAI API 요금이 붙습니다.</small>}
      {waiting && <small role="status">브라우저에서 로그인을 마쳐 주세요. 5분 동안 기다립니다.</small>}
      <div className="button-row">
        {state === "missing" && <button onClick={() => void look()}>다시 확인</button>}
        {state === "signedOut" && <button disabled={waiting} onClick={() => void login()}>ChatGPT로 로그인</button>}
        {usable && !registered && <button onClick={() => void register(true)}>등록</button>}
        {registered && <button onClick={() => void register(false)}>등록 풀기</button>}
      </div>
    </div>
  );
}
