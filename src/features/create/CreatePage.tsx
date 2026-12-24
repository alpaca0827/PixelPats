import { ImagePlus, Sparkles, Wand2, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Player } from "../../components/Player";
import { Slider, useUi } from "../../components/ui";
import { api } from "../../lib/api";
import { decodeWithin, fromBase64, toBase64, toPng } from "../../lib/images";
import { cutout, pickKey } from "../../lib/pixelize";
import type { Pixels } from "../../lib/pixels";
import type { Action, AiProvider, Character } from "../../lib/types";
import { buildCharacter } from "./build";
import { characterPrompt, STEPS, stepPrompt } from "./prompts";

const MAX_PHOTOS = 4;
/** Rust의 MAX_REFERENCE_SIDE와 같은 값 */
const REFERENCE_SIDE = 511;
const WORK_SIDE = 1024;
const HEIGHTS = [64, 96, 128, 192, 256, 384, 512];
const COLORS = [8, 16, 24, 32, 64, 128];
const NAMES: Record<AiProvider, string> = { cloudflare: "Cloudflare", pollinations: "Pollinations" };
const PREVIEWS: { action: Action; label: string }[] = [
  { action: "idle", label: "대기" }, { action: "walk", label: "걷기" }, { action: "react", label: "반응" },
];

interface Picture { id: number; pixels: Pixels; url: string }
interface Candidate extends Picture { source: string; steps: Pixels[] }

let nextId = 0;
const picture = async (pixels: Pixels): Promise<Picture> => ({ id: nextId++, pixels, url: URL.createObjectURL(await toPng(pixels)) });
const reference = async (p: Pixels) => toBase64(await decodeWithin(await toPng(p), REFERENCE_SIDE));

export function CreatePage({ active, onSettings, onCreated }: {
  active: boolean; onSettings: () => void; onCreated: (c: Character) => void;
}) {
  const ui = useUi();
  const file = useRef<HTMLInputElement>(null);
  const [services, setServices] = useState<AiProvider[]>([]);
  const [photos, setPhotos] = useState<Picture[]>([]);
  const [name, setName] = useState("");
  const [note, setNote] = useState("");
  const [candidates, setCandidates] = useState<Candidate[]>([]);
  const [chosenId, setChosenId] = useState<number>();
  const [height, setHeight] = useState(128);
  const [colors, setColors] = useState(32);
  const [tolerance, setTolerance] = useState(90);
  const [busy, setBusy] = useState<string>();
  const [result, setResult] = useState<Character>();
  const [problem, setProblem] = useState<string>();
  const [agreed, setAgreed] = useState("");
  /** 취소하면 값을 올려, 늦게 도착한 결과를 버린다. */
  const run = useRef(0);
  /** 한도가 끝난 동안 같은 알림을 그림마다 되풀이하지 않는다. */
  const lastSkip = useRef("");

  useEffect(() => {
    if (active) void ui.attempt(api.aiServices()).then((s) => s && setServices(s));
  }, [active, ui]);

  const chosen = candidates.find((c) => c.id === chosenId);

  // 옵션을 바꾸는 동안 계속 계산하지 않도록 잠시 모았다가 만든다.
  useEffect(() => {
    if (!chosen) return;
    let live = true;
    const timer = setTimeout(async () => {
      try {
        const [base, ...steps] = [chosen.pixels, ...chosen.steps].map((p) => cutout(p, tolerance));
        const c = await buildCharacter(base, steps, { name: "", height, colors });
        if (!live) return;
        setResult(c);
        setProblem(undefined);
      } catch (e) {
        if (!live) return;
        setResult(undefined);
        setProblem(e instanceof Error ? e.message : String(e));
      }
    }, 200);
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [chosen, height, colors, tolerance]);

  const addPhotos = async (files: File[]) => {
    const room = MAX_PHOTOS - photos.length;
    if (files.length > room) ui.toast(`사진은 ${MAX_PHOTOS}장까지 쓸 수 있습니다.`);
    for (const f of files.slice(0, room)) {
      const added = await ui.attempt(decodeWithin(f, WORK_SIDE).then(picture, () => {
        throw new Error(`'${f.name}' 파일을 읽지 못했습니다. PNG, JPG, WebP 이미지를 골라 주세요.`);
      }));
      if (added) setPhotos((p) => [...p, added]);
    }
  };
  const removePhoto = (p: Picture) => {
    URL.revokeObjectURL(p.url);
    setPhotos((list) => list.filter((x) => x !== p));
  };
  const addCandidate = async (pixels: Pixels, source: string) => {
    const c: Candidate = { ...(await picture(pixels)), source, steps: [] };
    setCandidates((list) => [...list, c]);
    setChosenId(c.id);
  };

  const agree = async () => {
    const names = services.map((s) => NAMES[s]).join(", ");
    if (agreed === names) return true;
    const ok = await ui.confirm({
      title: "사진을 외부 AI로 보낼까요?",
      body: `고른 사진과 설명을 외부 서비스(${names})로 보내 그림을 만듭니다. 앞선 서비스의 한도가 끝나면 다음 서비스로 보냅니다. 다른 사람의 얼굴이나 공개하면 안 되는 사진은 넣지 마세요.`,
      action: "보내기",
    });
    if (ok) setAgreed(names);
    return ok;
  };
  const draw = async (prompt: string, images: string[]) => {
    const made = await api.generateImage({ prompt, images, seed: Math.floor(Math.random() * 2 ** 31) });
    const skip = made.skipped.join("\n");
    if (skip && skip !== lastSkip.current) ui.toast(`${skip}\n대신 ${NAMES[made.provider]}에서 만들었습니다.`);
    lastSkip.current = skip;
    return { pixels: await decodeWithin(fromBase64(made.image), WORK_SIDE), source: NAMES[made.provider] };
  };
  /** AI 작업 하나를 진행한다. 취소된 작업의 결과와 오류는 버린다. */
  const work = async (label: string, job: (live: () => boolean) => Promise<void>) => {
    if (!(await agree())) return;
    const mine = ++run.current;
    const live = () => mine === run.current;
    setBusy(label);
    try {
      await job(live);
    } catch (e) {
      if (live()) ui.toast(`${e instanceof Error ? e.message : e}\nAI 없이 변환할 수도 있습니다.`, "error");
    }
    if (live()) setBusy(undefined);
  };
  const drawCharacter = () =>
    work("캐릭터를 그리는 중입니다", async (live) => {
      const images = await Promise.all(photos.map((p) => reference(p.pixels)));
      const made = await draw(characterPrompt(pickKey(photos.map((p) => p.pixels)).name, note), images);
      if (live()) await addCandidate(made.pixels, made.source);
    });
  const drawSteps = (c: Candidate) =>
    work("걷는 자세를 그리는 중입니다", async (live) => {
      const key = pickKey([cutout(c.pixels, tolerance)]).name;
      const image = await reference(c.pixels);
      const steps: Pixels[] = [];
      for (const pose of STEPS) {
        steps.push((await draw(stepPrompt(key, pose), [image])).pixels);
        if (!live()) return;
      }
      setCandidates((list) => list.map((x) => (x.id === c.id ? { ...x, steps } : x)));
    });

  const finish = async () => {
    if (!result) return;
    const saved = await ui.attempt(api.saveCharacter({ ...result, name: name.trim() || "새 캐릭터" }));
    if (saved) onCreated(saved);
  };

  return (
    <>
      <header className="page-head"><h1>AI로 생성하기</h1></header>
      <div className="settings create">
        <section className="panel">
          <h2>1. 캐릭터 사진</h2>
          <p className="muted">같은 캐릭터가 나온 사진을 {MAX_PHOTOS}장까지 넣으세요. 온몸이 보이고 배경이 단순할수록 좋습니다.</p>
          <ul className="photos">
            {photos.map((p) => (
              <li key={p.id}>
                <img src={p.url} alt="" />
                <button className="icon" title="사진 빼기" aria-label="사진 빼기" onClick={() => removePhoto(p)}><X size={14} /></button>
              </li>
            ))}
            {photos.length < MAX_PHOTOS && (
              <button onClick={() => file.current?.click()}><ImagePlus size={20} /> 사진 추가</button>
            )}
          </ul>
          <input
            ref={file} type="file" hidden multiple accept="image/png,image/jpeg,image/webp,image/gif,image/bmp"
            onChange={(e) => {
              void addPhotos([...(e.target.files ?? [])]);
              e.target.value = "";
            }}
          />
          <label className="field">
            원하는 느낌 (선택)
            <textarea rows={2} maxLength={500} value={note} placeholder="예: 빨간 망토를 두르고 웃는 얼굴" onChange={(e) => setNote(e.target.value)} />
          </label>
          {services.length === 0 && (
            <div className="row">
              <p className="muted">AI로 그리려면 무료 서비스의 API 키가 필요합니다.</p>
              <button onClick={onSettings}>설정 열기</button>
            </div>
          )}
          <div className="button-row">
            <button className="primary" disabled={!photos.length || !services.length || !!busy} onClick={() => void drawCharacter()}>
              <Sparkles size={16} /> {candidates.length ? "AI로 하나 더 그리기" : "AI로 도트 캐릭터 그리기"}
            </button>
            <button disabled={!photos.length || !!busy} onClick={() => void ui.attempt(addCandidate(photos[0].pixels, "AI 없이 변환"))}>
              <Wand2 size={16} /> 첫 사진을 AI 없이 변환
            </button>
          </div>
        </section>

        {busy && (
          <section className="panel row" role="status">
            <span>{busy}<small>한 장에 최대 2분까지 걸릴 수 있습니다.</small></span>
            <button
              onClick={() => {
                run.current++;
                setBusy(undefined);
              }}
            >취소</button>
          </section>
        )}

        {candidates.length > 0 && (
          <section className="panel">
            <h2>2. 마음에 드는 그림 고르기</h2>
            <ul className="candidates">
              {candidates.map((c) => (
                <li key={c.id}>
                  <button aria-pressed={c.id === chosenId} disabled={!!busy} onClick={() => setChosenId(c.id)}>
                    <span className="stage"><img src={c.url} alt="" /></span>
                    <small>{c.source}{c.steps.length > 0 && " · 걷기 있음"}</small>
                  </button>
                </li>
              ))}
            </ul>
          </section>
        )}

        {chosen && (
          <section className="panel">
            <h2>3. 다듬고 저장하기</h2>
            {problem && <p className="muted">{problem}</p>}
            {result && (
              <div className="previews">
                {PREVIEWS.map(({ action, label }) => {
                  const anim = result.animations.find((a) => a.action === action)!;
                  return (
                    <div key={action}>
                      <div className="stage"><Player frames={anim.frames} looped pixelated /></div>
                      <small>{label}</small>
                    </div>
                  );
                })}
              </div>
            )}
            <div className="row">
              <span>
                걷는 자세
                <small>{chosen.steps.length ? "AI가 그린 자세 두 장으로 걷습니다." : "지금은 몸을 기울여 뒤뚱뒤뚱 걷습니다. AI로 다리를 움직이는 자세를 그릴 수 있습니다."}</small>
              </span>
              <button disabled={!services.length || !!busy} onClick={() => void drawSteps(chosen)}>
                <Sparkles size={16} /> {chosen.steps.length ? "다시 그리기" : "AI로 걷기 그리기"}
              </button>
            </div>
            <div className="option">
              <span>도트 높이<small>클수록 세밀하고, 작을수록 도트 느낌이 강합니다.</small></span>
              <div className="button-row">
                {HEIGHTS.map((h) => <button key={h} aria-pressed={h === height} onClick={() => setHeight(h)}>{h}px</button>)}
              </div>
            </div>
            <div className="option">
              <span>색 수</span>
              <div className="button-row">
                {COLORS.map((n) => <button key={n} aria-pressed={n === colors} onClick={() => setColors(n)}>{n}</button>)}
              </div>
            </div>
            <Slider
              label="배경 지우기 강도" hint="배경이 남으면 높이고, 캐릭터가 지워지면 낮추세요."
              min={0} max={200} step={5} value={tolerance} onChange={setTolerance}
            />
            <label className="field">
              캐릭터 이름
              <input value={name} maxLength={80} placeholder="새 캐릭터" onChange={(e) => setName(e.target.value)} />
            </label>
            <div className="modal-actions">
              <button className="primary" disabled={!result || !!busy} onClick={() => void finish()}>저장하고 편집하기</button>
            </div>
          </section>
        )}
      </div>
    </>
  );
}
