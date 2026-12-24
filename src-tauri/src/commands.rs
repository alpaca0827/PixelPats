//! 프런트엔드에서 부르는 명령. 메인 스레드를 막지 않도록 모두 async로 실행한다.
//! 짝이 되는 TypeScript 래퍼는 `src/lib/api.ts`에 있다.

use crate::ai;
use crate::codex;
use crate::engine::{Asset, Command, Engine};
use crate::error::{Error, Result};
use crate::model::{Character, Instance, Settings};
use crate::package;
use crate::store::{ImageInfo, Store};
use crate::update;
use std::path::PathBuf;
use tauri::{AppHandle, Manager, State};
use tauri_plugin_autostart::ManagerExt;

pub fn asset(store: &Store, id: &str) -> Result<Asset> {
    let character = store.get(id)?;
    let images = store.images_of(&character)?;
    Ok(Asset { character, images })
}

#[tauri::command(async)]
pub fn list_characters(store: State<Store>) -> Result<Vec<Character>> {
    store.list()
}

#[tauri::command(async)]
pub fn save_character(
    store: State<Store>,
    engine: State<Engine>,
    character: Character,
) -> Result<Character> {
    let saved = store.save(character)?;
    engine.send(Command::Reload(asset(&store, &saved.id)?));
    Ok(saved)
}

#[tauri::command(async)]
pub fn duplicate_character(store: State<Store>, id: String) -> Result<Character> {
    store.duplicate(&id)
}

#[tauri::command(async)]
pub fn delete_character(store: State<Store>, engine: State<Engine>, id: String) -> Result<()> {
    store.delete(&id)?;
    for other in store.unlink(&id)? {
        engine.send(Command::Reload(asset(&store, &other)?));
    }
    engine.send(Command::DismissCharacter(id));
    Ok(())
}

/// 본문으로 이미지 바이트를 그대로 받는다.
#[tauri::command(async)]
pub fn put_image(store: State<Store>, request: tauri::ipc::Request) -> Result<ImageInfo> {
    match request.body() {
        tauri::ipc::InvokeBody::Raw(bytes) => store.put_image(bytes),
        _ => Err(Error::invalid("이미지 데이터가 필요합니다.")),
    }
}

#[tauri::command(async)]
pub fn get_image(store: State<Store>, hash: String) -> Result<tauri::ipc::Response> {
    Ok(tauri::ipc::Response::new(store.image(&hash)?))
}

/// 관리 창에 끌어다 놓은 이미지 파일을 읽는다. 이미지가 아닌 파일의 내용은 돌려주지 않는다.
#[tauri::command(async)]
pub fn read_image_file(path: PathBuf) -> Result<tauri::ipc::Response> {
    Ok(tauri::ipc::Response::new(package::read_image_file(&path)?))
}

#[tauri::command(async)]
pub fn import_path(store: State<Store>, path: PathBuf) -> Result<Vec<Character>> {
    package::import_path(&store, &path)
}

#[tauri::command(async)]
pub fn export_character(store: State<Store>, id: String, path: PathBuf) -> Result<()> {
    package::export(&store, &id, &path)
}

#[tauri::command(async)]
pub fn spawn(store: State<Store>, engine: State<Engine>, id: String) -> Result<()> {
    let asset = asset(&store, &id)?;
    if asset
        .character
        .animations
        .iter()
        .all(|a| a.frames.is_empty())
    {
        return Err(Error::invalid(
            "프레임이 없는 캐릭터입니다. 편집기에서 프레임을 먼저 추가해 주세요.",
        ));
    }
    let max = store.settings()?.max_pets as usize;
    if engine.snapshot().unwrap_or_default().len() >= max {
        return Err(Error::invalid(format!(
            "한 번에 {max}개까지 부를 수 있습니다. 설정에서 늘릴 수 있습니다."
        )));
    }
    engine.send(Command::Spawn {
        instance_id: uuid::Uuid::new_v4().to_string(),
        asset,
        position: None,
    });
    Ok(())
}

#[tauri::command(async)]
pub fn dismiss(engine: State<Engine>, instance_id: String) {
    engine.send(Command::Dismiss(instance_id));
}

#[tauri::command(async)]
pub fn dismiss_all(engine: State<Engine>) {
    engine.send(Command::DismissAll);
}

#[tauri::command(async)]
pub fn list_instances(engine: State<Engine>) -> Vec<Instance> {
    engine.snapshot().unwrap_or_default()
}

#[tauri::command(async)]
pub fn get_settings(store: State<Store>) -> Result<Settings> {
    store.settings()
}

#[tauri::command(async)]
pub fn save_settings(
    app: AppHandle,
    store: State<Store>,
    engine: State<Engine>,
    mut settings: Settings,
) -> Result<Settings> {
    settings.normalize();
    if settings.launch_at_startup != store.settings()?.launch_at_startup {
        let auto = app.autolaunch();
        let result = if settings.launch_at_startup {
            auto.enable()
        } else {
            auto.disable()
        };
        result.map_err(|e| Error::invalid(format!("자동 실행 설정을 바꾸지 못했습니다: {e}")))?;
    }
    store.save_settings(&settings)?;
    engine.send(Command::Settings(settings.clone()));
    Ok(settings)
}

/// 키가 등록된 AI 서비스. 키 자체는 돌려주지 않는다.
#[tauri::command(async)]
pub fn ai_services(store: State<Store>) -> Result<Vec<ai::Provider>> {
    Ok(ai::configured(store.codex()?))
}

/// `secret`이 비어 있으면 등록된 키를 지운다.
#[tauri::command(async)]
pub fn set_ai_key(provider: ai::Provider, account: String, secret: String) -> Result<()> {
    ai::set_key(provider, &account, &secret)
}

/// 오래 걸리므로 다른 명령이 쓰는 스레드를 막지 않게 따로 실행한다.
#[tauri::command]
pub async fn generate_image(app: AppHandle, request: ai::Request) -> Result<ai::Generated> {
    let codex = app.state::<Store>().codex()?;
    tauri::async_runtime::spawn_blocking(move || ai::generate(request, codex))
        .await
        .map_err(|_| Error::invalid("그림을 만들다가 문제가 생겼습니다."))?
}

#[tauri::command(async)]
pub fn codex_state() -> codex::State {
    codex::state()
}

/// 이 앱에서 Codex를 쓸지 정한다. Codex의 로그인은 바꾸지 않는다.
#[tauri::command(async)]
pub fn set_codex(store: State<Store>, on: bool) -> Result<()> {
    store.set_codex(on)
}

#[tauri::command]
pub async fn codex_login() -> Result<()> {
    tauri::async_runtime::spawn_blocking(codex::login)
        .await
        .map_err(|_| Error::invalid("로그인하지 못했습니다."))?
}

#[derive(serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct UpdateState {
    version: String,
    configured: bool,
    found: Option<update::Info>,
}

#[tauri::command(async)]
pub fn update_state(app: AppHandle) -> UpdateState {
    UpdateState {
        version: app.package_info().version.to_string(),
        configured: update::configured(&app),
        found: update::found(&app),
    }
}

#[tauri::command]
pub async fn check_update(app: AppHandle) -> Result<Option<update::Info>> {
    update::check(&app).await
}

#[tauri::command]
pub async fn install_update(app: AppHandle) -> Result<()> {
    update::install(&app).await
}
