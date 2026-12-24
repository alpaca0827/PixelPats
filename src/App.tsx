import { listen } from "@tauri-apps/api/event";
import { getCurrentWebview } from "@tauri-apps/api/webview";
import { LayoutGrid, Settings as SettingsIcon, Sparkles, X } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { useUi } from "./components/ui";
import { CreatePage } from "./features/create/CreatePage";
import { Editor } from "./features/editor/Editor";
import { Library } from "./features/library/Library";
import { SettingsPage } from "./features/settings/SettingsPage";
import { api } from "./lib/api";
import type { Character, Instance } from "./lib/types";

type Page = "library" | "create" | "settings";

export function App() {
  const ui = useUi();
  const [page, setPage] = useState<Page>("library");
  const [editing, setEditing] = useState<Character>();
  const [characters, setCharacters] = useState<Character[]>();
  const [instances, setInstances] = useState<Instance[]>([]);
  const [dropping, setDropping] = useState(false);

  const refresh = useCallback(async () => {
    const list = await ui.attempt(api.listCharacters());
    if (list) setCharacters(list);
  }, [ui]);

  const importPaths = useCallback(
    async (paths: string[]) => {
      let count = 0;
      for (const path of paths) count += (await ui.attempt(api.importPath(path)))?.length ?? 0;
      if (count) {
        ui.toast(`캐릭터 ${count}개를 가져왔습니다.`);
        await refresh();
      }
    },
    [ui, refresh],
  );

  useEffect(() => {
    void refresh();
    void ui.attempt(api.listInstances()).then((l) => l && setInstances(l));
    const subscriptions = [
      listen<Instance[]>("instances-changed", (e) => setInstances(e.payload)),
      listen("library-changed", () => void refresh()),
    ];
    return () => subscriptions.forEach((s) => void s.then((off) => off()));
  }, [ui, refresh]);

  // 편집하거나 사진을 고르는 중에는 파일을 끌어다 놓아도 가져오지 않는다.
  const canDrop = !editing && page !== "create";
  useEffect(() => {
    if (!canDrop) return;
    const sub = getCurrentWebview().onDragDropEvent(({ payload }) => {
      setDropping(payload.type === "enter" || payload.type === "over");
      if (payload.type === "drop") void importPaths(payload.paths);
    });
    return () => {
      setDropping(false);
      void sub.then((off) => off());
    };
  }, [canDrop, importPaths]);

  if (editing) {
    return (
      <Editor
        initial={editing}
        onClose={() => {
          setEditing(undefined);
          void refresh();
        }}
      />
    );
  }

  const running = (characters ?? [])
    .map((c) => ({ c, list: instances.filter((i) => i.characterId === c.id) }))
    .filter((r) => r.list.length > 0);

  return (
    <div className="shell">
      <nav className="sidebar">
        <button aria-current={page === "library"} onClick={() => setPage("library")}>
          <LayoutGrid size={18} /> 라이브러리
        </button>
        <button aria-current={page === "create"} onClick={() => setPage("create")}>
          <Sparkles size={18} /> AI로 생성하기
        </button>
        <button aria-current={page === "settings"} onClick={() => setPage("settings")}>
          <SettingsIcon size={18} /> 설정
        </button>
        <section className="running">
          <h2>바탕화면 <span>{instances.length}</span></h2>
          {running.length === 0 && <p className="muted">나와 있는 캐릭터가 없습니다.</p>}
          <ul>
            {running.map(({ c, list }) => (
              <li key={c.id}>
                <span className="ellipsis">{c.name}</span>
                {list.length > 1 && <small>×{list.length}</small>}
                <button
                  className="icon" title={`${c.name} 하나 보내기`} aria-label={`${c.name} 하나 보내기`}
                  onClick={() => void ui.attempt(api.dismiss(list[list.length - 1].id))}
                >
                  <X size={14} />
                </button>
              </li>
            ))}
          </ul>
          {instances.length > 0 && (
            <button onClick={() => void ui.attempt(api.dismissAll())}>모두 보내기</button>
          )}
        </section>
      </nav>
      <main>
        {/* 설정에 다녀와도 만들던 그림이 남도록 화면만 숨긴다. */}
        <div hidden={page !== "create"}>
          <CreatePage
            active={page === "create"} onSettings={() => setPage("settings")}
            onCreated={(c) => {
              setPage("library");
              setEditing(c);
            }}
          />
        </div>
        {page === "library" && (
          <Library
            characters={characters} instances={instances}
            onEdit={setEditing} onGenerate={() => setPage("create")} onChanged={refresh} onImport={importPaths}
          />
        )}
        {page === "settings" && <SettingsPage />}
      </main>
      {dropping && <div className="drop">여기에 놓으면 캐릭터를 가져옵니다</div>}
    </div>
  );
}
