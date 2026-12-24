// Rust 명령(src-tauri/src/commands.rs)의 타입 래퍼. 컴포넌트는 invoke를 직접 부르지 않는다.
import { invoke } from "@tauri-apps/api/core";
import type { AiGenerated, AiProvider, AiRequest, Character, ImageInfo, Instance, Settings } from "./types";

export const api = {
  listCharacters: () => invoke<Character[]>("list_characters"),
  saveCharacter: (character: Character) => invoke<Character>("save_character", { character }),
  duplicateCharacter: (id: string) => invoke<Character>("duplicate_character", { id }),
  deleteCharacter: (id: string) => invoke<void>("delete_character", { id }),
  putImage: (bytes: Uint8Array) => invoke<ImageInfo>("put_image", bytes),
  getImage: (hash: string) => invoke<ArrayBuffer>("get_image", { hash }),
  importPath: (path: string) => invoke<Character[]>("import_path", { path }),
  exportCharacter: (id: string, path: string) => invoke<void>("export_character", { id, path }),
  spawn: (id: string) => invoke<void>("spawn", { id }),
  dismiss: (instanceId: string) => invoke<void>("dismiss", { instanceId }),
  dismissAll: () => invoke<void>("dismiss_all"),
  listInstances: () => invoke<Instance[]>("list_instances"),
  getSettings: () => invoke<Settings>("get_settings"),
  saveSettings: (settings: Settings) => invoke<Settings>("save_settings", { settings }),
  aiServices: () => invoke<AiProvider[]>("ai_services"),
  /** secret이 비어 있으면 등록된 키를 지운다. */
  setAiKey: (provider: AiProvider, account: string, secret: string) => invoke<void>("set_ai_key", { provider, account, secret }),
  generateImage: (request: AiRequest) => invoke<AiGenerated>("generate_image", { request }),
};
