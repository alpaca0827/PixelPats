---
name: verify-pixelpot
description: PixelPot을 빌드하고 실제로 실행해 변경이 동작하는지 확인할 때 사용한다. 테스트, 자동 점검, 관리 창 조사와 화면 캡처 방법.
---

# PixelPot 확인하기

프로젝트 루트에서 PowerShell로 실행한다. `node`나 `cargo`를 찾지 못하면 PATH에 `C:\Program Files\nodejs`와 `%USERPROFILE%\.cargo\bin`을 더한다.

## 1. 테스트

서로 독립적이므로 동시에 돌려도 된다.

```powershell
npm run build
npm test
cargo test --manifest-path src-tauri/Cargo.toml --lib
```

## 2. 자동 점검

```powershell
npx tauri build --no-bundle
powershell -ExecutionPolicy Bypass -File scripts\smoke.ps1
```

임시 데이터로 앱을 따로 띄워 캐릭터 부르기, 클릭 반응, 관리 창 닫기, 복원, 우클릭 메뉴를 확인하고 정리한다. 화면에 캐릭터와 메뉴가 잠깐 나타난다. 끝에 나오는 폴더의 `manager.png`와 `clicked.png`를 눈으로도 확인한다.

처음 하는 릴리스 빌드는 3분쯤 걸린다. 개발 중에는 `npx tauri build --debug --no-bundle`로 빌드하고 `-Exe src-tauri\target\debug\pixelpot.exe`를 넘기면 빠르다.

마스코트 그림을 고칠 때는 `$env:PIXELPOT_SHEET`에 저장할 경로를 주고 `cargo test --manifest-path src-tauri/Cargo.toml --lib export_sheet -- --ignored`를 실행하면 모든 프레임이 한 장으로 나온다. 앱 아이콘은 `npm run icon`으로 다시 만든다.

AI로 그리기는 `node scripts/mock-ai.mjs`를 켜고 `PIXELPOT_DATA_DIR`과 `PIXELPOT_AI_BASE=http://127.0.0.1:8799`로 앱을 실행하면 실제 API 키 없이 확인할 수 있다. 개발용 키는 `PixelPot-dev/` 이름으로 따로 저장되니 끝나면 설정에서 지운다.

## 3. 관리 창 직접 조사

```powershell
$env:PIXELPOT_DATA_DIR = "$PWD\.dev-data"
$env:WEBVIEW2_USER_DATA_FOLDER = "$PWD\.dev-data\webview"
$env:WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS = "--remote-debugging-port=9223"
Start-Process src-tauri\target\debug\pixelpot.exe
node scripts/inspect.mjs shot 화면.png
node scripts/inspect.mjs eval "await window.__TAURI_INTERNALS__.invoke('list_characters')"
```

## 주의

- **사용자가 앱을 쓰고 있을 수 있다.** 이미 떠 있는 `pixelpot.exe`는 끄거나 조작하지 말고, 데이터 폴더, WebView 폴더, 디버그 포트를 모두 다르게 해서 따로 띄운다.
- 실행 중인 exe는 덮어쓸 수 없어 빌드가 실패한다. 다른 프로필(debug/release)로 빌드한다.
- 엔진은 끌기를 실제 마우스 커서 위치로 판단한다. 창 메시지로 끌기를 흉내 내면 사용자의 마우스 움직임이 섞인다. 끌기와 던지기는 사람이 확인한다.
- 캐릭터 창은 `PixelPotPet` 클래스의 레이어드 창이다. `PrintWindow`에 플래그 2를 주면 그 창만 캡처된다.

## Codex 등록 확인

`node scripts/mock-ai.mjs`를 켜고 `PIXELPOT_DATA_DIR`, `CODEX_HOME`(빈 폴더), `PIXELPOT_CODEX`(`scripts\mock-codex.cmd`의 절대 경로)를 정해 앱을 켠다. `CODEX_HOME`에 `mock-limit` 파일을 만들면 한도 초과를 흉내 낸다. 사용자의 실제 Codex 계정으로 시험하지 않는다.
