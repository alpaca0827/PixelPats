import { getCurrentWindow } from "@tauri-apps/api/window";
import { Copy, Minus, Square, X } from "lucide-react";
import { useEffect, useState } from "react";
import icon from "../../src-tauri/icons/64x64.png";

/** 기본 제목 표시줄을 대신한다. 끌기와 두 번 눌러 최대화는 data-tauri-drag-region이 처리한다. */
export function TitleBar() {
  const [maximized, setMaximized] = useState(false);
  const win = getCurrentWindow();

  useEffect(() => {
    const update = () => void win.isMaximized().then(setMaximized);
    update();
    const sub = win.onResized(update);
    return () => void sub.then((off) => off());
  }, [win]);

  return (
    <div className="titlebar" data-tauri-drag-region>
      <img src={icon} alt="" />
      <span>PixelPot</span>
      <button aria-label="최소화" title="최소화" onClick={() => void win.minimize()}><Minus size={16} /></button>
      <button
        aria-label={maximized ? "이전 크기로" : "최대화"} title={maximized ? "이전 크기로" : "최대화"}
        onClick={() => void win.toggleMaximize()}
      >
        {maximized ? <Copy size={13} className="restore" /> : <Square size={13} />}
      </button>
      <button className="close" aria-label="닫기" title="닫기" onClick={() => void win.close()}><X size={17} /></button>
    </div>
  );
}
