//! PixelPot 앱 조립: 저장소, 엔진, 트레이, 관리 창.
//! 관리 창을 닫으면 WebView까지 해제하고, 캐릭터와 트레이만 남아 메모리를 아낀다.

mod ai;
mod builtin;
mod codex;
mod commands;
mod engine;
mod error;
mod keys;
mod model;
mod package;
mod shimeji;
mod store;
mod update;

use engine::{Command, Engine, Event};
use std::path::{Path, PathBuf};
use store::Store;
use tauri::menu::{Menu, MenuItem};
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
use tauri::{AppHandle, Emitter, Manager, RunEvent, WebviewUrl, WebviewWindowBuilder};

/// 자동 실행으로 켜졌을 때는 관리 창을 띄우지 않는다.
const HIDDEN_ARG: &str = "--hidden";
const DATA_DIR_VAR: &str = "PIXELPOT_DATA_DIR";

/// Windows 11의 둥근 모서리를 요청한다. 최대화하면 OS가 알아서 각지게 바꾸고, Windows 10은 무시한다.
fn round_corners(window: &tauri::WebviewWindow) {
    use windows_sys::Win32::Graphics::Dwm::*;
    let Ok(hwnd) = window.hwnd() else { return };
    let round = DWMWCP_ROUND;
    unsafe {
        DwmSetWindowAttribute(
            hwnd.0 as _,
            DWMWA_WINDOW_CORNER_PREFERENCE as u32,
            &round as *const _ as _,
            size_of_val(&round) as u32,
        )
    };
}

fn open_manager(app: &AppHandle) {
    // 창 생성은 이벤트 루프가 필요하므로 호출한 콜백 안에서 기다리지 않는다.
    let app = app.clone();
    std::thread::spawn(move || {
        if let Some(w) = app.get_webview_window("main") {
            let _ = w.unminimize();
            let _ = w.show();
            let _ = w.set_focus();
            return;
        }
        let built = WebviewWindowBuilder::new(&app, "main", WebviewUrl::default())
            .title("PixelPot")
            .inner_size(1180.0, 780.0)
            .min_inner_size(900.0, 600.0)
            // 상단 바는 src/components/TitleBar.tsx가 그린다. 그림자가 있어야 가장자리로 크기를 바꿀 수 있다.
            .decorations(false)
            .shadow(true)
            .theme(Some(tauri::Theme::Dark))
            .background_color(tauri::window::Color(20, 19, 24, 255))
            .center()
            .build();
        match built {
            Ok(w) => round_corners(&w),
            Err(e) => eprintln!("관리 창을 열지 못했습니다: {e}"),
        }
    });
}

fn data_dir(app: &AppHandle) -> tauri::Result<PathBuf> {
    match std::env::var_os(DATA_DIR_VAR) {
        Some(dir) => Ok(dir.into()),
        None => app.path().app_data_dir(),
    }
}

/// 탐색기에서 더블클릭한 패키지를 가져온다.
fn import_args(app: &AppHandle, args: &[String]) {
    let store = app.state::<Store>();
    for path in args.iter().skip(1).map(Path::new) {
        if path
            .extension()
            .is_some_and(|e| e.eq_ignore_ascii_case("pixelpot"))
        {
            match package::import_path(&store, path) {
                Ok(_) => drop(app.emit("library-changed", ())),
                Err(e) => eprintln!("{}: {e}", path.display()),
            }
        }
    }
}

fn setup(app: &AppHandle) -> Result<(), Box<dyn std::error::Error>> {
    let store = Store::open(&data_dir(app)?.join("pixelpot.db"))?;
    builtin::seed(&store)?;
    store.collect_garbage()?;
    let settings = store.settings()?;
    let session = store.instances()?;
    let restore = settings.restore_session;
    app.manage(store);

    let handle = app.clone();
    let engine = Engine::start(
        settings,
        Box::new(move |event| match event {
            Event::Changed(list) => {
                if let Err(e) = handle.state::<Store>().save_instances(&list) {
                    eprintln!("실행 목록 저장 실패: {e}");
                }
                let _ = handle.emit("instances-changed", list);
            }
            Event::Transform {
                instance_id,
                character_id,
            } => match commands::asset(&handle.state::<Store>(), &character_id) {
                // 그림이 없는 캐릭터로 바꾸면 화면에서 사라져 버린다.
                Ok(asset) if !asset.images.is_empty() => handle
                    .state::<Engine>()
                    .send(Command::Transform { instance_id, asset }),
                Ok(_) => {}
                Err(e) => eprintln!("변신하지 못했습니다: {e}"),
            },
            Event::OpenManager => open_manager(&handle),
        }),
    )?;
    if restore {
        let store = app.state::<Store>();
        for i in session {
            if let Ok(asset) = commands::asset(&store, &i.character_id) {
                engine.send(Command::Spawn {
                    instance_id: i.id,
                    asset,
                    position: Some((i.x, i.y)),
                });
            }
        }
    }
    app.manage(engine);

    let open = MenuItem::with_id(app, "open", "PixelPot 열기", true, None::<&str>)?;
    let clear = MenuItem::with_id(app, "clear", "캐릭터 모두 보내기", true, None::<&str>)?;
    let quit = MenuItem::with_id(app, "quit", "종료", true, None::<&str>)?;
    let menu = Menu::with_items(app, &[&open, &clear, &quit])?;
    let mut tray = TrayIconBuilder::with_id("main")
        .tooltip("PixelPot")
        .menu(&menu)
        .show_menu_on_left_click(false)
        .on_menu_event(|app, e| match e.id().as_ref() {
            "open" | "update" => open_manager(app),
            "clear" => app.state::<Engine>().send(Command::DismissAll),
            "quit" => app.exit(0),
            _ => {}
        })
        .on_tray_icon_event(|tray, e| {
            if let TrayIconEvent::Click {
                button: MouseButton::Left,
                button_state: MouseButtonState::Up,
                ..
            } = e
            {
                open_manager(tray.app_handle());
            }
        });
    if let Some(icon) = app.default_window_icon() {
        tray = tray.icon(icon.clone());
    }
    tray.build(app)?;
    app.manage(update::Found::default());
    update::watch(app, menu);

    let args: Vec<String> = std::env::args().collect();
    import_args(app, &args);
    if !args.iter().any(|a| a == HIDDEN_ARG) {
        open_manager(app);
    }
    Ok(())
}

pub fn run() {
    let mut builder = tauri::Builder::default();
    // 데이터 폴더를 따로 지정하면 설치된 앱과 나란히 실행할 수 있다.
    // 같은 폴더를 두 앱이 함께 쓰는 것은 지원하지 않는다.
    if std::env::var_os(DATA_DIR_VAR).is_none() {
        // 다른 플러그인보다 먼저 등록해야 한다.
        builder = builder.plugin(tauri_plugin_single_instance::init(|app, args, _| {
            import_args(app, &args);
            open_manager(app);
        }));
    }
    builder
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_updater::Builder::new().build())
        .plugin(
            tauri_plugin_autostart::Builder::new()
                .arg(HIDDEN_ARG)
                .build(),
        )
        .setup(|app| setup(app.handle()))
        .invoke_handler(tauri::generate_handler![
            commands::list_characters,
            commands::save_character,
            commands::duplicate_character,
            commands::delete_character,
            commands::put_image,
            commands::get_image,
            commands::read_image_file,
            commands::import_path,
            commands::export_character,
            commands::spawn,
            commands::dismiss,
            commands::dismiss_all,
            commands::list_instances,
            commands::get_settings,
            commands::save_settings,
            commands::ai_services,
            commands::set_ai_key,
            commands::generate_image,
            commands::codex_state,
            commands::set_codex,
            commands::codex_login,
            commands::update_state,
            commands::check_update,
            commands::install_update,
        ])
        .build(tauri::generate_context!())
        .expect("PixelPot을 시작하지 못했습니다")
        .run(|app, event| match event {
            // 관리 창을 닫아도 캐릭터는 남는다. 트레이의 종료(code = Some)만 앱을 끝낸다.
            RunEvent::ExitRequested {
                code: None, api, ..
            } => api.prevent_exit(),
            RunEvent::Exit => update::save_session(app),
            _ => {}
        });
}
