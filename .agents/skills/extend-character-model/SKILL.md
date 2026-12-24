---
name: extend-character-model
description: PixelPot 캐릭터 데이터에 동작(Action), 행동 설정, 필드를 추가하거나 DB 스키마나 .pixelpot 패키지 형식을 바꿀 때 사용한다. Rust와 TypeScript 양쪽에서 고칠 곳과 호환성 규칙을 담고 있다.
---

# 캐릭터 모델 확장

형식의 기준은 `src-tauri/src/model.rs`, 설명은 `docs/data-format.md`다.

## 필드 추가

1. `model.rs`에 필드를 추가하고 이전 데이터를 읽도록 `#[serde(default)]`를 붙인다. (`Behavior`, `Weights`, `Settings`는 구조체 전체에 이미 붙어 있으니 `Default` 구현만 고친다.)
2. 숫자라면 `normalize`에서 범위를 제한한다. 패키지로 들어온 값은 신뢰할 수 없다.
3. `src/lib/types.ts`의 타입과 `newCharacter()`에 추가한다.
4. 편집 UI는 `src/features/editor/BehaviorPanel.tsx`, 앱 설정은 `src/features/settings/SettingsPage.tsx`에 둔다.
5. `builtin.rs`와 `shimeji.rs`가 `Character`를 직접 만든다. 컴파일 오류를 따라가면 된다.

## 동작 추가

1. `model.rs`의 `Action`과 `fallback()`
2. `src/lib/types.ts`의 `Action`과 `ACTIONS` (편집기 목록과 저장 순서), `src/lib/animation.ts`의 `FALLBACK`, `src/lib/motions.ts`와 `src/features/create/parts.ts`의 자동 프레임
3. `engine/sim.rs`: 언제 시작하고 끝나는지. `begin`, `decide`, `step`을 고치고 단위 테스트를 추가한다.
4. 필요하면 `engine/window.rs`의 `MENU_ACTIONS`, `shimeji.rs`의 `NAMES`와 `DEFAULTS`, `builtin.rs`의 그림

이전 버전 앱은 모르는 동작이 든 패키지를 읽지 못한다. 동작을 추가했다면 `package.rs`의 `FORMAT_VERSION`을 올린다.

## 확인

테스트를 돌린 뒤 `verify-pixelpot` 스킬로 실제 앱에서 확인하고, `docs/data-format.md`와 `docs/status.md`를 고친다.
