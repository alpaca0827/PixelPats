//! 캐릭터 데이터 모델. DB, 패키지, 프런트엔드(`src/lib/types.ts`)가 같은 JSON 형태를 쓴다.
//! 필드를 추가할 때는 `#[serde(default)]`로 이전 데이터를 계속 읽을 수 있게 한다.

use crate::error::{Error, Result};
use serde::de::{self, Deserializer};
use serde::ser::Serializer;
use serde::{Deserialize, Serialize};
use std::borrow::Borrow;

pub const MAX_FRAMES: usize = 1000;
pub const MAX_IMAGE_SIDE: u32 = 2048;
/// 사용자가 붙이는 동작 이름의 최대 글자 수. `src/lib/types.ts`의 MAX_CUSTOM_ACTION과 같다.
pub const MAX_ACTION_CHARS: usize = 24;
/// 한 캐릭터가 가질 수 있는 동작의 최대 개수. 우클릭 메뉴 항목 번호가 겹치지 않게 여유를 둔다.
pub const MAX_ACTIONS: usize = 64;

/// 기본 동작 이름. 사용자 동작은 이 이름과 겹칠 수 없다.
pub const BUILTIN_ACTION_NAMES: [&str; 16] = [
    "idle", "walk", "run", "sit", "sleep", "climb", "ceiling", "fall", "land", "drag", "react",
    "shy", "laugh", "scorn", "curious", "notice",
];

#[derive(Debug, Clone, PartialEq, Eq, Hash)]
pub enum Action {
    Idle,
    Walk,
    Run,
    Sit,
    Sleep,
    Climb,
    Ceiling,
    Fall,
    Land,
    Drag,
    React,
    /// 우클릭 메뉴에서 시키는 상호작용 동작. 스스로 고르지는 않는다.
    Shy,
    Laugh,
    Scorn,
    Curious,
    Notice,
    /// 사용자가 이름을 붙여 만든 동작. 우클릭 메뉴에서 시키면 한 번 재생한다.
    Custom(String),
}

fn valid_custom_name(name: &str) -> bool {
    !name.is_empty()
        && name.chars().count() <= MAX_ACTION_CHARS
        && !name.chars().any(|c| c.is_control())
}

impl Action {
    pub fn parse(text: &str) -> Option<Action> {
        match text {
            "idle" => Some(Action::Idle),
            "walk" => Some(Action::Walk),
            "run" => Some(Action::Run),
            "sit" => Some(Action::Sit),
            "sleep" => Some(Action::Sleep),
            "climb" => Some(Action::Climb),
            "ceiling" => Some(Action::Ceiling),
            "fall" => Some(Action::Fall),
            "land" => Some(Action::Land),
            "drag" => Some(Action::Drag),
            "react" => Some(Action::React),
            "shy" => Some(Action::Shy),
            "laugh" => Some(Action::Laugh),
            "scorn" => Some(Action::Scorn),
            "curious" => Some(Action::Curious),
            "notice" => Some(Action::Notice),
            other => {
                let name = other.trim();
                let lower = name.to_ascii_lowercase();
                if BUILTIN_ACTION_NAMES.contains(&lower.as_str()) {
                    // 대소문자만 다른 기본 동작 이름도 사용자 동작으로 받지 않는다.
                    return None;
                }
                valid_custom_name(name).then(|| Action::Custom(name.to_string()))
            }
        }
    }

    pub fn name(&self) -> &str {
        match self {
            Action::Idle => "idle",
            Action::Walk => "walk",
            Action::Run => "run",
            Action::Sit => "sit",
            Action::Sleep => "sleep",
            Action::Climb => "climb",
            Action::Ceiling => "ceiling",
            Action::Fall => "fall",
            Action::Land => "land",
            Action::Drag => "drag",
            Action::React => "react",
            Action::Shy => "shy",
            Action::Laugh => "laugh",
            Action::Scorn => "scorn",
            Action::Curious => "curious",
            Action::Notice => "notice",
            Action::Custom(name) => name,
        }
    }

    /// 해당 동작의 애니메이션이 없을 때 대신 쓸 동작.
    pub fn fallback(&self) -> Option<Action> {
        match self {
            Action::Idle => None,
            Action::Run | Action::Climb => Some(Action::Walk),
            Action::Ceiling => Some(Action::Climb),
            Action::Sleep => Some(Action::Sit),
            Action::Drag => Some(Action::Fall),
            Action::Shy | Action::Laugh | Action::Scorn | Action::Curious | Action::Notice => {
                Some(Action::React)
            }
            Action::Custom(_) => Some(Action::React),
            _ => Some(Action::Idle),
        }
    }

    /// 우클릭 메뉴에서 시키는 상호작용 동작인지. 스스로 고르지 않는다.
    pub fn is_interaction(&self) -> bool {
        matches!(
            self,
            Action::Shy
                | Action::Laugh
                | Action::Scorn
                | Action::Curious
                | Action::Notice
                | Action::Custom(_)
        )
    }
}

impl Serialize for Action {
    fn serialize<S: Serializer>(&self, serializer: S) -> std::result::Result<S::Ok, S::Error> {
        serializer.serialize_str(self.name())
    }
}

impl<'de> Deserialize<'de> for Action {
    fn deserialize<D: Deserializer<'de>>(deserializer: D) -> std::result::Result<Self, D::Error> {
        let text = String::deserialize(deserializer)?;
        Action::parse(&text).ok_or_else(|| {
            de::Error::custom(format!(
                "동작 이름은 기본 동작과 겹치지 않는 {MAX_ACTION_CHARS}자 이하의 이름이어야 합니다."
            ))
        })
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum Facing {
    Left,
    #[default]
    Right,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Frame {
    /// 이미지 내용의 SHA-256 (소문자 16진수)
    pub image: String,
    pub duration_ms: u32,
    /// 바닥, 벽, 천장과 닿는 기준점 (원본 이미지 픽셀 좌표)
    pub anchor_x: f64,
    pub anchor_y: f64,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Animation {
    pub action: Action,
    #[serde(default = "yes")]
    pub looped: bool,
    pub frames: Vec<Frame>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct Weights {
    pub idle: f64,
    pub walk: f64,
    pub run: f64,
    pub sit: f64,
    pub sleep: f64,
    pub climb: f64,
}

impl Default for Weights {
    fn default() -> Self {
        Self {
            idle: 3.0,
            walk: 5.0,
            run: 1.0,
            sit: 2.0,
            sleep: 0.5,
            climb: 2.0,
        }
    }
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct Behavior {
    /// 걷는 속도 (px/s, 배율 100% 기준). 달리기는 2.2배, 오르기는 0.7배.
    pub speed: f64,
    pub gravity: f64,
    pub weights: Weights,
    pub draggable: bool,
    pub throwable: bool,
    pub react_to_click: bool,
    pub react_to_others: bool,
    pub follow_cursor: bool,
}

impl Default for Behavior {
    fn default() -> Self {
        Self {
            speed: 60.0,
            gravity: 1800.0,
            weights: Weights::default(),
            draggable: true,
            throwable: true,
            react_to_click: true,
            react_to_others: true,
            follow_cursor: false,
        }
    }
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Character {
    #[serde(default)]
    pub id: String,
    pub name: String,
    #[serde(default)]
    pub author: String,
    #[serde(default)]
    pub description: String,
    #[serde(default = "one")]
    pub scale: f64,
    /// 확대할 때 픽셀을 뭉개지 않는다.
    #[serde(default = "yes")]
    pub pixelated: bool,
    /// 원본 그림이 바라보는 방향
    #[serde(default)]
    pub facing: Facing,
    #[serde(default)]
    pub behavior: Behavior,
    /// 우클릭 메뉴의 "변신"으로 바뀔 캐릭터의 id. 비어 있으면 변신하지 않는다.
    #[serde(default)]
    pub transform: String,
    pub animations: Vec<Animation>,
    #[serde(default)]
    pub created_at: i64,
    #[serde(default)]
    pub updated_at: i64,
}

fn yes() -> bool {
    true
}
fn one() -> f64 {
    1.0
}

fn clamp(v: &mut f64, lo: f64, hi: f64, default: f64) {
    *v = if v.is_finite() {
        v.clamp(lo, hi)
    } else {
        default
    };
}

impl Character {
    pub fn animation(&self, action: impl Borrow<Action>) -> Option<&Animation> {
        let action = action.borrow();
        self.animations
            .iter()
            .find(|a| a.action == *action && !a.frames.is_empty())
    }

    /// 대체 규칙을 따라 실제로 재생할 애니메이션을 찾는다.
    pub fn resolve(&self, action: impl Borrow<Action>) -> Option<&Animation> {
        let mut next = Some(action.borrow().clone());
        while let Some(a) = next {
            if let Some(anim) = self.animation(&a) {
                return Some(anim);
            }
            next = a.fallback();
        }
        self.animations.iter().find(|a| !a.frames.is_empty())
    }

    pub fn image_hashes(&self) -> Vec<String> {
        let mut v: Vec<String> = self
            .animations
            .iter()
            .flat_map(|a| a.frames.iter().map(|f| f.image.clone()))
            .collect();
        v.sort();
        v.dedup();
        v
    }

    /// 저장하기 전에 값을 안전한 범위로 맞추고, 고칠 수 없는 문제는 거부한다.
    pub fn normalize(&mut self) -> Result<()> {
        self.name = self.name.trim().to_string();
        if self.name.is_empty() {
            return Err(Error::invalid("캐릭터 이름을 입력해 주세요."));
        }
        if self.name.chars().count() > 80 {
            return Err(Error::invalid("캐릭터 이름은 80자까지 쓸 수 있습니다."));
        }
        if self
            .animations
            .iter()
            .map(|a| a.frames.len())
            .sum::<usize>()
            > MAX_FRAMES
        {
            return Err(Error::invalid(format!(
                "프레임은 모두 합쳐 {MAX_FRAMES}개까지 쓸 수 있습니다."
            )));
        }
        if self.animations.len() > MAX_ACTIONS {
            return Err(Error::invalid(format!(
                "동작은 {MAX_ACTIONS}개까지 쓸 수 있습니다."
            )));
        }
        for a in &mut self.animations {
            if let Action::Custom(name) = &mut a.action {
                *name = name.trim().to_string();
                let lower = name.to_ascii_lowercase();
                if !valid_custom_name(name) || BUILTIN_ACTION_NAMES.contains(&lower.as_str()) {
                    return Err(Error::invalid(format!(
                        "동작 이름은 기본 동작과 겹치지 않는 {MAX_ACTION_CHARS}자 이하의 이름이어야 합니다."
                    )));
                }
            }
        }
        for (i, a) in self.animations.iter().enumerate() {
            let name = a.action.name().to_ascii_lowercase();
            if self.animations[..i]
                .iter()
                .any(|b| b.action.name().to_ascii_lowercase() == name)
            {
                return Err(Error::invalid(
                    "같은 동작의 애니메이션이 두 개 이상 있습니다.",
                ));
            }
        }
        if self.transform == self.id || self.transform.len() > 64 {
            self.transform.clear();
        }
        clamp(&mut self.scale, 0.1, 10.0, 1.0);
        let side = MAX_IMAGE_SIDE as f64;
        for f in self.animations.iter_mut().flat_map(|a| a.frames.iter_mut()) {
            f.duration_ms = f.duration_ms.clamp(10, 60_000);
            clamp(&mut f.anchor_x, -side, side * 2.0, 0.0);
            clamp(&mut f.anchor_y, -side, side * 2.0, 0.0);
        }
        let b = &mut self.behavior;
        clamp(&mut b.speed, 0.0, 1000.0, 60.0);
        clamp(&mut b.gravity, 100.0, 10_000.0, 1800.0);
        let w = &mut b.weights;
        for v in [
            &mut w.idle,
            &mut w.walk,
            &mut w.run,
            &mut w.sit,
            &mut w.sleep,
            &mut w.climb,
        ] {
            clamp(v, 0.0, 10.0, 1.0);
        }
        Ok(())
    }
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct Settings {
    pub restore_session: bool,
    pub launch_at_startup: bool,
    pub always_on_top: bool,
    pub walk_on_windows: bool,
    pub hide_on_fullscreen: bool,
    pub global_scale: f64,
    pub max_pets: u32,
    pub check_updates: bool,
}

impl Default for Settings {
    fn default() -> Self {
        Self {
            restore_session: true,
            launch_at_startup: false,
            always_on_top: true,
            walk_on_windows: true,
            hide_on_fullscreen: true,
            global_scale: 1.0,
            max_pets: 20,
            check_updates: true,
        }
    }
}

impl Settings {
    pub fn normalize(&mut self) {
        clamp(&mut self.global_scale, 0.25, 4.0, 1.0);
        self.max_pets = self.max_pets.clamp(1, 100);
    }
}

/// 바탕화면에서 실행 중인 캐릭터 하나
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Instance {
    pub id: String,
    pub character_id: String,
    pub x: f64,
    pub y: f64,
}
