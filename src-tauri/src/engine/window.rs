//! Win32 창, 입력, 렌더링. 캐릭터마다 레이어드 창을 하나씩 쓰므로
//! 투명한 픽셀은 별도 처리 없이 클릭이 뒤로 통과한다.
//!
//! 재진입 규칙: `SetWindowPos`, `TrackPopupMenu` 등은 창 프로시저를 다시 부를 수 있다.
//! 그래서 창 프로시저는 `INPUT`에 입력을 쌓기만 하고, `STATE`는 `tick`에서만 빌린다.

use super::sim::{self, Body, Rect, Rng, World};
use super::sprite::Sprite;
use super::{Asset, Command, Event, EventHandler};
use crate::error::Result;
use crate::model::{Action, Character, Facing, Instance, Settings};
use crate::store::Images;
use std::cell::{Cell, RefCell};
use std::collections::HashMap;
use std::ptr::{null, null_mut};
use std::rc::Rc;
use std::sync::mpsc::{Receiver, Sender};
use std::time::Instant;
use windows_sys::core::{w, BOOL, PCWSTR};
use windows_sys::Win32::Foundation::*;
use windows_sys::Win32::Graphics::Dwm::*;
use windows_sys::Win32::Graphics::Gdi::*;
use windows_sys::Win32::System::LibraryLoader::GetModuleHandleW;
use windows_sys::Win32::System::Threading::GetCurrentProcessId;
use windows_sys::Win32::UI::Accessibility::{SetWinEventHook, UnhookWinEvent, HWINEVENTHOOK};
use windows_sys::Win32::UI::HiDpi::*;
use windows_sys::Win32::UI::Input::KeyboardAndMouse::{ReleaseCapture, SetCapture};
use windows_sys::Win32::UI::Shell::*;
use windows_sys::Win32::UI::WindowsAndMessaging::*;

const CONTROL_CLASS: PCWSTR = w!("PixelPotControl");
const PET_CLASS: PCWSTR = w!("PixelPotPet");
const WM_WAKE: u32 = WM_APP + 1;
const TIMER_ID: usize = 1;
const FAST_MS: u32 = 15;
const SLOW_MS: u32 = 50;
/// 창이 멈춘 뒤에도 이만큼은 빠르게 갱신해, 천천히 끌 때 끊기지 않게 한다.
const RIDE_SECONDS: f64 = 0.5;
const DRAG_THRESHOLD: f64 = 4.0;

enum Input {
    Down(isize),
    Up(isize),
    Menu(isize),
    Lost(isize),
}

thread_local! {
    static INPUT: RefCell<Vec<Input>> = const { RefCell::new(Vec::new()) };
    /// 사용자가 어떤 창이든 끌거나 크기를 바꾸는 중
    static MOVING: Cell<bool> = const { Cell::new(false) };
    static STATE: RefCell<Option<State>> = const { RefCell::new(None) };
}

/// 캐릭터 하나의 비트맵 캐시 한도. 큰 그림을 크게 띄워도 메모리가 끝없이 늘지 않게 한다.
const MAX_CACHE_BYTES: usize = 256 << 20;

/// 같은 캐릭터의 인스턴스들이 함께 쓰는 데이터와 비트맵 캐시
struct Loaded {
    character: Character,
    images: Images,
    /// (동작 애니메이션 번호, 프레임 번호, 좌우 반전) → 비트맵. 실패한 프레임은 None.
    sprites: RefCell<HashMap<(usize, usize, bool), Option<Rc<Sprite>>>>,
    scale: f64,
}

impl Loaded {
    fn new(character: Character, images: Images, base_scale: f64) -> Self {
        let scale = character.scale * base_scale;
        Self {
            character,
            images,
            sprites: RefCell::default(),
            scale,
        }
    }

    fn sprite(&self, body: &Body) -> Option<Rc<Sprite>> {
        let anim = self.character.resolve(&body.action)?;
        let ai = self
            .character
            .animations
            .iter()
            .position(|a| std::ptr::eq(a, anim))?;
        let fi = frame_at(anim, body.anim_ms);
        let mirrored = body.facing != self.character.facing;
        let mut sprites = self.sprites.borrow_mut();
        if !sprites.contains_key(&(ai, fi, mirrored))
            && sprites.values().flatten().map(|s| s.bytes()).sum::<usize>() > MAX_CACHE_BYTES
        {
            sprites.clear();
        }
        sprites
            .entry((ai, fi, mirrored))
            .or_insert_with(|| {
                let f = &anim.frames[fi];
                let png = self.images.get(&f.image)?;
                Sprite::build(png, f, self.scale, mirrored, self.character.pixelated)
                    .ok()
                    .map(Rc::new)
            })
            .clone()
    }
}

fn frame_at(anim: &crate::model::Animation, ms: f64) -> usize {
    let total: f64 = anim.frames.iter().map(|f| f.duration_ms as f64).sum();
    let mut t = if anim.looped && total > 0.0 {
        ms % total
    } else {
        ms
    };
    for (i, f) in anim.frames.iter().enumerate() {
        t -= f.duration_ms as f64;
        if t < 0.0 {
            return i;
        }
    }
    anim.frames.len() - 1
}

struct Drag {
    start: (f64, f64),
    offset: (f64, f64),
    last: (f64, f64),
    velocity: (f64, f64),
    moved: bool,
}

struct Pet {
    id: String,
    hwnd: HWND,
    loaded: Rc<Loaded>,
    /// 변신하기 전 캐릭터의 id
    before: Option<String>,
    body: Body,
    drag: Option<Drag>,
    shown: Option<(Rc<Sprite>, i32, i32)>,
}

impl Drop for Pet {
    fn drop(&mut self) {
        unsafe { DestroyWindow(self.hwnd) };
    }
}

struct State {
    rx: Receiver<Command>,
    on_event: EventHandler,
    settings: Settings,
    control: HWND,
    dc: HDC,
    pets: Vec<Pet>,
    world: World,
    rng: Rng,
    last_tick: Instant,
    next_scan: f64,
    /// 올라탄 창이 움직인 뒤 빠르게 갱신할 남은 시간
    riding: f64,
    next_env: f64,
    hidden: bool,
    timer_ms: u32,
}

fn dpi_scale() -> f64 {
    unsafe { GetDpiForSystem() as f64 / 96.0 }
}

pub fn wake(hwnd: isize) {
    unsafe { PostMessageW(hwnd as HWND, WM_WAKE, 0, 0) };
}

pub fn run(
    rx: Receiver<Command>,
    settings: Settings,
    on_event: EventHandler,
    ready: Sender<Result<isize>>,
) {
    unsafe {
        SetThreadDpiAwarenessContext(DPI_AWARENESS_CONTEXT_PER_MONITOR_AWARE_V2);
        let instance = GetModuleHandleW(null());
        for (name, proc) in [
            (CONTROL_CLASS, control_proc as WndProc),
            (PET_CLASS, pet_proc as WndProc),
        ] {
            let mut wc: WNDCLASSW = std::mem::zeroed();
            wc.lpfnWndProc = Some(proc);
            wc.hInstance = instance;
            wc.hCursor = LoadCursorW(null_mut(), IDC_HAND);
            wc.lpszClassName = name;
            RegisterClassW(&wc);
        }
        // 메뉴의 소유자가 되려면 메시지 전용 창이 아닌 보통 창이어야 한다.
        let control = CreateWindowExW(
            WS_EX_TOOLWINDOW,
            CONTROL_CLASS,
            w!("PixelPot"),
            WS_POPUP,
            0,
            0,
            0,
            0,
            null_mut(),
            null_mut(),
            instance,
            null(),
        );
        if control.is_null() {
            let _ = ready.send(Err(std::io::Error::last_os_error().into()));
            return;
        }
        let seed = crate::store::now_ms() as u64 ^ GetCurrentProcessId() as u64;
        STATE.with_borrow_mut(|s| {
            *s = Some(State {
                rx,
                on_event,
                settings,
                control,
                dc: CreateCompatibleDC(null_mut()),
                pets: Vec::new(),
                world: World::default(),
                rng: Rng::new(seed.wrapping_mul(0x9E37_79B9_7F4A_7C15)),
                last_tick: Instant::now(),
                next_scan: 0.0,
                riding: 0.0,
                next_env: 0.0,
                hidden: false,
                timer_ms: 0,
            })
        });
        // 이 스레드의 메시지 루프에서 불리므로 다른 프로그램에 코드를 넣지 않는다.
        let hook = SetWinEventHook(
            EVENT_SYSTEM_MOVESIZESTART,
            EVENT_SYSTEM_MOVESIZEEND,
            null_mut(),
            Some(on_move_size),
            0,
            0,
            WINEVENT_OUTOFCONTEXT,
        );
        let _ = ready.send(Ok(control as isize));
        let mut msg: MSG = std::mem::zeroed();
        while GetMessageW(&mut msg, null_mut(), 0, 0) > 0 {
            TranslateMessage(&msg);
            DispatchMessageW(&msg);
        }
        if !hook.is_null() {
            UnhookWinEvent(hook);
        }
        STATE.with_borrow_mut(|s| {
            if let Some(mut s) = s.take() {
                s.pets.clear();
                DeleteDC(s.dc);
            }
        });
    }
}

unsafe extern "system" fn on_move_size(
    _: HWINEVENTHOOK,
    event: u32,
    _: HWND,
    _: i32,
    _: i32,
    _: u32,
    _: u32,
) {
    MOVING.set(event == EVENT_SYSTEM_MOVESIZESTART);
    // 캐릭터가 쉬는 중이라 타이머가 느려도 바로 따라가기 시작한다.
    tick();
}

type WndProc = unsafe extern "system" fn(HWND, u32, WPARAM, LPARAM) -> LRESULT;

unsafe extern "system" fn control_proc(hwnd: HWND, msg: u32, wp: WPARAM, lp: LPARAM) -> LRESULT {
    match msg {
        WM_WAKE | WM_TIMER => {
            tick();
            0
        }
        WM_DISPLAYCHANGE | WM_SETTINGCHANGE => {
            STATE.with(|s| {
                if let Ok(mut s) = s.try_borrow_mut() {
                    if let Some(s) = s.as_mut() {
                        s.next_env = 0.0;
                    }
                }
            });
            DefWindowProcW(hwnd, msg, wp, lp)
        }
        WM_DESTROY => {
            PostQuitMessage(0);
            0
        }
        _ => DefWindowProcW(hwnd, msg, wp, lp),
    }
}

unsafe extern "system" fn pet_proc(hwnd: HWND, msg: u32, wp: WPARAM, lp: LPARAM) -> LRESULT {
    let id = hwnd as isize;
    let push = |i| INPUT.with_borrow_mut(|q| q.push(i));
    match msg {
        WM_MOUSEACTIVATE => return MA_NOACTIVATE as LRESULT,
        WM_LBUTTONDOWN => {
            SetCapture(hwnd);
            push(Input::Down(id));
        }
        WM_LBUTTONUP => {
            push(Input::Up(id));
            ReleaseCapture();
        }
        // Up 뒤에도 오지만 그때는 이미 드래그가 끝나 있어 무시된다.
        WM_CAPTURECHANGED => push(Input::Lost(id)),
        WM_RBUTTONUP => push(Input::Menu(id)),
        _ => return DefWindowProcW(hwnd, msg, wp, lp),
    }
    0
}

/// 한 단계 진행한다. 이벤트 콜백과 메뉴는 STATE를 놓은 뒤 실행한다.
fn tick() {
    let mut changed = None;
    let mut menu = None;
    let mut quit = None;
    STATE.with(|cell| {
        let Ok(mut guard) = cell.try_borrow_mut() else {
            return;
        };
        let Some(s) = guard.as_mut() else { return };
        let mut dirty = false;
        while let Ok(cmd) = s.rx.try_recv() {
            match cmd {
                Command::Shutdown => quit = Some(s.control),
                other => dirty |= s.handle(other),
            }
        }
        for input in INPUT.with_borrow_mut(std::mem::take) {
            if let Some(hwnd) = s.input(input) {
                menu = Some(hwnd);
            }
        }
        s.advance();
        if dirty {
            changed = Some(s.instances());
        }
    });
    if let Some(list) = changed {
        emit(Event::Changed(list));
    }
    if let Some(hwnd) = quit {
        unsafe { DestroyWindow(hwnd) };
    } else if let Some(hwnd) = menu {
        show_menu(hwnd);
    }
}

/// 콜백은 저장소 잠금을 잡을 수 있으므로 오래 걸리지 않아야 하고, 엔진 응답을 기다리면 안 된다.
fn emit(event: Event) {
    STATE.with(|cell| {
        if let Ok(guard) = cell.try_borrow() {
            if let Some(s) = guard.as_ref() {
                (s.on_event)(event);
            }
        }
    });
}

impl State {
    fn instances(&self) -> Vec<Instance> {
        self.pets
            .iter()
            .map(|p| Instance {
                id: p.id.clone(),
                character_id: p.loaded.character.id.clone(),
                x: p.body.x,
                y: p.body.y,
            })
            .collect()
    }

    fn base_scale(&self) -> f64 {
        self.settings.global_scale * dpi_scale()
    }

    /// 목록이 바뀌었으면 true
    fn handle(&mut self, cmd: Command) -> bool {
        match cmd {
            Command::Spawn {
                instance_id,
                asset,
                position,
            } => {
                let loaded = self.share(asset);
                self.spawn(instance_id, loaded, position)
            }
            Command::Transform { instance_id, asset } => {
                let loaded = self.share(asset);
                // 데이터를 읽는 동안 캐릭터가 사라졌을 수 있다.
                let Some(p) = self.pets.iter_mut().find(|p| p.id == instance_id) else {
                    return false;
                };
                let old = std::mem::replace(&mut p.loaded, loaded);
                p.before = Some(old.character.id.clone());
                p.body.anim_ms = 0.0;
                p.body.react();
                true
            }
            Command::Reload(asset) => {
                let loaded = Rc::new(Loaded::new(
                    asset.character,
                    asset.images,
                    self.base_scale(),
                ));
                for p in self
                    .pets
                    .iter_mut()
                    .filter(|p| p.loaded.character.id == loaded.character.id)
                {
                    if p.loaded.character.behavior.follow_cursor
                        != loaded.character.behavior.follow_cursor
                    {
                        p.body.follow = loaded.character.behavior.follow_cursor;
                    }
                    p.loaded = loaded.clone();
                }
                false
            }
            Command::Dismiss(id) => self.remove(|p| p.id == id),
            Command::DismissCharacter(id) => self.remove(|p| p.loaded.character.id == id),
            Command::DismissAll => self.remove(|_| true),
            Command::Settings(settings) => {
                self.settings = settings;
                self.rescale();
                self.next_scan = 0.0;
                self.next_env = 0.0;
                let after = if self.settings.always_on_top {
                    HWND_TOPMOST
                } else {
                    HWND_NOTOPMOST
                };
                for p in &self.pets {
                    unsafe {
                        SetWindowPos(
                            p.hwnd,
                            after,
                            0,
                            0,
                            0,
                            0,
                            SWP_NOMOVE | SWP_NOSIZE | SWP_NOACTIVATE,
                        )
                    };
                }
                false
            }
            Command::Snapshot(tx) => {
                let _ = tx.send(self.instances());
                false
            }
            Command::Shutdown => false,
        }
    }

    /// 같은 캐릭터가 이미 나와 있으면 그 데이터를 함께 쓴다.
    fn share(&self, asset: Asset) -> Rc<Loaded> {
        let id = &asset.character.id;
        match self.pets.iter().find(|p| &p.loaded.character.id == id) {
            Some(p) => p.loaded.clone(),
            None => Rc::new(Loaded::new(
                asset.character,
                asset.images,
                self.base_scale(),
            )),
        }
    }

    fn remove(&mut self, f: impl Fn(&Pet) -> bool) -> bool {
        let before = self.pets.len();
        self.pets.retain(|p| !f(p));
        before != self.pets.len()
    }

    /// 전체 배율이나 DPI가 바뀌면 비트맵을 다시 만든다.
    fn rescale(&mut self) {
        let base = self.base_scale();
        let mut fresh: HashMap<String, Rc<Loaded>> = HashMap::new();
        for p in &mut self.pets {
            let c = &p.loaded.character;
            if (c.scale * base - p.loaded.scale).abs() < 1e-6 {
                continue;
            }
            p.loaded = fresh
                .entry(c.id.clone())
                .or_insert_with(|| Rc::new(Loaded::new(c.clone(), p.loaded.images.clone(), base)))
                .clone();
        }
    }

    fn spawn(&mut self, id: String, loaded: Rc<Loaded>, position: Option<(f64, f64)>) -> bool {
        if self.pets.len() >= self.settings.max_pets as usize {
            return false;
        }
        self.world.areas = work_areas();
        let (x, y) = position.unwrap_or_else(|| {
            let a = self.world.area(0.0, 0.0);
            (
                a.left + (a.right - a.left) * (0.2 + 0.6 * self.rng.unit()),
                a.top + (a.bottom - a.top) * 0.15,
            )
        });
        // 모니터 구성이 바뀌었어도 화면 안에서 시작한다.
        let a = self.world.area(x, y);
        let (x, y) = (
            x.clamp(a.left + 1.0, a.right - 1.0),
            y.clamp(a.top, a.bottom),
        );
        let top = if self.settings.always_on_top {
            WS_EX_TOPMOST
        } else {
            0
        };
        let hwnd = unsafe {
            CreateWindowExW(
                WS_EX_LAYERED | WS_EX_TOOLWINDOW | WS_EX_NOACTIVATE | top,
                PET_CLASS,
                w!("PixelPot"),
                WS_POPUP,
                x as i32,
                y as i32,
                1,
                1,
                null_mut(),
                null_mut(),
                GetModuleHandleW(null()),
                null(),
            )
        };
        if hwnd.is_null() {
            return false;
        }
        if !self.hidden {
            unsafe { ShowWindow(hwnd, SW_SHOWNOACTIVATE) };
        }
        let mut body = Body::new(x, y, loaded.character.behavior.follow_cursor);
        if self.rng.unit() < 0.5 {
            body.facing = Facing::Left;
        }
        self.pets.push(Pet {
            id,
            hwnd,
            loaded,
            before: None,
            body,
            drag: None,
            shown: None,
        });
        true
    }

    /// 메뉴를 열어야 하면 창 핸들을 돌려준다.
    fn input(&mut self, input: Input) -> Option<isize> {
        let (Input::Down(h) | Input::Up(h) | Input::Menu(h) | Input::Lost(h)) = input;
        let p = self.pets.iter_mut().find(|p| p.hwnd as isize == h)?;
        match input {
            Input::Down(_) => {
                let c = cursor();
                p.drag = Some(Drag {
                    start: c,
                    offset: (p.body.x - c.0, p.body.y - c.1),
                    last: c,
                    velocity: (0.0, 0.0),
                    moved: false,
                });
            }
            Input::Up(_) | Input::Lost(_) => {
                let drag = p.drag.take()?;
                let b = &p.loaded.character.behavior;
                if drag.moved {
                    let (vx, vy) = if b.throwable {
                        drag.velocity
                    } else {
                        (0.0, 0.0)
                    };
                    p.body.release(vx, vy);
                } else if b.react_to_click && matches!(input, Input::Up(_)) {
                    p.body.react();
                }
            }
            Input::Menu(_) => return Some(h),
        }
        None
    }

    fn advance(&mut self) {
        let now = Instant::now();
        // 절전에서 깨어났을 때처럼 오래 멈췄다면 한 번에 건너뛰지 않는다.
        let dt = (now - self.last_tick).as_secs_f64().min(0.1);
        self.last_tick = now;
        if self.pets.is_empty() {
            self.set_timer(0);
            return;
        }
        self.next_env -= dt;
        self.next_scan -= dt;
        if self.next_env <= 0.0 {
            self.next_env = 1.0;
            self.world.areas = work_areas();
            self.rescale();
            self.set_hidden(self.settings.hide_on_fullscreen && fullscreen_active());
        }
        if self.hidden {
            self.set_timer(500);
            return;
        }
        if self.next_scan <= 0.0 {
            self.next_scan = 0.2;
            self.world.platforms = if self.settings.walk_on_windows {
                window_tops(&self.world)
            } else {
                Vec::new()
            };
        }
        self.riding -= dt;
        self.track_windows();
        self.world.cursor = cursor();
        let c = self.world.cursor;
        for p in &mut self.pets {
            if let Some(d) = &mut p.drag {
                if !d.moved
                    && p.loaded.character.behavior.draggable
                    && (c.0 - d.start.0).hypot(c.1 - d.start.1) > DRAG_THRESHOLD
                {
                    d.moved = true;
                    p.body.grab();
                }
                if d.moved {
                    p.body.x = c.0 + d.offset.0;
                    p.body.y = c.1 + d.offset.1;
                    let k = (dt * 15.0).min(1.0);
                    let t = dt.max(0.001);
                    d.velocity.0 += ((c.0 - d.last.0) / t - d.velocity.0) * k;
                    d.velocity.1 += ((c.1 - d.last.1) / t - d.velocity.1) * k;
                }
                d.last = c;
            }
            p.body.scale = self.settings.global_scale * dpi_scale();
            p.body
                .step(&p.loaded.character, &self.world, &mut self.rng, dt);
        }
        for i in 1..self.pets.len() {
            let (left, right) = self.pets.split_at_mut(i);
            let b = &mut right[0];
            for a in left {
                if a.loaded.character.behavior.react_to_others
                    && b.loaded.character.behavior.react_to_others
                {
                    sim::greet(&mut a.body, &mut b.body);
                }
            }
        }
        for p in &mut self.pets {
            p.render(self.dc, &self.world);
        }
        let busy = self
            .pets
            .iter()
            .any(|p| p.body.moving() || p.drag.is_some())
            || self.riding > 0.0
            || MOVING.get();
        self.set_timer(if busy { FAST_MS } else { SLOW_MS });
    }

    /// 전체 창 목록은 가끔만 훑고, 캐릭터가 올라탄 창은 매번 위치를 읽어 매끄럽게 따라간다.
    fn track_windows(&mut self) {
        let mut ids: Vec<isize> = self
            .pets
            .iter()
            .filter_map(|p| match p.body.support {
                sim::Support::Window { id, .. } => Some(id),
                _ => None,
            })
            .collect();
        ids.sort_unstable();
        ids.dedup();
        for id in ids {
            let hwnd = id as HWND;
            let gone = unsafe { IsWindowVisible(hwnd) == 0 || IsIconic(hwnd) != 0 };
            match frame_bounds(hwnd).filter(|_| !gone) {
                Some(r) => {
                    if self.world.move_platform(id, r.left, r.top) {
                        self.riding = RIDE_SECONDS;
                    }
                }
                None => self.world.platforms.retain(|p| p.id != id),
            }
        }
    }

    fn set_timer(&mut self, ms: u32) {
        if self.timer_ms == ms {
            return;
        }
        self.timer_ms = ms;
        unsafe {
            if ms == 0 {
                KillTimer(self.control, TIMER_ID);
            } else {
                SetTimer(self.control, TIMER_ID, ms, None);
            }
        }
    }

    fn set_hidden(&mut self, hidden: bool) {
        if self.hidden == hidden {
            return;
        }
        self.hidden = hidden;
        for p in &self.pets {
            unsafe { ShowWindow(p.hwnd, if hidden { SW_HIDE } else { SW_SHOWNOACTIVATE }) };
        }
    }
}

impl Pet {
    fn render(&mut self, dc: HDC, world: &World) {
        let Some(sprite) = self.loaded.sprite(&self.body) else {
            return;
        };
        if !matches!(self.body.action, Action::Climb | Action::Ceiling) {
            self.body.half_width = sprite.width as f64 / 2.0;
            self.body.half_height = sprite.height as f64 / 2.0;
            self.body.center_dy = self.body.half_height - sprite.anchor_y;
        }
        let (left, top) = (self.body.x - sprite.anchor_x, self.body.y - sprite.anchor_y);
        let picture = Rect {
            left,
            top,
            right: left + sprite.width as f64,
            bottom: top + sprite.height as f64,
        };
        let (dx, dy) = world.push_inside(picture, self.body.x, self.body.y);
        if self.body.action == Action::Drag {
            // 화면 끝에서 놓았을 때 보이던 자리에서 떨어지게 한다.
            self.body.x += dx;
            self.body.y += dy;
        }
        let x = (left + dx).round() as i32;
        let y = (top + dy).round() as i32;
        let same_image = matches!(&self.shown, Some((s, ..)) if Rc::ptr_eq(s, &sprite));
        if same_image && matches!(self.shown, Some((_, sx, sy)) if (sx, sy) == (x, y)) {
            return;
        }
        unsafe {
            if same_image {
                SetWindowPos(
                    self.hwnd,
                    null_mut(),
                    x,
                    y,
                    0,
                    0,
                    SWP_NOSIZE | SWP_NOZORDER | SWP_NOACTIVATE,
                );
            } else {
                let old = SelectObject(dc, sprite.bitmap);
                let blend = BLENDFUNCTION {
                    BlendOp: AC_SRC_OVER as u8,
                    BlendFlags: 0,
                    SourceConstantAlpha: 255,
                    AlphaFormat: AC_SRC_ALPHA as u8,
                };
                UpdateLayeredWindow(
                    self.hwnd,
                    null_mut(),
                    &POINT { x, y },
                    &SIZE {
                        cx: sprite.width,
                        cy: sprite.height,
                    },
                    dc,
                    &POINT { x: 0, y: 0 },
                    0,
                    &blend,
                    ULW_ALPHA,
                );
                SelectObject(dc, old);
            }
        }
        self.shown = Some((sprite, x, y));
    }
}

// 우클릭 메뉴에서 시키는 기본 동작. 달리기는 자동 이동에만 쓰고 여기서는 뺀다.
const MENU_FIXED: [(Action, &str); 9] = [
    (Action::Idle, "가만히 있기"),
    (Action::Walk, "걷기"),
    (Action::Sit, "앉기"),
    (Action::Sleep, "잠자기"),
    (Action::Shy, "부끄러워 함"),
    (Action::Laugh, "웃음"),
    (Action::Scorn, "한심"),
    (Action::Curious, "궁금함"),
    (Action::Notice, "유저를 발견"),
];
/// 캐릭터에 그림이 있는 동작만 메뉴에 올린다. 대기는 언제나 남기고,
/// 사용자 동작은 애니메이션에 넣은 순서대로 이름을 그대로 보여 준다.
fn menu_actions(c: &Character) -> Vec<(Action, String)> {
    let mut out: Vec<(Action, String)> = MENU_FIXED
        .iter()
        .filter(|entry| entry.0 == Action::Idle || c.animation(&entry.0).is_some())
        .map(|(a, label)| (a.clone(), (*label).to_string()))
        .collect();
    for anim in &c.animations {
        if let Action::Custom(name) = &anim.action {
            if !anim.frames.is_empty() {
                out.push((anim.action.clone(), name.clone()));
            }
        }
    }
    out
}
const MENU_PAUSE: usize = 100;
const MENU_FOLLOW: usize = 101;
const MENU_CLONE: usize = 102;
const MENU_MANAGER: usize = 103;
const MENU_DISMISS: usize = 104;
const MENU_DISMISS_ALL: usize = 105;
const MENU_TRANSFORM: usize = 106;

fn show_menu(hwnd: isize) {
    let wide = |s: &str| s.encode_utf16().chain([0]).collect::<Vec<u16>>();
    let info = STATE.with_borrow(|s| {
        let s = s.as_ref()?;
        let p = s.pets.iter().find(|p| p.hwnd as isize == hwnd)?;
        let c = &p.loaded.character;
        Some((
            s.control,
            c.name.replace('&', "&&"),
            p.body.paused,
            p.body.follow,
            menu_actions(c),
            p.id.clone(),
            next_form(&c.transform, p.before.as_deref()),
        ))
    });
    let Some((control, name, paused, follow, actions, pet, form)) = info else {
        return;
    };
    let choice = unsafe {
        let menu = CreatePopupMenu();
        let add = |flags: u32, id: usize, text: &str| {
            AppendMenuW(menu, MF_STRING | flags, id, wide(text).as_ptr());
        };
        let line = || {
            AppendMenuW(menu, MF_SEPARATOR, 0, null());
        };
        let check = |on: bool| if on { MF_CHECKED } else { 0 };
        add(MF_GRAYED, 0, &name);
        line();
        for (i, (_, label)) in actions.iter().enumerate() {
            add(0, i + 1, label);
        }
        if let Some((_, label)) = &form {
            add(0, MENU_TRANSFORM, label);
        }
        line();
        add(check(paused), MENU_PAUSE, "움직임 멈추기");
        add(check(follow), MENU_FOLLOW, "커서 따라오기");
        line();
        add(0, MENU_CLONE, "하나 더 부르기");
        add(0, MENU_MANAGER, "PixelPot 열기");
        line();
        add(0, MENU_DISMISS, "이 캐릭터 보내기");
        add(0, MENU_DISMISS_ALL, "모두 보내기");
        let (x, y) = cursor();
        // 이 두 호출이 있어야 메뉴 바깥을 눌렀을 때 메뉴가 닫힌다.
        SetForegroundWindow(control);
        let id = TrackPopupMenu(
            menu,
            TPM_RETURNCMD | TPM_NONOTIFY | TPM_RIGHTBUTTON,
            x as i32,
            y as i32,
            0,
            control,
            null(),
        );
        PostMessageW(control, WM_NULL, 0, 0);
        DestroyMenu(menu);
        id as usize
    };
    let mut changed = None;
    STATE.with_borrow_mut(|s| {
        let Some(s) = s.as_mut() else { return };
        // 메뉴가 열려 있는 동안 캐릭터가 사라졌을 수 있다.
        let Some(i) = s.pets.iter().position(|p| p.hwnd as isize == hwnd) else {
            return;
        };
        let dirty = match choice {
            MENU_PAUSE => {
                s.pets[i].body.paused = !paused;
                false
            }
            MENU_FOLLOW => {
                let b = &mut s.pets[i].body;
                b.follow = !follow;
                b.paused = false;
                false
            }
            MENU_CLONE => {
                let loaded = s.pets[i].loaded.clone();
                s.spawn(uuid::Uuid::new_v4().to_string(), loaded, None)
            }
            MENU_DISMISS => s.remove(|p| p.hwnd as isize == hwnd),
            MENU_DISMISS_ALL => s.remove(|_| true),
            n if (1..=actions.len()).contains(&n) => {
                let State { pets, rng, .. } = s;
                pets[i].body.command(actions[n - 1].0.clone(), rng);
                false
            }
            _ => false,
        };
        if dirty {
            changed = Some(s.instances());
        }
    });
    if let Some(list) = changed {
        emit(Event::Changed(list));
    }
    match (choice, form) {
        (MENU_MANAGER, _) => emit(Event::OpenManager),
        (MENU_TRANSFORM, Some((character_id, _))) => emit(Event::Transform {
            instance_id: pet,
            character_id,
        }),
        _ => {}
    }
}

/// 메뉴에 보일 변신 대상과 이름. 상대 쪽에 연결이 없어도 원래 모습으로 돌아갈 수 있다.
fn next_form(link: &str, before: Option<&str>) -> Option<(String, &'static str)> {
    match (link, before) {
        ("", None) => None,
        ("", Some(id)) => Some((id.into(), "원래 모습으로")),
        (id, Some(b)) if id == b => Some((id.into(), "원래 모습으로")),
        (id, _) => Some((id.into(), "변신")),
    }
}

#[cfg(test)]
mod tests {
    use super::{menu_actions, next_form};
    use crate::model::Action;

    #[test]
    fn transform_menu_offers_a_way_back() {
        let label = |link, before| next_form(link, before).map(|(id, l)| (id, l));
        assert_eq!(label("", None), None);
        assert_eq!(label("b", None), Some(("b".into(), "변신")));
        assert_eq!(label("", Some("a")), Some(("a".into(), "원래 모습으로")));
        assert_eq!(label("a", Some("a")), Some(("a".into(), "원래 모습으로")));
        assert_eq!(label("c", Some("a")), Some(("c".into(), "변신")));
    }

    #[test]
    fn menu_hides_removed_actions_and_shows_custom_ones() {
        let mut c = crate::builtin::create(&crate::store::Store::memory()).unwrap();
        let all: Vec<String> = menu_actions(&c).iter().map(|(_, l)| l.clone()).collect();
        assert!(all.contains(&"웃음".to_string()), "기본 상호작용이 보인다");
        assert!(all.contains(&"가만히 있기".to_string()));

        // 기본 상호작용과 일부 이동 동작을 빼면 메뉴에서도 사라진다.
        c.animations.retain(|a| {
            !matches!(
                a.action,
                Action::Laugh | Action::Walk | Action::Sit | Action::Sleep
            )
        });
        let mut custom = c.animation(Action::Notice).unwrap().clone();
        custom.action = Action::Custom("춤추기".into());
        c.animations.push(custom);
        c.normalize().unwrap();
        let labels: Vec<String> = menu_actions(&c).iter().map(|(_, l)| l.clone()).collect();
        for gone in ["웃음", "걷기", "앉기", "잠자기"] {
            assert!(!labels.contains(&gone.to_string()), "{gone}은 빠진다");
        }
        assert_eq!(labels.last().map(String::as_str), Some("춤추기"));
        assert!(labels.contains(&"가만히 있기".to_string()), "대기는 남는다");
        assert_eq!(
            menu_actions(&c).last().map(|(a, _)| a),
            Some(&Action::Custom("춤추기".into()))
        );
    }
}

fn cursor() -> (f64, f64) {
    let mut p = POINT { x: 0, y: 0 };
    unsafe { GetCursorPos(&mut p) };
    (p.x as f64, p.y as f64)
}

fn to_rect(r: &RECT) -> Rect {
    Rect {
        left: r.left as f64,
        top: r.top as f64,
        right: r.right as f64,
        bottom: r.bottom as f64,
    }
}

/// 주 모니터가 항상 첫 번째는 아니다. 순서에 의존하지 말 것.
fn work_areas() -> Vec<Rect> {
    unsafe extern "system" fn each(m: HMONITOR, _: HDC, _: *mut RECT, out: LPARAM) -> BOOL {
        let mut info: MONITORINFO = std::mem::zeroed();
        info.cbSize = size_of::<MONITORINFO>() as u32;
        if GetMonitorInfoW(m, &mut info) != 0 {
            (*(out as *mut Vec<Rect>)).push(to_rect(&info.rcWork));
        }
        1
    }
    let mut out: Vec<Rect> = Vec::new();
    unsafe { EnumDisplayMonitors(null_mut(), null(), Some(each), &mut out as *mut _ as LPARAM) };
    out
}

fn fullscreen_active() -> bool {
    let mut state = 0;
    let ok = unsafe { SHQueryUserNotificationState(&mut state) } >= 0;
    ok && matches!(
        state,
        QUNS_BUSY | QUNS_RUNNING_D3D_FULL_SCREEN | QUNS_PRESENTATION_MODE
    )
}

/// 그림자를 뺀, 눈에 보이는 창의 테두리
fn frame_bounds(hwnd: HWND) -> Option<Rect> {
    let mut r: RECT = unsafe { std::mem::zeroed() };
    let ok = unsafe {
        DwmGetWindowAttribute(
            hwnd,
            DWMWA_EXTENDED_FRAME_BOUNDS as u32,
            &mut r as *mut _ as _,
            size_of::<RECT>() as u32,
        )
    } == 0;
    ok.then(|| to_rect(&r))
}

/// 캐릭터가 올라설 수 있는 창 윗변을 모은다.
fn window_tops(world: &World) -> Vec<sim::Platform> {
    unsafe extern "system" fn each(hwnd: HWND, out: LPARAM) -> BOOL {
        let out = &mut *(out as *mut Vec<(isize, Rect)>);
        if IsWindowVisible(hwnd) == 0 || IsIconic(hwnd) != 0 {
            return 1;
        }
        let ex = GetWindowLongPtrW(hwnd, GWL_EXSTYLE) as u32;
        if ex & (WS_EX_TOOLWINDOW | WS_EX_TRANSPARENT) != 0 || GetWindowTextLengthW(hwnd) == 0 {
            return 1;
        }
        let mut cloaked = 0u32;
        DwmGetWindowAttribute(hwnd, DWMWA_CLOAKED as u32, &mut cloaked as *mut _ as _, 4);
        if cloaked != 0 {
            return 1;
        }
        if let Some(r) = frame_bounds(hwnd) {
            out.push((hwnd as isize, r));
        }
        1
    }
    let mut windows: Vec<(isize, Rect)> = Vec::new();
    unsafe { EnumWindows(Some(each), &mut windows as *mut _ as LPARAM) };
    let mut tops = sim::visible_tops(&windows);
    // 최대화한 창처럼 화면 위쪽에 붙은 창에는 설 자리가 없다.
    tops.retain(|p| {
        let a = world.area((p.left + p.right) / 2.0, p.top);
        p.top > a.top + 60.0 && p.top < a.bottom - 10.0
    });
    tops
}
