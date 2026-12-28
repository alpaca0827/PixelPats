import { ArrowLeft, Brush, FileDown, Grid2x2, Image, Shapes, Sparkles } from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { useUi } from "../../components/ui";
import { decode, storePixels } from "../../lib/images";
import { blank, type Pixels } from "../../lib/pixels";
import { newCharacter, type Action, type Animation, type Character } from "../../lib/types";
import { SheetDialog, SizeDialog } from "../editor/dialogs";
import { startScale } from "./build";
import { CreatePage } from "./CreatePage";
import { MakerPage } from "./MakerPage";
import { PicturePage } from "./PicturePage";

type Mode = "home" | "maker" | "picture" | "ai";
const TITLES: Record<Mode, string> = { home: "새 캐릭터 만들기", maker: "부품 골라 꾸미기", picture: "그림 한 장으로 만들기", ai: "AI로 그리기" };

interface Props {
  active: boolean;
  dropped?: File[];
  onSettings: () => void;
  onImport: () => void;
  /** `edit`이면 편집기를 열고, 아니면 바탕화면에 부른다. */
  onDone: (c: Character, edit: boolean) => void;
  /** 아직 저장하지 않은 캐릭터를 편집기에서 연다. */
  onDraft: (c: Character) => void;
}

export function CreateHub({ active, dropped, onSettings, onImport, onDone, onDraft }: Props) {
  const ui = useUi();
  const [mode, setMode] = useState<Mode>("home");
  const [sizing, setSizing] = useState(false);
  const [sheet, setSheet] = useState<Pixels>();
  const sheetFile = useRef<HTMLInputElement>(null);

  // 그림을 끌어다 놓으면 바로 만들기로 넘어간다. AI 화면에서는 사진으로 쓴다.
  useEffect(() => {
    if (dropped) setMode((m) => (m === "ai" ? m : "picture"));
  }, [dropped]);

  const draft = async (groups: [Action, Pixels[]][], height: number) => {
    const animations = await ui.attempt(Promise.all(groups.map(async ([action, list]): Promise<Animation> => ({
      action, looped: action !== "land",
      frames: await Promise.all(list.map(async (p) => ({
        image: (await storePixels(p)).hash, durationMs: 150,
        anchorX: action === "climb" ? p.width : Math.round(p.width / 2), anchorY: action === "ceiling" ? 0 : p.height,
      }))),
    }))));
    if (animations) onDraft({ ...newCharacter(), scale: startScale(height), pixelated: height <= 256, animations });
  };
  const finish = (c: Character, edit: boolean) => {
    setMode("home");
    onDone(c, edit);
  };

  const card = (icon: ReactNode, title: string, body: string, onClick: () => void, tag?: string) => (
    <li>
      <button onClick={onClick}>
        {icon}
        <strong>{title}{tag && <em>{tag}</em>}</strong>
        <small>{body}</small>
      </button>
    </li>
  );

  return (
    <>
      <header className="page-head">
        {mode !== "home" && (
          <button className="icon" aria-label="만드는 방법 고르기" title="만드는 방법 고르기" onClick={() => setMode("home")}><ArrowLeft size={18} /></button>
        )}
        <h1>{TITLES[mode]}</h1>
      </header>
      {mode === "home" && (
        <div className="hub">
          <h2>쉽게 시작하기</h2>
          <ul>
            {card(<Shapes size={28} />, "부품 골라 꾸미기", "귀, 눈, 무늬, 색을 고르면 끝. 그림을 못 그려도 모든 동작과 우클릭 상호작용이 완성됩니다.", () => setMode("maker"), "추천")}
            {card(<Image size={28} />, "그림 한 장으로", "그림이나 사진 한 장을 넣으면 걷고 자고, 부끄러워하거나 웃는 등 모든 동작이 있는 캐릭터가 됩니다.", () => setMode("picture"))}
            {card(<Sparkles size={28} />, "AI로 그리기", "사진을 보고 AI가 도트 캐릭터와 걷는 자세를 그립니다. 나머지 동작과 상호작용도 함께 만들어집니다.", () => setMode("ai"))}
          </ul>
          <h2>직접 만들기</h2>
          <ul>
            {card(<Brush size={28} />, "빈 그림판에서", "대기 그림 하나만 그리면 나머지 동작은 자동으로 채울 수 있습니다.", () => setSizing(true))}
            {card(<Grid2x2 size={28} />, "스프라이트 시트로", "시트를 칸으로 자르고 줄마다 동작을 정합니다.", () => sheetFile.current?.click())}
            {card(<FileDown size={28} />, "파일 가져오기", ".pixelpot 파일이나 시메지 압축 파일을 엽니다.", onImport)}
          </ul>
        </div>
      )}
      {mode === "maker" && <MakerPage onDone={finish} />}
      {mode === "picture" && <PicturePage dropped={dropped?.[0]} onDone={finish} />}
      {/* 다른 화면에 다녀와도 그리던 AI 작업이 이어지도록 숨기기만 한다. */}
      <div hidden={mode !== "ai"}>
        <CreatePage
          active={active && mode === "ai"} dropped={mode === "ai" ? dropped : undefined}
          onSettings={onSettings} onCreated={(c) => finish(c, true)}
        />
      </div>
      <input
        ref={sheetFile} type="file" accept="image/png,image/webp,image/bmp" hidden
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) void ui.attempt(decode(f)).then(setSheet);
          e.target.value = "";
        }}
      />
      {sizing && <SizeDialog onClose={() => setSizing(false)} onDone={(w, h) => { setSizing(false); void draft([["idle", [blank(w, h)]]], h); }} />}
      {sheet && (
        <SheetDialog
          sheet={sheet} onClose={() => setSheet(undefined)}
          onDone={(groups) => { setSheet(undefined); void draft(groups, groups[0][1][0].height); }}
        />
      )}
    </>
  );
}
