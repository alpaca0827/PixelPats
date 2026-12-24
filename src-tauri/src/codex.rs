//! 사용자가 설치한 OpenAI Codex CLI로 그림을 만든다.
//! 로그인은 Codex가 직접 처리하고, 이 앱은 계정 정보를 읽거나 저장하지 않는다.

use crate::error::{Error, Result};
use serde::Serialize;
use serde_json::Value;
use std::io::{BufRead, BufReader, Write};
use std::os::windows::process::CommandExt;
use std::path::{Path, PathBuf};
use std::process::{Child, Command, Stdio};
use std::time::{Duration, Instant, SystemTime};
use windows_sys::Win32::System::Threading::CREATE_NO_WINDOW;

const DRAW_TIMEOUT: Duration = Duration::from_secs(300);
const LOGIN_TIMEOUT: Duration = Duration::from_secs(300);
const STATUS_TIMEOUT: Duration = Duration::from_secs(20);
const MAX_IMAGE_BYTES: u64 = 40 * 1024 * 1024;
/// 시험용 가짜 CLI. 개발용 데이터 폴더를 쓸 때만 읽는다.
const TEST_EXE_VAR: &str = "PIXELPOT_CODEX";

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub enum State {
    Missing,
    SignedOut,
    SignedIn,
    /// 구독이 아니라 API 키로 로그인해 쓴 만큼 요금이 붙는다.
    ApiKey,
}

fn find() -> Option<PathBuf> {
    if std::env::var_os(crate::DATA_DIR_VAR).is_some() {
        if let Some(exe) = std::env::var_os(TEST_EXE_VAR) {
            return Some(exe.into()).filter(|p: &PathBuf| p.is_file());
        }
    }
    let mut dirs = Vec::new();
    // 앱을 켠 뒤에 설치하면 PATH에 아직 없으므로 알려진 설치 위치를 먼저 본다.
    if let Some(local) = std::env::var_os("LOCALAPPDATA") {
        dirs.push(PathBuf::from(local).join(r"Programs\OpenAI\Codex\bin"));
    }
    if let Some(roaming) = std::env::var_os("APPDATA") {
        dirs.push(PathBuf::from(roaming).join("npm"));
    }
    if let Some(path) = std::env::var_os("PATH") {
        dirs.extend(std::env::split_paths(&path).filter(|p| p.is_absolute()));
    }
    dirs.iter()
        .flat_map(|d| ["codex.exe", "codex.cmd"].map(|name| d.join(name)))
        .find(|p| p.is_file())
}

fn command(exe: &Path) -> Command {
    let mut c = Command::new(exe);
    c.creation_flags(CREATE_NO_WINDOW)
        // 구독 로그인 대신 유료 API 키가 쓰이는 일을 막는다.
        .env_remove("OPENAI_API_KEY")
        .env_remove("CODEX_API_KEY")
        .stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(Stdio::null());
    c
}

/// 시간 안에 끝나면 성공 여부를, 아니면 자식까지 모두 끝내고 None을 돌려준다.
fn wait(child: &mut Child, limit: Duration) -> Option<bool> {
    let start = Instant::now();
    loop {
        match child.try_wait() {
            Ok(Some(status)) => return Some(status.success()),
            Ok(None) if start.elapsed() < limit => std::thread::sleep(Duration::from_millis(100)),
            _ => break,
        }
    }
    // npm으로 설치한 codex.cmd는 실제 프로그램을 자식으로 띄운다.
    let _ = Command::new("taskkill")
        .args(["/T", "/F", "/PID", &child.id().to_string()])
        .creation_flags(CREATE_NO_WINDOW)
        .stdout(Stdio::null())
        .stderr(Stdio::null())
        .status();
    let _ = child.kill();
    let _ = child.wait();
    None
}

pub fn state() -> State {
    let Some(exe) = find() else {
        return State::Missing;
    };
    let Ok(mut child) = command(&exe)
        .args(["login", "status"])
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .spawn()
    else {
        return State::Missing;
    };
    // 출력이 짧아 파이프가 막히지 않는다.
    if wait(&mut child, STATUS_TIMEOUT) != Some(true) {
        return State::SignedOut;
    }
    let text = child
        .wait_with_output()
        .map(|o| [o.stdout, o.stderr].concat())
        .unwrap_or_default();
    if String::from_utf8_lossy(&text).contains("API key") {
        State::ApiKey
    } else {
        State::SignedIn
    }
}

/// Codex가 기본 브라우저에서 ChatGPT 로그인 화면을 연다. 끝날 때까지 기다린다.
pub fn login() -> Result<()> {
    let exe = find().ok_or_else(missing)?;
    let mut child = command(&exe).arg("login").spawn()?;
    match wait(&mut child, LOGIN_TIMEOUT) {
        Some(true) => Ok(()),
        Some(false) => Err(Error::invalid("로그인하지 못했습니다. 다시 시도해 주세요.")),
        None => Err(Error::invalid(
            "로그인을 기다리다 시간이 지났습니다. 다시 시도해 주세요.",
        )),
    }
}

fn missing() -> Error {
    Error::invalid("Codex CLI를 찾지 못했습니다. 설치한 뒤 다시 시도해 주세요.")
}

/// 사진이 남지 않도록 끝나면 지우는 작업 폴더
struct WorkDir(PathBuf);
impl Drop for WorkDir {
    fn drop(&mut self) {
        let _ = std::fs::remove_dir_all(&self.0);
    }
}

pub fn draw(prompt: &str, images: &[Vec<u8>]) -> std::result::Result<Vec<u8>, String> {
    let exe = find().ok_or("Codex CLI를 찾지 못했습니다.")?;
    let home = std::env::var_os("CODEX_HOME")
        .map(PathBuf::from)
        .or_else(|| std::env::var_os("USERPROFILE").map(|h| PathBuf::from(h).join(".codex")))
        .ok_or("Codex 폴더를 찾지 못했습니다.")?;
    let work = WorkDir(std::env::temp_dir().join(format!("pixelpot-{}", uuid::Uuid::new_v4())));
    let io = |_| "사진을 Codex에 넘기지 못했습니다.".to_string();
    std::fs::create_dir(&work.0).map_err(io)?;

    let mut c = command(&exe);
    c.args([
        "exec",
        "--json",
        "--ephemeral",
        "--ignore-user-config",
        "--skip-git-repo-check",
        "--sandbox",
        "read-only",
        "-C",
    ]);
    c.arg(&work.0);
    for (i, bytes) in images.iter().enumerate() {
        let path = work.0.join(format!("{i}.png"));
        std::fs::write(&path, bytes).map_err(io)?;
        let mut arg = std::ffi::OsString::from("--image=");
        arg.push(path);
        c.arg(arg);
    }
    let started = SystemTime::now();
    let mut child = c
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .spawn()
        .map_err(|_| "Codex CLI를 실행하지 못했습니다.".to_string())?;
    if let Some(mut stdin) = child.stdin.take() {
        let _ = write!(
            stdin,
            "$imagegen Use the built-in image_gen tool exactly once, with the attached images as references. \
             Do not run commands or edit files.\n\n{prompt}"
        );
    }
    let stdout = child.stdout.take();
    let reader = std::thread::spawn(move || stdout.map(read_events).unwrap_or_default());
    let done = wait(&mut child, DRAW_TIMEOUT);
    let events = reader.join().unwrap_or_default();
    if done.is_none() {
        return Err("응답이 너무 늦습니다.".into());
    }
    let folder = home.join("generated_images");
    let Some(path) = newest(&folder, &events.thread, started) else {
        return Err(explain(&events.error));
    };
    let size = std::fs::metadata(&path).map(|m| m.len()).unwrap_or(0);
    if size == 0 || size > MAX_IMAGE_BYTES {
        return Err("그림을 읽지 못했습니다.".into());
    }
    let bytes = std::fs::read(&path).map_err(|_| "그림을 읽지 못했습니다.".to_string())?;
    // 앱이 만들게 한 파일이므로 Codex 폴더에 쌓이지 않게 치운다.
    let _ = std::fs::remove_file(&path);
    if let Some(parent) = path.parent().filter(|p| *p != folder) {
        let _ = std::fs::remove_dir(parent);
    }
    Ok(bytes)
}

#[derive(Default)]
struct Events {
    thread: String,
    error: String,
}

fn read_events(out: impl std::io::Read) -> Events {
    let mut events = Events::default();
    for line in BufReader::new(out).lines().map_while(|l| l.ok()) {
        let Ok(v) = serde_json::from_str::<Value>(&line) else {
            continue;
        };
        let message = match v["type"].as_str() {
            Some("thread.started") => {
                events.thread = v["thread_id"].as_str().unwrap_or("").into();
                None
            }
            Some("error") => v["message"].as_str(),
            Some("turn.failed") => v["error"]["message"].as_str(),
            // 그림을 거절하면 이유를 말로 답한다.
            Some("item.completed") if v["item"]["type"] == "agent_message" => {
                v["item"]["text"].as_str()
            }
            _ => None,
        };
        if let Some(m) = message {
            events.error = m.into();
        }
    }
    events
}

/// 이번 작업이 만든 그림. 작업 번호가 붙은 폴더를 먼저 찾고, 없으면 새 그림이 하나뿐일 때만 쓴다.
/// 사용자가 동시에 Codex로 만든 다른 그림을 가져오지 않기 위해서다.
fn newest(folder: &Path, thread: &str, since: SystemTime) -> Option<PathBuf> {
    let mut found = Vec::new();
    let mut folders = vec![(folder.to_path_buf(), 0)];
    while let Some((dir, depth)) = folders.pop() {
        for entry in std::fs::read_dir(dir).into_iter().flatten().flatten() {
            let (path, Ok(meta)) = (entry.path(), entry.metadata()) else {
                continue;
            };
            let image = path
                .extension()
                .is_some_and(|e| ["png", "webp", "jpg", "jpeg"].iter().any(|x| e == *x));
            if meta.is_dir() && depth < 3 {
                folders.push((path, depth + 1));
            } else if let (true, Ok(time)) = (image, meta.modified()) {
                if time >= since {
                    found.push((time, path));
                }
            }
        }
    }
    found.sort();
    let ours = |p: &PathBuf| !thread.is_empty() && p.to_string_lossy().contains(thread);
    if let Some(i) = found.iter().rposition(|(_, p)| ours(p)) {
        return Some(found.swap_remove(i).1);
    }
    (found.len() == 1).then(|| found.remove(0).1)
}

fn explain(message: &str) -> String {
    let lower = message.to_lowercase();
    if lower.contains("usage limit") || lower.contains("rate limit") {
        "Codex 사용 한도를 다 썼습니다.".into()
    } else if lower.contains("401") || lower.contains("log in") || lower.contains("sign in") {
        "Codex에 다시 로그인해 주세요.".into()
    } else if message.is_empty() {
        "그림을 받지 못했습니다. Codex CLI를 최신 버전으로 업데이트해 보세요.".into()
    } else {
        format!(
            "그림을 받지 못했습니다. {}",
            message.chars().take(160).collect::<String>()
        )
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn reads_events_and_explains() {
        let out = "잡음\n{\"type\":\"thread.started\",\"thread_id\":\"t1\"}\n\
            {\"type\":\"turn.failed\",\"error\":{\"message\":\"You've hit your usage limit.\"}}\n";
        let e = read_events(out.as_bytes());
        assert_eq!(e.thread, "t1");
        assert!(explain(&e.error).contains("한도"));
        assert!(explain("").contains("업데이트"));
    }

    #[test]
    fn picks_only_our_image() {
        let dir = tempfile::tempdir().unwrap();
        let since = SystemTime::now() - Duration::from_secs(5);
        let put = |name: &str| {
            let p = dir.path().join(name);
            std::fs::create_dir_all(p.parent().unwrap()).unwrap();
            std::fs::write(&p, b"x").unwrap();
            p
        };
        assert_eq!(newest(dir.path(), "t1", since), None);
        let other = put("t0/a.png");
        assert_eq!(newest(dir.path(), "t1", since), Some(other));
        put("t2/b.png");
        assert_eq!(newest(dir.path(), "t1", since), None);
        let ours = put("t1/c.png");
        assert_eq!(newest(dir.path(), "t1", since), Some(ours));
        let later = SystemTime::now() + Duration::from_secs(60);
        assert_eq!(newest(dir.path(), "t1", later), None);
    }
}
