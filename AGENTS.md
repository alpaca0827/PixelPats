# PixelPot

Windows용 데스크톱 캐릭터(시메지) 프로그램. Rust, Tauri 2, React, TypeScript, SQLite.

## 먼저 읽을 것

- [docs/status.md](docs/status.md): 된 것, 검증한 것, 남은 것. **작업을 시작할 때 읽고 끝낼 때 고친다.**
- [docs/architecture.md](docs/architecture.md): 모듈 구성과 반드시 지킬 규칙. 엔진을 고치기 전에 읽는다.
- [docs/data-format.md](docs/data-format.md): DB, `.pixelpot` 패키지, 시메지 호환 범위.

## 명령

```powershell
npm install
npm run tauri dev                                   # 개발 실행
npm run build; npm test                             # 프런트엔드 타입 검사, 빌드, 테스트
cargo test --manifest-path src-tauri/Cargo.toml     # Rust 테스트
npm run tauri build                                 # 설치 파일
powershell -ExecutionPolicy Bypass -File scripts\smoke.ps1   # 빌드한 앱 자동 점검
scripts\release.ps1 -Version 0.2.0 -Notes "바뀐 점"         # 서명한 릴리즈 파일 만들기
```

필요한 도구: Node.js LTS, Rust stable(MSVC), Visual Studio C++ 빌드 도구와 Windows SDK, WebView2.

개발할 때는 `$env:PIXELPOT_DATA_DIR = "$PWD\.dev-data"`로 실제 사용자 데이터와 분리한다.
이때는 단일 실행 제한이 풀려 설치된 앱과 함께 켤 수 있다.

## 스킬

본문은 `.agents/skills/`에 있고, `.claude/skills/`는 그 파일을 가리킨다.

- `verify-pixelpot`: 빌드한 앱을 실제로 실행해 확인하기
- `extend-character-model`: 동작, 행동 설정, 데이터 필드 추가

## 규칙

- UI 문구와 주석은 한국어로 쓴다. 주석은 코드만으로 알 수 없는 이유를 적는다.
- `model.rs`의 필드를 바꾸면 `src/lib/types.ts`도 함께 바꾸고, 새 필드에는 `#[serde(default)]`를 붙인다.
- 명령을 추가하면 `commands.rs`, `lib.rs`의 `generate_handler!`, `src/lib/api.ts` 세 곳을 고친다.
- 이동과 행동 규칙은 `engine/sim.rs`에 두고 단위 테스트를 붙인다.
- 가져오는 파일은 신뢰하지 않는다. 크기 제한과 검증을 거치고, 경로를 그대로 쓰지 않는다.
- Tauri는 2.x를 쓴다. 3.x는 알파다.
