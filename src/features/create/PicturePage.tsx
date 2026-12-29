import { ImagePlus } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { MotionGrid } from "../../components/ShotPlayer";
import { Slider, Toggle, useUi } from "../../components/ui";
import { api } from "../../lib/api";
import { decodeWithin } from "../../lib/images";
import { makeMotions, type Motions } from "../../lib/motions";
import { cutout } from "../../lib/pixelize";
import { crop, usedColors, visibleRect, type Pixels } from "../../lib/pixels";
import { ACTIONS, type Action, type Character } from "../../lib/types";
import { animate, buildCharacter, selectMotions, startScale } from "./build";
import { MotionOptions } from "./MotionOptions";

const WORK_SIDE = 1024;
const HEIGHTS = [32, 48, 64, 96, 128, 192, 256];
const COLORS = [8, 16, 32, 64, 128];
/** 원본을 그대로 쓸 때 메모리를 지나치게 쓰지 않는 높이 */
const KEEP_SIDE = 512;

/** 그림 한 장을 넣으면 움직이는 캐릭터로 만들어 준다. */
export function PicturePage({ dropped, onDone }: { dropped?: File; onDone: (c: Character, edit: boolean) => void }) {
  const ui = useUi();
  const file = useRef<HTMLInputElement>(null);
  const [source, setSource] = useState<Pixels>();
  const [small, setSmall] = useState<Pixels>();
  const [name, setName] = useState("");
  const [dots, setDots] = useState(true);
  const [height, setHeight] = useState(96);
  const [colors, setColors] = useState(32);
  const [clear, setClear] = useState(true);
  const [tolerance, setTolerance] = useState(60);
  const [facing, setFacing] = useState<"left" | "right">("right");
  const [selected, setSelected] = useState<Action[]>(() => ACTIONS.map(({ id }) => id));
  const [result, setResult] = useState<{ motions: Motions; height: number }>();
  const [problem, setProblem] = useState<string>();
  const [busy, setBusy] = useState(false);
  const motions = useMemo(() => result && selectMotions(result.motions, selected), [result, selected]);
  const choices = useMemo<Action[]>(() => ACTIONS.map(({ id }) => id), []);

  const open = async (f: File) => {
    const p = await ui.attempt(decodeWithin(f, WORK_SIDE).catch(() => {
      throw new Error(`'${f.name}' 파일을 읽지 못했습니다. PNG, JPG, WebP 이미지를 골라 주세요.`);
    }));
    const kept = p && (await ui.attempt(decodeWithin(f, KEEP_SIDE)));
    if (!p || !kept) return;
    // 이미 도트 그림이면 다시 줄이지 않고 그대로 쓴다.
    const pixelArt = Math.max(p.width, p.height) <= 256 && usedColors(p, 129).length <= 128;
    setDots(!pixelArt);
    setSource(p);
    setSmall(kept);
    setResult(undefined);
    setName((n) => n || f.name.replace(/\.[^.]+$/, "").slice(0, 80));
  };
  const latest = useRef(open);
  latest.current = open;
  useEffect(() => {
    if (dropped) void latest.current(dropped);
  }, [dropped]);

  // 붙여넣기로도 그림을 넣을 수 있다.
  useEffect(() => {
    const paste = (e: ClipboardEvent) => {
      const f = [...(e.clipboardData?.files ?? [])].find((x) => x.type.startsWith("image/"));
      if (f) void latest.current(f);
    };
    window.addEventListener("paste", paste);
    return () => window.removeEventListener("paste", paste);
  }, []);

  useEffect(() => {
    if (!source || !small) return;
    const timer = setTimeout(() => {
      try {
        const from = dots ? source : small;
        const cut = clear ? cutout(from, tolerance) : from;
        if (dots) {
          setResult({ motions: animate(cut, [], height, colors, facing), height });
        } else {
          const box = visibleRect(cut);
          if (!box) throw new Error("배경을 지웠더니 남은 그림이 없습니다. 배경 지우기 강도를 낮춰 보세요.");
          setResult({ motions: makeMotions({ stand: crop(cut, box), facing, smooth: true }), height: box.height });
        }
        setProblem(undefined);
      } catch (e) {
        setResult(undefined);
        setProblem(e instanceof Error ? e.message : String(e));
      }
    }, 150);
    return () => clearTimeout(timer);
  }, [source, small, dots, height, colors, clear, tolerance, facing]);

  const finish = async (edit: boolean) => {
    if (!result || !motions) return;
    setBusy(true);
    const c = await ui.attempt(
      buildCharacter(motions, { name, facing, pixelated: dots, scale: startScale(result.height) }).then(api.saveCharacter),
    );
    setBusy(false);
    if (c) onDone(c, edit);
  };

  return (
    <div className="settings create">
      <section className="panel">
        <button className="dropzone" onClick={() => file.current?.click()}>
          <ImagePlus size={26} />
          {source ? "다른 그림으로 바꾸기" : "그림을 고르거나 여기로 끌어다 놓으세요"}
          <small>Ctrl+V로 붙여넣어도 됩니다. 온몸이 나오고 배경이 단순한 그림이 좋습니다.</small>
        </button>
        <input
          ref={file} type="file" hidden accept="image/png,image/jpeg,image/webp,image/gif,image/bmp"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) void open(f);
            e.target.value = "";
          }}
        />
      </section>
      {source && (
        <section className="panel">
          <h2>이렇게 움직입니다</h2>
          {problem && <p className="muted">{problem}</p>}
          {motions && <MotionGrid motions={motions} pixelated={dots} />}
          <div className="option">
            <span>그림이 보는 쪽<small>벽을 오르거나 달릴 때 방향이 맞게 됩니다.</small></span>
            <div className="button-row">
              <button aria-pressed={facing === "left"} onClick={() => setFacing("left")}>← 왼쪽</button>
              <button aria-pressed={facing === "right"} onClick={() => setFacing("right")}>오른쪽 →</button>
            </div>
          </div>
          <Toggle label="배경 지우기" hint="배경이 이미 투명하면 그대로 둡니다." value={clear} onChange={setClear} />
          {clear && (
            <Slider
              label="지우기 강도" hint="배경이 남으면 높이고, 캐릭터가 지워지면 낮추세요."
              min={0} max={200} step={5} value={tolerance} onChange={setTolerance}
            />
          )}
          <div className="option">
            <span>그림 느낌</span>
            <div className="button-row">
              <button aria-pressed={!dots} onClick={() => setDots(false)}>원본 그대로</button>
              <button aria-pressed={dots} onClick={() => setDots(true)}>도트로 바꾸기</button>
            </div>
          </div>
          {dots && (
            <>
              <div className="option">
                <span>도트 높이<small>작을수록 도트 느낌이 강합니다.</small></span>
                <div className="button-row">
                  {HEIGHTS.map((h) => <button key={h} aria-pressed={h === height} onClick={() => setHeight(h)}>{h}</button>)}
                </div>
              </div>
              <div className="option">
                <span>색 수</span>
                <div className="button-row">
                  {COLORS.map((n) => <button key={n} aria-pressed={n === colors} onClick={() => setColors(n)}>{n}</button>)}
                </div>
              </div>
            </>
          )}
          <MotionOptions
            title="만들 동작" hint="×로 빼거나, 기본 동작을 다시 넣거나, 새 이름의 동작을 더할 수 있습니다. 대기는 뺄 수 없습니다."
            value={selected} choices={choices} onChange={setSelected}
          />
          <label className="field">
            이름
            <input value={name} maxLength={80} placeholder="새 캐릭터" onChange={(e) => setName(e.target.value)} />
          </label>
          <div className="modal-actions">
            <button disabled={!motions || busy} onClick={() => void finish(true)}>편집기에서 더 다듬기</button>
            <button className="primary" disabled={!motions || busy} onClick={() => void finish(false)}>완성하고 바탕화면에 부르기</button>
          </div>
        </section>
      )}
    </div>
  );
}
