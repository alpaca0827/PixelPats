// Rust의 src-tauri/src/model.rs와 같은 형태를 유지한다.

export type Action =
  | "idle" | "walk" | "run" | "sit" | "sleep" | "climb"
  | "ceiling" | "fall" | "land" | "drag" | "react"
  | "shy" | "laugh" | "scorn" | "curious" | "notice";

export interface Frame {
  image: string;
  durationMs: number;
  anchorX: number;
  anchorY: number;
}

export interface Animation {
  action: Action;
  looped: boolean;
  frames: Frame[];
}

export interface Weights {
  idle: number;
  walk: number;
  run: number;
  sit: number;
  sleep: number;
  climb: number;
}

export interface Behavior {
  speed: number;
  gravity: number;
  weights: Weights;
  draggable: boolean;
  throwable: boolean;
  reactToClick: boolean;
  reactToOthers: boolean;
  followCursor: boolean;
}

export interface Character {
  id: string;
  name: string;
  author: string;
  description: string;
  scale: number;
  pixelated: boolean;
  facing: "left" | "right";
  behavior: Behavior;
  /** 우클릭 메뉴의 "변신"으로 바뀔 캐릭터의 id. 비어 있으면 변신하지 않는다. */
  transform: string;
  animations: Animation[];
  createdAt: number;
  updatedAt: number;
}

export interface Settings {
  restoreSession: boolean;
  launchAtStartup: boolean;
  alwaysOnTop: boolean;
  walkOnWindows: boolean;
  hideOnFullscreen: boolean;
  globalScale: number;
  maxPets: number;
  checkUpdates: boolean;
}

export interface Instance {
  id: string;
  characterId: string;
  x: number;
  y: number;
}

export type AiProvider = "codex" | "cloudflare" | "pollinations";

/** Rust의 src-tauri/src/ai.rs와 같은 형태 */
export interface AiRequest {
  prompt: string;
  /** Base64 PNG, 가로세로 511px 이하 */
  images: string[];
  seed: number;
}

export interface AiGenerated {
  image: string;
  provider: AiProvider;
  skipped: string[];
}

export interface ImageInfo {
  hash: string;
  width: number;
  height: number;
}

/** 우클릭 메뉴에서 시키는 상호작용 동작. 만든 캐릭터에는 이 동작의 그림이 함께 만들어진다. */
export const INTERACTIONS: Action[] = ["shy", "laugh", "scorn", "curious", "notice"];

export const ACTIONS: { id: Action; label: string; hint: string }[] = [
  { id: "idle", label: "대기", hint: "가만히 서 있을 때. 다른 동작의 그림이 없으면 이 그림을 씁니다." },
  { id: "walk", label: "걷기", hint: "바닥이나 창 위를 걸을 때" },
  { id: "run", label: "달리기", hint: "빠르게 이동할 때" },
  { id: "sit", label: "앉기", hint: "앉아서 쉴 때" },
  { id: "sleep", label: "잠자기", hint: "오래 쉴 때" },
  { id: "climb", label: "벽 오르기", hint: "화면 옆을 오를 때. 기준점을 벽에 닿는 곳에 둡니다." },
  { id: "ceiling", label: "천장", hint: "화면 위에 매달릴 때. 기준점을 천장에 닿는 곳에 둡니다." },
  { id: "fall", label: "떨어지기", hint: "공중에 있을 때" },
  { id: "land", label: "착지", hint: "높은 곳에서 떨어져 바닥에 닿은 직후" },
  { id: "drag", label: "잡히기", hint: "마우스로 끌 때" },
  { id: "react", label: "반응", hint: "클릭하거나 다른 캐릭터를 만났을 때" },
  { id: "shy", label: "부끄러워 함", hint: "우클릭 메뉴에서 '부끄러워 함'을 골랐을 때" },
  { id: "laugh", label: "웃음", hint: "우클릭 메뉴에서 '웃음'을 골랐을 때" },
  { id: "scorn", label: "한심", hint: "우클릭 메뉴에서 '한심'을 골랐을 때" },
  { id: "curious", label: "궁금함", hint: "우클릭 메뉴에서 '궁금함'을 골랐을 때" },
  { id: "notice", label: "유저를 발견", hint: "우클릭 메뉴에서 '유저를 발견'을 골랐을 때" },
];

export function newCharacter(): Character {
  return {
    id: "",
    name: "새 캐릭터",
    author: "",
    description: "",
    scale: 3,
    pixelated: true,
    facing: "right",
    behavior: {
      speed: 60,
      gravity: 1800,
      weights: { idle: 3, walk: 5, run: 1, sit: 2, sleep: 0.5, climb: 2 },
      draggable: true,
      throwable: true,
      reactToClick: true,
      reactToOthers: true,
      followCursor: false,
    },
    transform: "",
    animations: [{ action: "idle", looped: true, frames: [] }],
    createdAt: 0,
    updatedAt: 0,
  };
}

/** apiKey는 구독이 아니라 API 키로 로그인해 쓴 만큼 요금이 붙는 상태다. */
export type CodexState = "missing" | "signedOut" | "signedIn" | "apiKey";

export interface UpdateInfo {
  version: string;
  notes: string;
}

export interface UpdateState {
  version: string;
  configured: boolean;
  found?: UpdateInfo;
}
