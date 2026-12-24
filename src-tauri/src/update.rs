//! 새 버전 확인과 설치. 배포 주소와 서명 공개 키는 tauri.conf.json의 plugins.updater에 있고
//! scripts/release.ps1이 채운다. 서명이 맞지 않는 파일은 플러그인이 설치하지 않는다.

use crate::engine::{Command, Engine};
use crate::error::{Error, Result};
use crate::store::Store;
use serde::Serialize;
use std::sync::Mutex;
use std::time::Duration;
use tauri::menu::{Menu, MenuItem};
use tauri::{AppHandle, Emitter, Manager, Wry};
use tauri_plugin_updater::{Update, UpdaterExt};

const FIRST_CHECK: Duration = Duration::from_secs(8);
const EVERY: Duration = Duration::from_secs(12 * 60 * 60);

#[derive(Default)]
pub struct Found(Mutex<Option<Update>>);

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Info {
    pub version: String,
    pub notes: String,
}

fn info(u: &Update) -> Info {
    Info {
        version: u.version.clone(),
        notes: u
            .body
            .clone()
            .unwrap_or_default()
            .chars()
            .take(4000)
            .collect(),
    }
}

/// 서명 공개 키를 아직 넣지 않은 빌드에서는 확인하지 않는다.
pub fn configured(app: &AppHandle) -> bool {
    let Some(u) = app.config().plugins.0.get("updater") else {
        return false;
    };
    u["pubkey"].as_str().is_some_and(|k| !k.is_empty())
        && u["endpoints"].as_array().is_some_and(|e| !e.is_empty())
}

pub fn found(app: &AppHandle) -> Option<Info> {
    let state = app.state::<Found>();
    let found = state.0.lock().unwrap_or_else(|e| e.into_inner());
    found.as_ref().map(info)
}

pub async fn check(app: &AppHandle) -> Result<Option<Info>> {
    if !configured(app) {
        return Err(Error::invalid("이 빌드는 업데이트를 지원하지 않습니다."));
    }
    let handle = app.clone();
    let updater = app
        .updater_builder()
        .timeout(Duration::from_secs(30))
        // 설치를 시작하면 앱이 바로 끝나므로 나와 있는 캐릭터를 먼저 저장한다.
        .on_before_exit(move || save_session(&handle))
        .build()
        .map_err(failed)?;
    let update = updater.check().await.map_err(failed)?;
    let result = update.as_ref().map(info);
    *app.state::<Found>()
        .0
        .lock()
        .unwrap_or_else(|e| e.into_inner()) = update;
    Ok(result)
}

fn failed(e: tauri_plugin_updater::Error) -> Error {
    eprintln!("업데이트 확인 실패: {e}");
    Error::invalid("업데이트를 확인하지 못했습니다. 잠시 뒤에 다시 시도해 주세요.")
}

pub fn save_session(app: &AppHandle) {
    if let Some(engine) = app.try_state::<Engine>() {
        if let Some(list) = engine.snapshot() {
            let _ = app.state::<Store>().save_instances(&list);
        }
        engine.send(Command::Shutdown);
    }
}

/// 내려받아 설치한다. 성공하면 앱이 끝나고 설치가 끝난 뒤 새 버전이 켜진다.
pub async fn install(app: &AppHandle) -> Result<()> {
    let update = app
        .state::<Found>()
        .0
        .lock()
        .unwrap_or_else(|e| e.into_inner())
        .clone()
        .ok_or_else(|| Error::invalid("설치할 업데이트가 없습니다."))?;
    let (mut done, mut shown) = (0u64, 0);
    let progress = |chunk: usize, total: Option<u64>| {
        done += chunk as u64;
        let percent = total.filter(|t| *t > 0).map_or(0, |t| done * 100 / t);
        if percent != shown {
            shown = percent;
            let _ = app.emit("update-progress", percent);
        }
    };
    let bytes = update.download(progress, || {}).await.map_err(|e| {
        eprintln!("업데이트 내려받기 실패: {e}");
        Error::invalid("업데이트를 내려받지 못했거나 파일이 올바르지 않습니다.")
    })?;
    update.install(bytes).map_err(|e| {
        eprintln!("업데이트 설치 실패: {e}");
        Error::invalid("업데이트를 설치하지 못했습니다.")
    })
}

/// 켜진 뒤와 12시간마다 확인한다. 관리 창이 닫혀 있어도 트레이 메뉴로 알린다.
pub fn watch(app: &AppHandle, menu: Menu<Wry>) {
    if !configured(app) {
        return;
    }
    let app = app.clone();
    std::thread::spawn(move || {
        let mut item: Option<MenuItem<Wry>> = None;
        std::thread::sleep(FIRST_CHECK);
        loop {
            let wanted = app
                .state::<Store>()
                .settings()
                .is_ok_and(|s| s.check_updates);
            if wanted {
                if let Ok(Some(new)) = tauri::async_runtime::block_on(check(&app)) {
                    let text = format!("업데이트가 있습니다 ({})", new.version);
                    if let Some(item) = &item {
                        let _ = item.set_text(&text);
                    } else if let Ok(made) =
                        MenuItem::with_id(&app, "update", &text, true, None::<&str>)
                    {
                        let _ = menu.insert(&made, 0);
                        item = Some(made);
                    }
                    if let Some(tray) = app.tray_by_id("main") {
                        let _ = tray.set_tooltip(Some(format!("PixelPot - {text}")));
                    }
                    let _ = app.emit("update-found", new);
                }
            }
            std::thread::sleep(EVERY);
        }
    });
}
