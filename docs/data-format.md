# 데이터 형식

기준은 `src-tauri/src/model.rs`다. DB, 패키지, 프런트엔드가 같은 JSON을 쓴다.

## 저장 위치

`%APPDATA%\app.pixelpot.desktop\pixelpot.db`. 환경 변수 `PIXELPOT_DATA_DIR`로 바꿀 수 있어 개발과 테스트에 쓴다.

## DB (스키마 버전은 `PRAGMA user_version`)

| 테이블 | 내용 |
|---|---|
| `characters` | 캐릭터 JSON(`data`)과 목록용 열 |
| `images` | PNG 원본. 키는 SHA-256 |
| `character_images` | 캐릭터가 쓰는 이미지. 정리할 때 참조 확인용 |
| `settings` | `app`(설정 JSON), `seeded`(마지막으로 넣은 마스코트의 버전) |
| `instances` | 바탕화면에 나와 있던 캐릭터와 위치 |

쓰이지 않는 이미지는 앱을 시작할 때만 지운다. 편집기에는 아직 저장하지 않은 이미지가 있을 수 있어서다.

### 스키마를 바꿀 때

`SCHEMA_VERSION`을 올리고 `Store::init`에 `if version < N { … }` 단계를 추가한다. 이미 배포한 단계는 고치지 않는다.
JSON 필드만 추가한다면 `#[serde(default)]`로 충분하고 스키마 버전은 그대로 둔다.

## `.pixelpot` 패키지

ZIP 파일이다.

```
manifest.json
images/<sha256>.png
```

```json
{
  "format": "pixelpot-character",
  "formatVersion": 2,
  "character": {
    "name": "푸른 나비", "scale": 2, "pixelated": true, "facing": "right",
    "behavior": { "speed": 60, "weights": { "walk": 5 } },
    "animations": [
      { "action": "idle", "looped": true,
        "frames": [{ "image": "<sha256>", "durationMs": 700, "anchorX": 16, "anchorY": 32 }] }
    ]
  }
}
```

- `action`: `idle` `walk` `run` `sit` `sleep` `climb` `ceiling` `fall` `land` `drag` `react` `shy` `laugh` `scorn` `curious` `notice`
- `shy`(부끄러워 함) `laugh`(웃음) `scorn`(한심) `curious`(궁금함) `notice`(유저를 발견)은 우클릭 메뉴에서 시키는 상호작용 동작이다. 스스로 고르지 않으며, 그림이 없으면 `react`(반응)를 대신 쓴다. 새 캐릭터를 만들 때 자동으로 만드는 동작(`makeMotions`, `lookMotions`)에도 들어간다. 이 동작이 든 패키지는 `formatVersion`이 2다.
- `transform`: 우클릭 메뉴의 "변신"으로 바뀔 캐릭터. DB에서는 상대의 id, 패키지에서는 파일 안의 순서(`character`가 0, `forms`가 1부터)다. 비어 있으면 변신하지 않는다.
- `forms`: 변신으로 이어진 다른 모습들. `character`와 합쳐 8개까지. 이전 버전은 이 필드를 무시하고 `character`만 가져온다.
- 빠진 선택 필드는 기본값으로 채운다. 가져오면 항상 새 id를 발급한다.
- `formatVersion`이 더 크면 거부한다. 이전 버전이 읽을 수 없는 변경을 할 때만 올린다.
- 제한: 이미지 2048×2048px·24MB, 이미지 합계 512MB, 프레임 1000개. ZIP을 디스크에 풀지 않는다.

## 시메지 호환

`.zip`이나 폴더에서 `shime1.png`가 있는 폴더 하나를 캐릭터 하나로 읽는다.

| 지원 | 지원하지 않음 |
|---|---|
| Shimeji-ee의 `img/<이름>/` 구조와 여러 캐릭터 | `behaviors.xml` (행동 빈도 설정으로 대신함) |
| `actions.xml` / `動作.xml`의 자세, 기준점, 시간 | 조건식, 스크립트, `Velocity` |
| XML이 없을 때 표준 번호 배치 | 소리, 창 던지기, 분신 만들기 |
| | 시메지 형식으로 내보내기 |

한 액션에 애니메이션이 여러 개면 첫 번째만 쓴다. 액션 이름 대응표는 `shimeji.rs`의 `NAMES`에 있다.
