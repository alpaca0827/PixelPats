import { useCallback, useEffect, useState } from "react";
import { useUi } from "../../components/ui";
import { CodexForm } from "./CodexForm";
import { api } from "../../lib/api";
import type { AiProvider } from "../../lib/types";

const SERVICES: { id: AiProvider; name: string; secret: string; account?: string; free: string; where: string; url: string }[] = [
  {
    id: "cloudflare", name: "2. Cloudflare Workers AI", account: "계정 ID", secret: "API 토큰",
    free: "매일 무료 한도가 있고, 무료 요금제에서는 한도를 넘어도 요금이 붙지 않습니다.",
    where: "가입한 뒤 Workers AI의 'Use REST API'에서 토큰을 만들고 계정 ID를 복사하세요.",
    url: "https://dash.cloudflare.com",
  },
  {
    id: "pollinations", name: "3. Pollinations", secret: "API 키",
    free: "Cloudflare를 쓸 수 없을 때 넘어갑니다. 퀘스트로 받은 무료 잔액을 쓰고, 충전한 잔액이 있으면 그것도 쓰일 수 있습니다.",
    where: "가입한 뒤 sk_로 시작하는 키를 만드세요. 키의 사용 한도를 정해 두면 안전합니다.",
    url: "https://enter.pollinations.ai/keys",
  },
];

export function AiKeys() {
  const ui = useUi();
  const [ready, setReady] = useState<AiProvider[]>([]);
  const refresh = useCallback(async () => setReady((await ui.attempt(api.aiServices())) ?? []), [ui]);
  useEffect(() => void refresh(), [refresh]);

  return (
    <section className="panel">
      <h2>AI 등록</h2>
      <p className="muted">
        AI로 생성하기에 씁니다. 등록한 것 중 위에서부터 차례로 시도하고, 한도가 끝나면 다음으로 넘어갑니다. API 키는 이 PC의 Windows 자격 증명 관리자에만 저장합니다.
      </p>
      <CodexForm registered={ready.includes("codex")} onChanged={refresh} />
      {SERVICES.map((s) => (
        <KeyForm key={s.id} service={s} ready={ready.includes(s.id)} onChanged={refresh} />
      ))}
    </section>
  );
}

function KeyForm({ service: s, ready, onChanged }: { service: (typeof SERVICES)[number]; ready: boolean; onChanged: () => Promise<void> }) {
  const ui = useUi();
  const [account, setAccount] = useState("");
  const [secret, setSecret] = useState("");
  const store = async (a: string, k: string, message: string) => {
    if (!(await ui.attempt(api.setAiKey(s.id, a, k).then(() => true)))) return;
    setAccount("");
    setSecret("");
    ui.toast(message);
    await onChanged();
  };
  return (
    <form
      className="key"
      onSubmit={(e) => {
        e.preventDefault();
        void store(account, secret, `${s.name.slice(3)} 키를 저장했습니다.`);
      }}
    >
      <div className="row">
        <strong>{s.name}</strong>
        {ready && <span className="done">등록됨</span>}
      </div>
      <small>{s.free}</small>
      {ready ? (
        <div><button type="button" onClick={() => void store("", "", "키를 지웠습니다.")}>키 지우기</button></div>
      ) : (
        <>
          <small>{s.where} <code>{s.url}</code></small>
          {s.account && (
            <label className="field">{s.account}<input value={account} autoComplete="off" spellCheck={false} onChange={(e) => setAccount(e.target.value)} /></label>
          )}
          <label className="field">{s.secret}<input type="password" value={secret} autoComplete="off" onChange={(e) => setSecret(e.target.value)} /></label>
          <div><button disabled={!secret.trim() || (!!s.account && !account.trim())}>저장</button></div>
        </>
      )}
    </form>
  );
}
