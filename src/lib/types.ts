// Rust의 src-tauri/src/model.rs와 같은 형태를 유지한다.

export type BuiltinAction =
  | "idle" | "walk" | "run" | "sit" | "sleep" | "climb"
  | "ceiling" | "fall" | "land" | "drag" | "react"
  | "shy" | "laugh" | "scorn" | "curious" | "notice";

/** 기본 동작 이름이거나, 사용자가 붙인 동작 이름. Rust의 Action과 같은 형태다. */
export type Action = BuiltinAction | (string & {});

/** Rust의 MAX_ACTION_CHARS와 같은 값 */
export const MAX_CUSTOM_ACTION = 24;
/** Rust의 MAX_ACTIONS와 같은 값 */
export const MAX_ACTIONS = 64;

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
export const INTERACTIONS: BuiltinAction[] = ["shy", "laugh", "scorn", "curious", "notice"];

export const ACTIONS: { id: BuiltinAction; label: string; hint: string }[] = [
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

export const isBuiltinAction = (action: Action): action is BuiltinAction =>
  ACTIONS.some((a) => a.id === action);

/** 화면에 보여 줄 동작 이름. 사용자 동작은 붙인 이름을 그대로 쓴다. */
export const actionLabel = (action: Action): string =>
  ACTIONS.find((a) => a.id === action)?.label ?? action;

export const actionHint = (action: Action): string =>
  ACTIONS.find((a) => a.id === action)?.hint ??
  `우클릭 메뉴에서 '${action}'을(를) 고르면 한 번 재생합니다.`;

/**
 * 새 사용자 동작 이름이 쓸 수 있는지 살핀다. 쓸 수 있으면 undefined.
 * Rust의 Action::parse, Character::normalize와 같은 규칙을 따른다.
 */
export function addActionProblem(name: string, existing: Action[]): string | undefined {
  if (existing.length >= MAX_ACTIONS) return `동작은 ${MAX_ACTIONS}개까지 쓸 수 있습니다.`;
  const trimmed = name.trim();
  if (!trimmed) return "동작 이름을 입력해 주세요.";
  if ([...trimmed].length > MAX_CUSTOM_ACTION) return `동작 이름은 ${MAX_CUSTOM_ACTION}자까지 쓸 수 있습니다.`;
  if (/[\u0000-\u001f\u007f-\u009f]/.test(trimmed)) return "동작 이름에 줄바꿈이나 제어 문자를 쓸 수 없습니다.";
  const lower = trimmed.toLowerCase();
  if (ACTIONS.some((a) => a.id.toLowerCase() === lower)) return "기본 동작과 같은 이름은 쓸 수 없습니다.";
  if (existing.some((a) => a.toLowerCase() === lower)) return "이미 있는 동작과 같은 이름입니다.";
  return undefined;
}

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
