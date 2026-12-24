# 구조

PixelPot은 두 부분으로 나뉜다.

- **캐릭터 엔진 (Rust, Win32)**: 바탕화면의 캐릭터를 움직이고 그린다. WebView를 쓰지 않는다.
- **관리 창 (React, Tauri WebView)**: 라이브러리, 편집기, 설정. 닫으면 WebView까지 해제되고 캐릭터와 트레이만 남는다.

## 모듈

| 위치 | 역할 |
|---|---|
| `src-tauri/src/lib.rs` | 앱 조립, 트레이, 관리 창, 시작과 종료 |
| `src-tauri/src/commands.rs` | 프런트엔드가 부르는 Tauri 명령 |
| `src-tauri/src/model.rs` | 캐릭터, 설정 데이터 모델과 값 검증 |
| `src-tauri/src/store.rs` | SQLite 저장소 |
| `src-tauri/src/package.rs` | `.pixelpot` 가져오기/내보내기, 가져올 파일의 종류 판별 |
| `src-tauri/src/shimeji.rs` | 시메지 캐릭터 가져오기 |
| `src-tauri/src/builtin.rs` | 마스코트 "푸른 나비" 그리기, 앱 아이콘 원본 |
| `src-tauri/src/ai.rs` | 참조 이미지로 그림을 만드는 AI 서비스 호출과 자동 전환 |
| `src-tauri/src/codex.rs` | 사용자가 설치한 Codex CLI 찾기, 로그인, 그림 받기 |
| `src-tauri/src/update.rs` | 새 버전 확인, 트레이 알림, 설치 |
| `src-tauri/src/keys.rs` | API 키 보관 (Windows 자격 증명 관리자) |
| `src-tauri/src/engine/mod.rs` | 엔진 스레드에 명령을 보내는 핸들 |
| `src-tauri/src/engine/sim.rs` | 이동과 행동 규칙. OS에 의존하지 않는 순수 로직 |
| `src-tauri/src/engine/sprite.rs` | PNG → GDI 비트맵 |
| `src-tauri/src/engine/window.rs` | 레이어드 창, 입력, 우클릭 메뉴, 모니터/창 탐지 |
| `src/lib/api.ts` | 명령 래퍼. 컴포넌트는 이것만 쓴다 |
| `src/lib/types.ts` | `model.rs`와 짝이 되는 타입 |
| `src/lib/pixels.ts` | 픽셀 편집 순수 함수 |
| `src/lib/pixelize.ts` | 배경 제거, 도트 변환, 프레임 변형 순수 함수 |
| `src/lib/motions.ts` | 그림 한 장으로 모든 동작의 프레임을 만드는 순수 함수 |
| `src/features/create/` | 만들기: 방법 고르기(`CreateHub`), 부품 꾸미기(`parts.ts`, `MakerPage`), 그림 한 장(`PicturePage`), AI(`CreatePage`, `prompts.ts`), 저장(`build.ts`) |
| `src/features/editor/` | 편집기: 상태와 명령(`Editor`), 그리기와 확대(`PixelCanvas`), 프레임 목록(`Timeline`), 대화상자(`dialogs`), 성격(`BehaviorPanel`) |
| `src/features/*` | 화면별 컴포넌트 |

## 주요 결정과 이유

- **상단 바는 직접 그린다** (`src/components/TitleBar.tsx`). 둥근 모서리는 CSS가 아니라 `lib.rs`의 `round_corners`가 DWM에 요청한다.
- **캐릭터마다 레이어드 창 하나** (`UpdateLayeredWindow`). 캐릭터마다 WebView를 띄우는 방식보다 메모리를 훨씬 적게 쓰고, 투명한 픽셀은 OS가 알아서 클릭을 뒤로 통과시킨다.
- **엔진 스레드 하나가 모든 캐릭터 창을 소유**한다. Win32 창은 만든 스레드에서만 다룰 수 있다. 다른 스레드는 `Engine::send`로 명령만 보낸다.
- **커서 따라오기는 모든 캐릭터가 난다** (`Support::Flying`, `step_fly`). 이때는 바닥, 벽, 창 윗변을 무시하고, 끄면 떨어져서 원래 행동으로 돌아간다.
- **AI 요청은 Rust에서 보낸다.** API 키를 WebView에 돌려주지 않고 CSP도 넓히지 않기 위해서다. 키는 DB와 패키지에 넣지 않는다.
- **사진은 사용자가 동의한 뒤에만 보낸다.** 다시 그려 511px 이하로 줄이므로 위치 정보 같은 메타데이터는 빠진다.
- **이미지는 DB의 BLOB**이다. 내용 해시가 키라서 중복이 없고, 캐릭터와 이미지가 어긋나지 않는다.
- **편집기의 간편/전문가 모드는 같은 데이터를 다룬다.** 보이는 도구만 다르다. 전문가 도구는 `TOOLS`에 `pro: true`로 표시한다.
- **편집기에서 프레임을 바꾸는 작업은 모두 `enqueue`를 거친다.** 그림 저장이 비동기라, 순서를 지키지 않으면 다른 프레임이 바뀐다.
- **끌기 중의 값은 React 상태가 아니라 ref에서 읽는다.** 손을 떼는 순간 마지막 이동이 아직 화면에 반영되지 않았을 수 있다.
- **끌어다 놓은 파일은 Rust가 읽는다** (`read_image_file`). Tauri가 놓기를 가로채 웹뷰는 경로만 받는다. 같은 이유로 HTML 끌어다 놓기를 쓸 수 없어 프레임 순서는 포인터로 바꾼다.
- **타이머 주기**: 움직이는 캐릭터가 있으면 15ms, 모두 멈춰 있으면 50ms, 캐릭터가 없으면 타이머를 끈다. 위치와 그림이 그대로면 그리지 않는다.

## 반드시 지킬 규칙

1. `window.rs`의 창 프로시저에서 `STATE`를 빌려 작업하지 않는다. `SetWindowPos`, `TrackPopupMenu` 같은 호출이 프로시저를 다시 부르기 때문이다. 입력은 `INPUT`에 쌓고 `tick`에서 처리한다.
2. 엔진 이벤트 콜백 안에서 `Engine::snapshot`을 부르지 않는다. 자기 자신의 응답을 기다리게 된다.
3. `Store`의 잠금을 잡은 채 엔진 응답을 기다리지 않는다.
4. `sim.rs`에는 Win32나 Tauri 의존성을 넣지 않는다.

## 좌표

모두 물리 픽셀이다. 캐릭터의 `x`, `y`는 그림 왼쪽 위가 아니라 **기준점**이고, 바닥·벽·천장에 닿는 곳이다.
화면 배율 = 캐릭터 크기 × 전체 크기 × (주 모니터 DPI / 96).
