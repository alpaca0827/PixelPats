import { listen } from "@tauri-apps/api/event";
import { Download } from "lucide-react";
import { useEffect, useState } from "react";
import { api } from "../lib/api";
import type { UpdateInfo } from "../lib/types";
import { Modal, useUi } from "./ui";

const SHOW = "pixelpot-show-update";
/** "나중에"를 누른 버전. 관리 창을 다시 열 때까지 창을 또 띄우지 않는다. */
let postponed = "";

export function showUpdate(info: UpdateInfo) {
  window.dispatchEvent(new CustomEvent<UpdateInfo>(SHOW, { detail: info }));
}

/** 새 버전이 있으면 창으로 한 번 알리고, 미루면 옆 메뉴에 버튼을 남긴다. */
export function UpdateNotice() {
  const ui = useUi();
  const [found, setFound] = useState<UpdateInfo>();
  const [open, setOpen] = useState(false);
  const [progress, setProgress] = useState<number>();

  useEffect(() => {
    const arrive = (info: UpdateInfo) => {
      setFound(info);
      setOpen(info.version !== postponed);
    };
    const asked = (e: Event) => {
      setFound((e as CustomEvent<UpdateInfo>).detail);
      setOpen(true);
    };
    void api.updateState().then((s) => s.found && arrive(s.found), () => {});
    window.addEventListener(SHOW, asked);
    const subscriptions = [
      listen<UpdateInfo>("update-found", (e) => arrive(e.payload)),
      listen<number>("update-progress", (e) => setProgress(e.payload)),
    ];
    return () => {
      window.removeEventListener(SHOW, asked);
      subscriptions.forEach((s) => void s.then((off) => off()));
    };
  }, []);

  if (!found) return null;
  const busy = progress !== undefined;
  const later = () => {
    if (busy) return;
    postponed = found.version;
    setOpen(false);
  };
  const install = async () => {
    setProgress(0);
    await ui.attempt(api.installUpdate());
    // 성공하면 앱이 끝나므로 여기까지 오면 실패한 것이다.
    setProgress(undefined);
  };
  return (
    <>
      <button className="update" onClick={() => setOpen(true)}><Download size={18} /> 업데이트 {found.version}</button>
      {open && (
        <Modal title="업데이트가 있습니다" onClose={later}>
          <p>PixelPot {found.version} 버전을 설치할 수 있습니다.</p>
          {found.notes && <p className="muted notes">{found.notes}</p>}
          <p className="muted">설치하는 동안 PixelPot이 잠시 꺼졌다가 다시 켜집니다. 만든 캐릭터와 설정은 그대로 남습니다. 저장하지 않은 AI 그림은 사라집니다.</p>
          {busy && <progress max={100} value={progress} aria-label="내려받는 중" />}
          <div className="modal-actions">
            <button autoFocus disabled={busy} onClick={later}>나중에</button>
            <button className="primary" disabled={busy} onClick={() => void install()}>{busy ? `내려받는 중 ${progress}%` : "지금 업데이트"}</button>
          </div>
        </Modal>
      )}
    </>
  );
}
