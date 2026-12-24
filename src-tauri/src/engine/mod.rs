//! 바탕화면 캐릭터 엔진. 전용 스레드 하나가 모든 캐릭터 창을 소유한다.
//! 다른 스레드는 `Engine`으로 명령만 보낸다.

pub mod sim;
mod sprite;
mod window;

use crate::error::{Error, Result};
use crate::model::{Character, Instance, Settings};
use crate::store::Images;
use std::sync::mpsc::{channel, Receiver, Sender};
use std::sync::Mutex;
use std::time::Duration;

pub struct Asset {
    pub character: Character,
    pub images: Images,
}

pub enum Command {
    Spawn {
        instance_id: String,
        asset: Asset,
        position: Option<(f64, f64)>,
    },
    /// 실행 중인 캐릭터의 데이터를 새로 저장한 내용으로 바꾼다.
    Reload(Asset),
    /// 자리와 방향을 그대로 두고 다른 캐릭터로 바꾼다.
    Transform {
        instance_id: String,
        asset: Asset,
    },
    Dismiss(String),
    DismissCharacter(String),
    DismissAll,
    Settings(Settings),
    Snapshot(Sender<Vec<Instance>>),
    Shutdown,
}

pub enum Event {
    /// 실행 중인 캐릭터 목록이 바뀌었다.
    Changed(Vec<Instance>),
    /// 메뉴에서 변신을 골랐다. 받는 쪽이 `Command::Transform`으로 데이터를 보내 준다.
    Transform {
        instance_id: String,
        character_id: String,
    },
    OpenManager,
}

pub type EventHandler = Box<dyn Fn(Event) + Send>;

pub struct Engine {
    tx: Mutex<Sender<Command>>,
    hwnd: isize,
}

impl Engine {
    pub fn start(settings: Settings, on_event: EventHandler) -> Result<Self> {
        let (tx, rx): (_, Receiver<Command>) = channel();
        let (ready_tx, ready_rx) = channel();
        std::thread::Builder::new()
            .name("pixelpot-engine".into())
            .spawn(move || window::run(rx, settings, on_event, ready_tx))?;
        let hwnd = ready_rx
            .recv()
            .map_err(|_| Error::invalid("캐릭터 엔진을 시작하지 못했습니다."))??;
        Ok(Self {
            tx: Mutex::new(tx),
            hwnd,
        })
    }

    pub fn send(&self, command: Command) {
        let tx = self.tx.lock().unwrap_or_else(|e| e.into_inner());
        if tx.send(command).is_ok() {
            window::wake(self.hwnd);
        }
    }

    /// 엔진이 응답하지 않으면 None. 빈 목록과 구분해야 저장된 세션을 지우지 않는다.
    pub fn snapshot(&self) -> Option<Vec<Instance>> {
        let (tx, rx) = channel();
        self.send(Command::Snapshot(tx));
        rx.recv_timeout(Duration::from_secs(2)).ok()
    }
}
