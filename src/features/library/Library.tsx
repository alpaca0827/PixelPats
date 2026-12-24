import { open, save } from "@tauri-apps/plugin-dialog";
import { Copy, Download, FolderOpen, Pencil, Play, Plus, Search, Sparkles, Trash2, Upload } from "lucide-react";
import { useState } from "react";
import { Player } from "../../components/Player";
import { useUi } from "../../components/ui";
import { preview } from "../../lib/animation";
import { api } from "../../lib/api";
import { newCharacter, type Character, type Instance } from "../../lib/types";

interface Props {
  characters: Character[] | undefined;
  instances: Instance[];
  onEdit: (c: Character) => void;
  onGenerate: () => void;
  onChanged: () => Promise<void>;
  onImport: (paths: string[]) => Promise<void>;
}

export function Library({ characters, instances, onEdit, onGenerate, onChanged, onImport }: Props) {
  const ui = useUi();
  const [query, setQuery] = useState("");
  const q = query.trim().toLowerCase();
  const shown = (characters ?? []).filter((c) => `${c.name} ${c.author}`.toLowerCase().includes(q));

  const pickFiles = async () => {
    const paths = await open({
      multiple: true,
      filters: [{ name: "캐릭터 패키지, 시메지 압축 파일", extensions: ["pixelpot", "zip"] }],
    });
    if (paths) await onImport(paths);
  };
  const pickFolder = async () => {
    const path = await open({ directory: true, title: "시메지 폴더 선택" });
    if (path) await onImport([path]);
  };
  const exportOne = async (c: Character) => {
    const path = await save({
      defaultPath: `${c.name.replace(/[\\/:*?"<>|]/g, "_")}.pixelpot`,
      filters: [{ name: "PixelPot 캐릭터", extensions: ["pixelpot"] }],
    });
    if (!path) return;
    const ok = await ui.attempt(api.exportCharacter(c.id, path).then(() => true));
    if (ok) ui.toast(`'${c.name}' 캐릭터를 내보냈습니다.`);
  };
  const remove = async (c: Character) => {
    const ok = await ui.confirm({
      title: `'${c.name}' 캐릭터를 삭제할까요?`,
      body: "그림과 설정이 모두 지워지고 되돌릴 수 없습니다. 보관하려면 먼저 내보내세요.",
      action: "삭제",
      danger: true,
    });
    if (!ok) return;
    await ui.attempt(api.deleteCharacter(c.id));
    await onChanged();
  };

  return (
    <>
      <header className="page-head">
        <h1>라이브러리</h1>
        <label className="search">
          <Search size={16} />
          <input placeholder="이름이나 만든이로 찾기" value={query} onChange={(e) => setQuery(e.target.value)} />
        </label>
        <button onClick={() => void ui.attempt(pickFolder())}><FolderOpen size={16} /> 시메지 폴더</button>
        <button onClick={() => void ui.attempt(pickFiles())}><Download size={16} /> 가져오기</button>
        <button className="ai" onClick={onGenerate}><Sparkles size={16} /> AI로 생성하기</button>
        <button className="primary" onClick={() => onEdit(newCharacter())}><Plus size={16} /> 새 캐릭터</button>
      </header>
      {characters && shown.length === 0 && (
        <div className="empty">
          {q ? "찾는 캐릭터가 없습니다." : "캐릭터가 없습니다. 새로 만들거나 파일을 끌어다 놓으세요."}
        </div>
      )}
      <ul className="grid">
        {shown.map((c) => {
          const anim = preview(c);
          const count = instances.filter((i) => i.characterId === c.id).length;
          return (
            <li key={c.id} className="card">
              <div className="stage">
                {anim ? (
                  <Player frames={anim.frames} looped={anim.looped} pixelated={c.pixelated} />
                ) : (
                  <span className="muted">프레임 없음</span>
                )}
                {count > 0 && <span className="badge">{count}개 실행 중</span>}
              </div>
              <h2 className="ellipsis" title={c.name}>{c.name}</h2>
              <p className="muted ellipsis">{c.author || "만든이 미상"}</p>
              <div className="card-actions">
                <button className="primary" disabled={!anim} onClick={() => void ui.attempt(api.spawn(c.id))}>
                  <Play size={15} /> 부르기
                </button>
                <button className="icon" title="편집" aria-label={`${c.name} 편집`} onClick={() => onEdit(c)}><Pencil size={16} /></button>
                <button
                  className="icon" title="복제" aria-label={`${c.name} 복제`}
                  onClick={() => void ui.attempt(api.duplicateCharacter(c.id)).then(onChanged)}
                ><Copy size={16} /></button>
                <button className="icon" title="내보내기" aria-label={`${c.name} 내보내기`} onClick={() => void ui.attempt(exportOne(c))}><Upload size={16} /></button>
                <button className="icon" title="삭제" aria-label={`${c.name} 삭제`} onClick={() => void remove(c)}><Trash2 size={16} /></button>
              </div>
            </li>
          );
        })}
      </ul>
    </>
  );
}
