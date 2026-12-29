//! 캐릭터의 움직임과 행동 규칙. Win32나 Tauri에 의존하지 않아 단위 테스트로 검증한다.
//! 좌표는 물리 픽셀이고, `x`, `y`는 캐릭터가 바닥/벽/천장과 닿는 기준점이다.

use crate::model::{Action, Behavior, Character, Facing};

/// 걷는 속도에 대한 벽과 천장에서의 속도 비율
const CLIMB_SPEED: f64 = 0.7;

#[derive(Debug, Clone, Copy, PartialEq)]
pub struct Rect {
    pub left: f64,
    pub top: f64,
    pub right: f64,
    pub bottom: f64,
}

impl Rect {
    fn contains(&self, x: f64, y: f64) -> bool {
        x >= self.left && x < self.right && y >= self.top && y <= self.bottom
    }
    fn distance2(&self, x: f64, y: f64) -> f64 {
        let dx = (self.left - x).max(x - self.right).max(0.0);
        let dy = (self.top - y).max(y - self.bottom).max(0.0);
        dx * dx + dy * dy
    }
}

/// 다른 프로그램 창의 윗변 중 가려지지 않은 구간
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct Platform {
    pub id: isize,
    pub left: f64,
    pub right: f64,
    pub top: f64,
    /// 창의 실제 왼쪽 좌표. 창이 움직인 거리를 계산할 때 쓴다.
    pub origin: f64,
}

#[derive(Debug, Clone, Default)]
pub struct World {
    /// 모니터별 작업 영역
    pub areas: Vec<Rect>,
    pub platforms: Vec<Platform>,
    pub cursor: (f64, f64),
}

impl World {
    pub fn area(&self, x: f64, y: f64) -> Rect {
        self.areas
            .iter()
            .copied()
            .min_by(|a, b| a.distance2(x, y).total_cmp(&b.distance2(x, y)))
            .unwrap_or(Rect {
                left: 0.0,
                top: 0.0,
                right: 1920.0,
                bottom: 1080.0,
            })
    }

    /// (x, y) 바로 옆에 이어지는 모니터가 있는지
    fn open_at(&self, x: f64, y: f64) -> bool {
        self.areas.iter().any(|a| a.contains(x, y - 1.0))
    }

    /// 창이 움직인 만큼 그 창의 윗변을 옮긴다. 움직였으면 true.
    pub fn move_platform(&mut self, id: isize, left: f64, top: f64) -> bool {
        let mut moved = false;
        for p in self.platforms.iter_mut().filter(|p| p.id == id) {
            let dx = left - p.origin;
            moved |= dx != 0.0 || top != p.top;
            p.left += dx;
            p.right += dx;
            p.origin = left;
            p.top = top;
        }
        moved
    }

    /// 그림이 화면 밖으로 나간 만큼 되돌릴 거리. 옆에 이어진 모니터로 걸치는 것은 그대로 둔다.
    pub fn push_inside(&self, r: Rect, x: f64, y: f64) -> (f64, f64) {
        let a = self.area(x, y);
        let cx = ((r.left + r.right) / 2.0).clamp(a.left, a.right - 1.0);
        let cy = ((r.top + r.bottom) / 2.0).clamp(a.top, a.bottom);
        let open = |x, y| self.areas.iter().any(|a| a.contains(x, y));
        let (mut dx, mut dy) = (0.0, 0.0);
        if r.right > a.right && !open(a.right + 1.0, cy) {
            dx = a.right - r.right;
        }
        if r.left + dx < a.left && !open(a.left - 1.0, cy) {
            dx = a.left - r.left;
        }
        if r.bottom > a.bottom && !open(cx, a.bottom + 1.0) {
            dy = a.bottom - r.bottom;
        }
        if r.top + dy < a.top && !open(cx, a.top - 1.0) {
            dy = a.top - r.top;
        }
        (dx, dy)
    }
}

/// 위에서 아래 순서(z-order)로 놓인 창들의 윗변에서 보이는 구간을 구한다.
pub fn visible_tops(windows: &[(isize, Rect)]) -> Vec<Platform> {
    const MIN_WIDTH: f64 = 40.0;
    let mut out = Vec::new();
    for (i, (id, w)) in windows.iter().enumerate() {
        let mut parts = vec![(w.left, w.right)];
        for (_, above) in &windows[..i] {
            if above.top <= w.top && above.bottom > w.top {
                parts = parts
                    .into_iter()
                    .flat_map(|(l, r)| [(l, r.min(above.left)), (l.max(above.right), r)])
                    .filter(|(l, r)| r > l)
                    .collect();
            }
        }
        out.extend(
            parts
                .into_iter()
                .filter(|(l, r)| r - l >= MIN_WIDTH)
                .map(|(left, right)| Platform {
                    id: *id,
                    left,
                    right,
                    top: w.top,
                    origin: w.left,
                }),
        );
    }
    out
}

pub struct Rng(u64);

impl Rng {
    pub fn new(seed: u64) -> Self {
        Self(seed | 1)
    }
    /// 0 이상 1 미만 (xorshift64*)
    pub fn unit(&mut self) -> f64 {
        self.0 ^= self.0 >> 12;
        self.0 ^= self.0 << 25;
        self.0 ^= self.0 >> 27;
        (self.0.wrapping_mul(0x2545_F491_4F6C_DD1D) >> 11) as f64 / (1u64 << 53) as f64
    }
    fn range(&mut self, lo: f64, hi: f64) -> f64 {
        lo + (hi - lo) * self.unit()
    }
}

#[derive(Debug, Clone, Copy, PartialEq)]
pub enum Support {
    Air,
    Floor,
    Window {
        id: isize,
        origin: f64,
    },
    /// 커서를 따라 공중에 떠 있다.
    Flying,
}

#[derive(Debug, Clone)]
pub struct Body {
    pub x: f64,
    pub y: f64,
    pub vx: f64,
    pub vy: f64,
    pub facing: Facing,
    pub action: Action,
    /// 현재 동작을 시작한 뒤 지난 시간
    pub anim_ms: f64,
    /// 현재 동작의 남은 시간(초)
    pub timer: f64,
    pub support: Support,
    pub half_width: f64,
    pub half_height: f64,
    /// 기준점에서 그림 한가운데까지의 세로 거리
    pub center_dy: f64,
    /// 화면 배율까지 곱한 최종 배율. 속도에도 적용한다.
    pub scale: f64,
    pub paused: bool,
    pub follow: bool,
    /// 공중에서 시킨 동작. 땅에 내려온 뒤 시작한다.
    queued: Option<Action>,
    greet_cooldown: f64,
}

fn sign(f: Facing) -> f64 {
    if f == Facing::Right {
        1.0
    } else {
        -1.0
    }
}

fn flip(f: Facing) -> Facing {
    if f == Facing::Right {
        Facing::Left
    } else {
        Facing::Right
    }
}

fn toward(from: f64, to: f64) -> Facing {
    if to >= from {
        Facing::Right
    } else {
        Facing::Left
    }
}

impl Body {
    pub fn new(x: f64, y: f64, follow: bool) -> Self {
        Self {
            x,
            y,
            vx: 0.0,
            vy: 0.0,
            facing: Facing::Right,
            action: Action::Fall,
            anim_ms: 0.0,
            timer: 0.0,
            support: Support::Air,
            half_width: 16.0,
            half_height: 16.0,
            center_dy: -16.0,
            scale: 1.0,
            paused: false,
            follow,
            queued: None,
            greet_cooldown: 0.0,
        }
    }

    pub fn set(&mut self, action: Action, seconds: f64) {
        if self.action != action {
            self.anim_ms = 0.0;
        }
        self.action = action;
        self.timer = seconds;
    }

    pub fn grounded(&self) -> bool {
        self.support != Support::Air
            && !matches!(
                self.action,
                Action::Drag | Action::Climb | Action::Ceiling | Action::Fall
            )
    }

    pub fn moving(&self) -> bool {
        !self.paused
            && matches!(
                self.action,
                Action::Walk | Action::Run | Action::Climb | Action::Ceiling | Action::Fall
            )
            || self.action == Action::Drag
    }

    pub fn fall(&mut self) {
        self.support = Support::Air;
        self.set(Action::Fall, 0.0);
    }

    pub fn grab(&mut self) {
        self.support = Support::Air;
        self.queued = None;
        self.vx = 0.0;
        self.vy = 0.0;
        self.set(Action::Drag, 0.0);
    }

    pub fn release(&mut self, vx: f64, vy: f64) {
        self.vx = vx.clamp(-4000.0, 4000.0);
        self.vy = vy.clamp(-4000.0, 4000.0);
        if vx.abs() > 50.0 {
            self.facing = toward(0.0, vx);
        }
        self.fall();
    }

    /// 메뉴에서 고른 동작을 시킨다.
    pub fn command(&mut self, action: Action, rng: &mut Rng) {
        self.paused = false;
        self.follow = false;
        if matches!(self.support, Support::Air | Support::Flying) {
            self.queued = Some(action);
            self.fall();
        } else {
            self.begin(action, rng);
        }
    }

    pub fn react(&mut self) {
        if self.grounded() {
            self.set(Action::React, 1.2);
            self.anim_ms = 0.0;
        }
    }

    fn begin(&mut self, action: Action, rng: &mut Rng) {
        let seconds = match action {
            Action::Walk => rng.range(2.0, 7.0),
            Action::Run => rng.range(1.0, 3.0),
            Action::Sit => rng.range(4.0, 10.0),
            Action::Sleep => rng.range(10.0, 30.0),
            Action::React => 1.2,
            Action::Shy | Action::Curious => rng.range(1.8, 2.6),
            Action::Laugh | Action::Scorn | Action::Notice | Action::Custom(_) => {
                rng.range(1.2, 2.0)
            }
            _ => rng.range(1.5, 4.0),
        };
        if matches!(action, Action::Walk | Action::Run) && rng.unit() < 0.5 {
            self.facing = flip(self.facing);
        }
        self.set(action, seconds);
    }

    fn decide(&mut self, c: &Character, rng: &mut Rng) {
        let w = &c.behavior.weights;
        let options = [
            (Action::Idle, w.idle),
            (Action::Walk, w.walk),
            (Action::Run, w.run),
            (Action::Sit, w.sit),
            (Action::Sleep, w.sleep),
        ];
        // 그림이 없는 동작은 고르지 않는다. 단, 대기는 언제나 가능하다.
        let usable = |a: &Action| *a == Action::Idle || c.animation(a).is_some();
        let total: f64 = options.iter().filter(|o| usable(&o.0)).map(|o| o.1).sum();
        let mut pick = rng.unit() * total;
        let mut chosen = Action::Idle;
        for (a, weight) in options.into_iter().filter(|o| usable(&o.0)) {
            if pick < weight {
                chosen = a;
                break;
            }
            pick -= weight;
        }
        self.begin(chosen, rng);
    }

    fn wants_climb(&self, c: &Character, rng: &mut Rng) -> bool {
        let w = &c.behavior.weights;
        c.animation(Action::Climb).is_some()
            && w.climb > 0.0
            && rng.unit() < w.climb / (w.climb + w.walk.max(0.1))
    }

    pub fn step(&mut self, c: &Character, world: &World, rng: &mut Rng, dt: f64) {
        self.greet_cooldown = (self.greet_cooldown - dt).max(0.0);
        if self.action == Action::Drag {
            self.anim_ms += dt * 1000.0;
            return;
        }
        if self.follow && !self.paused && self.support != Support::Flying {
            // 세게 던져진 채로 날기 시작해도 화면 밖으로 멀리 나가지 않게 한다.
            self.vx = self.vx.clamp(-400.0, 400.0);
            self.vy = self.vy.clamp(-400.0, 400.0);
            self.support = Support::Flying;
            self.queued = None;
        } else if !self.follow && self.support == Support::Flying {
            self.fall();
        }
        if self.paused && self.support != Support::Air {
            // 멈춰 있어도 딛고 있는 창이나 바닥은 따라간다.
            self.keep_support(world);
            return;
        }
        self.anim_ms += dt * 1000.0;
        self.timer -= dt;
        if self.support == Support::Flying {
            self.step_fly(c, world, dt);
            return;
        }
        match self.action {
            Action::Fall => self.step_fall(&c.behavior, world, dt),
            Action::Climb => self.step_climb(c, world, rng, dt),
            Action::Ceiling => self.step_ceiling(&c.behavior, world, rng, dt),
            _ => self.step_ground(c, world, rng, dt),
        }
    }

    /// 화면 안에 머물 수 있는 x의 범위. 모니터가 이어진 쪽은 막지 않는다.
    fn side_limits(&self, world: &World) -> (f64, f64) {
        let a = world.area(self.x, self.y);
        let lo = if world.open_at(a.left - 1.0, self.y) {
            f64::NEG_INFINITY
        } else {
            a.left + self.half_width
        };
        let hi = if world.open_at(a.right + 1.0, self.y) {
            f64::INFINITY
        } else {
            a.right - self.half_width
        };
        (lo, hi.max(lo))
    }

    /// 윗변에 섰을 때 머리가 화면 위로 잘리지 않는지
    fn has_room(&self, world: &World, top: f64) -> bool {
        let a = world.area(self.x, top);
        top - self.half_height * 2.0 >= a.top || world.open_at(self.x, a.top)
    }

    /// 딛고 있는 면에 맞춰 위치를 옮긴다. 면이 사라졌으면 떨어지고 false를 돌려준다.
    fn keep_support(&mut self, world: &World) -> bool {
        match self.support {
            Support::Air => return matches!(self.action, Action::Climb | Action::Ceiling),
            Support::Flying => {}
            Support::Floor => {
                let area = world.area(self.x, self.y);
                if area.bottom > self.y + 2.0 {
                    self.fall();
                    return false;
                }
                self.y = area.bottom;
            }
            Support::Window { id, origin } => {
                let Some(any) = world.platforms.iter().find(|p| p.id == id) else {
                    self.fall();
                    return false;
                };
                self.x += any.origin - origin;
                // 창이 화면 밖으로 나가도 캐릭터는 창 위를 미끄러지며 화면 안에 남는다.
                let (lo, hi) = self.side_limits(world);
                self.x = self.x.clamp(lo, hi);
                let x = self.x;
                match world
                    .platforms
                    .iter()
                    .find(|p| p.id == id && x >= p.left && x <= p.right)
                {
                    Some(p) if self.has_room(world, p.top) => {
                        self.y = p.top;
                        self.support = Support::Window {
                            id,
                            origin: p.origin,
                        };
                    }
                    _ => {
                        self.fall();
                        return false;
                    }
                }
            }
        }
        true
    }

    /// 커서 옆까지 날아가 떠 있는다.
    fn step_fly(&mut self, c: &Character, world: &World, dt: f64) {
        let (cx, cy) = world.cursor;
        let area = world.area(cx, cy);
        // 커서가 화면 끝이나 작업 표시줄에 있어도 캐릭터는 화면 안에 머문다.
        let within = |v: f64, lo: f64, hi: f64| v.max(lo).min(hi.max(lo));
        let tx = within(
            cx,
            area.left + self.half_width,
            area.right - self.half_width,
        );
        let ty = within(
            cy,
            area.top + self.half_height,
            area.bottom + self.center_dy,
        );
        let (dx, dy) = (tx - self.x, ty - (self.y + self.center_dy));
        let distance = dx.hypot(dy);

        let reacting = (self.action == Action::React || self.action.is_interaction())
            && self.timer > 0.0;
        // 커서를 가리지 않을 만큼 떨어져 멈추고, 경계에서 떨리지 않게 여유를 둔다.
        let near = self.half_width.max(self.half_height) + 30.0;
        let limit = if self.action == Action::Idle {
            near + 40.0
        } else {
            near
        };
        let mut speed = 0.0;
        if !reacting {
            if distance <= limit {
                self.set(Action::Idle, 1.0);
            } else {
                let far = distance > 500.0 && c.animation(Action::Run).is_some();
                self.set(if far { Action::Run } else { Action::Walk }, 1.0);
                speed = c.behavior.speed * self.scale * if far { 2.2 } else { 1.0 };
                if dx.abs() > 20.0 {
                    self.facing = toward(0.0, dx);
                }
            }
        }
        // 방향을 갑자기 꺾지 않고 부드럽게 휘어 난다.
        let ease = (dt * 5.0).min(1.0);
        let unit = distance.max(1.0);
        self.vx += (dx / unit * speed - self.vx) * ease;
        self.vy += (dy / unit * speed - self.vy) * ease;
        self.x += self.vx * dt;
        self.y += self.vy * dt;
    }

    fn step_ground(&mut self, c: &Character, world: &World, rng: &mut Rng, dt: f64) {
        if !self.keep_support(world) {
            return;
        }
        let busy = (matches!(self.action, Action::React | Action::Land)
            || self.action.is_interaction())
            && self.timer > 0.0;
        if let Some(action) = self.queued.take_if(|_| !busy) {
            self.begin(action, rng);
        } else if self.timer <= 0.0 {
            self.decide(c, rng);
        }
        let speed = match self.action {
            Action::Walk => c.behavior.speed,
            Action::Run => c.behavior.speed * 2.2,
            _ => return,
        } * self.scale;
        self.x += sign(self.facing) * speed * dt;

        if let Support::Window { id, .. } = self.support {
            let (lo, hi) = self.side_limits(world);
            if self.x < lo || self.x > hi {
                self.x = self.x.clamp(lo, hi);
                self.facing = flip(self.facing);
            }
            let x = self.x;
            if !world
                .platforms
                .iter()
                .any(|p| p.id == id && x >= p.left && x <= p.right)
            {
                self.vx = sign(self.facing) * speed;
                self.vy = 0.0;
                self.fall();
            }
            return;
        }
        let area = world.area(self.x - sign(self.facing) * speed * dt, self.y);
        let (edge, limit) = match self.facing {
            Facing::Right => (area.right + 1.0, area.right - self.half_width),
            Facing::Left => (area.left - 1.0, area.left + self.half_width),
        };
        let beyond = (self.x - limit) * sign(self.facing) > 0.0;
        if beyond && !world.open_at(edge, self.y) {
            self.x = limit;
            if self.wants_climb(c, rng) {
                self.x = if self.facing == Facing::Right {
                    area.right
                } else {
                    area.left
                };
                self.support = Support::Air;
                // 화면 크기와 속도가 달라도 천장까지 가는 일과 도중에 떨어지는 일이 모두 생기게 한다.
                let climb_speed = (c.behavior.speed * CLIMB_SPEED * self.scale).max(1.0);
                let to_top = (area.bottom - area.top) / climb_speed;
                self.set(Action::Climb, to_top * rng.range(0.3, 1.7));
            } else {
                self.facing = flip(self.facing);
            }
        }
    }

    fn step_climb(&mut self, c: &Character, world: &World, rng: &mut Rng, dt: f64) {
        let area = world.area(self.x, self.y);
        self.y -= c.behavior.speed * CLIMB_SPEED * self.scale * dt;
        if self.y <= area.top {
            self.y = area.top;
            if c.animation(Action::Ceiling).is_some() {
                self.facing = flip(self.facing);
                self.x += sign(self.facing) * self.half_width;
                self.set(Action::Ceiling, rng.range(3.0, 12.0));
                return;
            }
            self.timer = 0.0;
        }
        if self.timer <= 0.0 {
            self.facing = flip(self.facing);
            self.vx = sign(self.facing) * 120.0;
            self.vy = 0.0;
            self.x += sign(self.facing) * self.half_width;
            self.fall();
        }
    }

    fn step_ceiling(&mut self, b: &Behavior, world: &World, rng: &mut Rng, dt: f64) {
        let area = world.area(self.x, self.y);
        self.x += sign(self.facing) * b.speed * CLIMB_SPEED * self.scale * dt;
        let (lo, hi) = (area.left + self.half_width, area.right - self.half_width);
        if self.x < lo || self.x > hi {
            self.x = self.x.clamp(lo.min(hi), hi.max(lo));
            self.facing = flip(self.facing);
        }
        if self.timer <= 0.0 {
            self.vx = 0.0;
            self.vy = 0.0;
            if rng.unit() < 0.3 {
                self.facing = flip(self.facing);
            }
            self.fall();
        }
    }

    fn step_fall(&mut self, b: &Behavior, world: &World, dt: f64) {
        let area = world.area(self.x, self.y);
        let old_y = self.y;
        self.vy = (self.vy + b.gravity * dt).min(4000.0);
        self.vx *= 1.0 - (0.6 * dt).min(1.0);
        self.x += self.vx * dt;
        self.y += self.vy * dt;

        let (lo, hi) = (area.left + self.half_width, area.right - self.half_width);
        if self.x < lo && !world.open_at(area.left - 1.0, self.y) {
            self.x = lo;
            self.vx = self.vx.abs() * 0.4;
        } else if self.x > hi && !world.open_at(area.right + 1.0, self.y) {
            self.x = hi;
            self.vx = -self.vx.abs() * 0.4;
        }

        // 위로 던져도 머리가 화면 위로 나가지 않고 바로 떨어진다.
        if self.vy < 0.0 && !self.has_room(world, self.y) {
            self.y = old_y.min(world.area(self.x, old_y).top + self.half_height * 2.0);
            self.vy = 0.0;
        }

        let area = world.area(self.x, old_y);
        let mut landing = (self.y >= area.bottom).then_some((area.bottom, Support::Floor));
        for p in &world.platforms {
            let hit =
                self.x >= p.left && self.x <= p.right && old_y <= p.top + 1.0 && self.y >= p.top;
            if hit && self.has_room(world, p.top) && landing.is_none_or(|(y, _)| p.top < y) {
                landing = Some((
                    p.top,
                    Support::Window {
                        id: p.id,
                        origin: p.origin,
                    },
                ));
            }
        }
        if let Some((y, support)) = landing {
            let hard = self.vy > 500.0;
            self.y = y;
            self.support = support;
            self.vx = 0.0;
            self.vy = 0.0;
            self.set(
                if hard { Action::Land } else { Action::Idle },
                if hard { 0.3 } else { 1.0 },
            );
        }
    }
}

/// 두 캐릭터가 만나면 마주 보고 인사한다.
pub fn greet(a: &mut Body, b: &mut Body) -> bool {
    let free = |p: &Body| {
        p.grounded()
            && !p.paused
            && !p.follow
            && p.greet_cooldown <= 0.0
            && matches!(p.action, Action::Idle | Action::Walk | Action::Run)
    };
    let close = (a.x - b.x).abs() < a.half_width + b.half_width && (a.y - b.y).abs() < 10.0;
    if !(close && free(a) && free(b)) {
        return false;
    }
    a.facing = toward(a.x, b.x);
    b.facing = flip(a.facing);
    for p in [a, b] {
        p.set(Action::React, 1.8);
        p.greet_cooldown = 25.0;
    }
    true
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::{builtin, store::Store};

    const DT: f64 = 1.0 / 60.0;

    fn world() -> World {
        World {
            areas: vec![Rect {
                left: 0.0,
                top: 0.0,
                right: 1000.0,
                bottom: 800.0,
            }],
            ..Default::default()
        }
    }
    /// 마스코트의 성격과 상관없이 기본 행동 설정으로 규칙을 검사한다.
    fn sample() -> Character {
        let mut c = builtin::create(&Store::memory()).unwrap();
        c.behavior = Behavior::default();
        c
    }
    fn run(b: &mut Body, c: &Character, w: &World, seconds: f64) {
        let mut rng = Rng::new(7);
        for _ in 0..(seconds / DT) as usize {
            b.step(c, w, &mut rng, DT);
        }
    }

    #[test]
    fn falls_to_floor() {
        let (c, w) = (sample(), world());
        let mut b = Body::new(500.0, 0.0, false);
        run(&mut b, &c, &w, 1.2);
        assert_eq!((b.y, b.support), (800.0, Support::Floor));
    }

    #[test]
    fn stays_on_screen_for_a_long_time_and_uses_every_action() {
        let (c, w) = (sample(), world());
        let mut seen = std::collections::HashSet::new();
        for seed in 1..=8 {
            let mut rng = Rng::new(seed * 7919);
            let mut b = Body::new(500.0, 100.0, false);
            for _ in 0..60 * 60 * 10 {
                b.step(&c, &w, &mut rng, DT);
                seen.insert(b.action.clone());
                assert!(
                    (0.0..=1000.0).contains(&b.x) && (0.0..=800.0).contains(&b.y),
                    "{b:?}"
                );
            }
        }
        for a in [
            Action::Idle,
            Action::Walk,
            Action::Run,
            Action::Sit,
            Action::Sleep,
            Action::Climb,
            Action::Ceiling,
            Action::Fall,
            Action::Land,
        ] {
            assert!(seen.contains(&a), "{a:?} 동작이 나오지 않았다");
        }
    }

    #[test]
    fn missing_animations_and_zero_weights_are_safe() {
        let (mut c, w) = (sample(), world());
        c.animations.retain(|a| a.action == Action::Idle);
        c.behavior.weights = crate::model::Weights {
            idle: 0.0,
            walk: 0.0,
            run: 0.0,
            sit: 0.0,
            sleep: 0.0,
            climb: 0.0,
        };
        let mut b = Body::new(500.0, 800.0, false);
        run(&mut b, &c, &w, 30.0);
        assert_eq!(b.action, Action::Idle);
    }

    #[test]
    fn rides_window_then_falls_when_it_closes() {
        let (c, mut w) = (sample(), world());
        w.platforms = vec![Platform {
            id: 1,
            left: 300.0,
            right: 700.0,
            top: 400.0,
            origin: 300.0,
        }];
        let mut b = Body::new(500.0, 100.0, false);
        run(&mut b, &c, &w, 1.0);
        assert_eq!(b.y, 400.0);
        b.set(Action::Sit, 99.0);
        let x = b.x;
        w.platforms = vec![Platform {
            id: 1,
            left: 350.0,
            right: 750.0,
            top: 380.0,
            origin: 350.0,
        }];
        run(&mut b, &c, &w, 0.1);
        assert_eq!((b.x, b.y), (x + 50.0, 380.0));
        w.platforms.clear();
        run(&mut b, &c, &w, 2.0);
        assert_eq!(b.y, 800.0);
    }

    fn ledge(left: f64, top: f64) -> Platform {
        Platform {
            id: 1,
            left,
            right: left + 400.0,
            top,
            origin: left,
        }
    }

    #[test]
    fn follows_window_every_step_and_stays_on_screen() {
        let (c, mut w) = (sample(), world());
        w.platforms = vec![ledge(300.0, 400.0)];
        let mut b = Body::new(500.0, 390.0, false);
        run(&mut b, &c, &w, 0.5);
        b.set(Action::Sit, 99.0);
        let gap = b.x - 300.0;
        let mut rng = Rng::new(5);
        for i in 1..=60 {
            assert!(w.move_platform(1, 300.0 + i as f64 * 3.0, 400.0 - i as f64));
            b.step(&c, &w, &mut rng, DT);
            assert_eq!((b.x, b.y), (300.0 + i as f64 * 3.0 + gap, 400.0 - i as f64));
        }
        assert!(!w.move_platform(1, 480.0, 340.0));

        // 창이 오른쪽으로 나가면 화면 끝에 남고, 창을 놓치면 떨어진다.
        w.move_platform(1, 900.0, 340.0);
        b.step(&c, &w, &mut rng, DT);
        assert_eq!((b.x, b.y), (1000.0 - b.half_width, 340.0));
        w.move_platform(1, 990.0, 340.0);
        run(&mut b, &c, &w, 2.0);
        assert_eq!(b.y, 800.0);
        assert!(b.x <= 1000.0 - b.half_width);
    }

    #[test]
    fn walks_and_flies_off_nowhere() {
        let (c, mut w) = (sample(), world());
        // 화면 밖까지 걸친 창 위를 오래 걸어도 나가지 않는다.
        w.platforms = vec![Platform {
            right: 1500.0,
            ..ledge(-500.0, 400.0)
        }];
        let mut rng = Rng::new(11);
        let mut b = Body::new(500.0, 390.0, false);
        for _ in 0..60 * 60 * 5 {
            b.step(&c, &w, &mut rng, DT);
            assert!((16.0..=984.0).contains(&b.x), "{b:?}");
        }
        assert_eq!(b.y, 400.0);
        // 머리가 잘릴 만큼 높은 창에는 서지 못한다.
        w.move_platform(1, -500.0, 20.0);
        run(&mut b, &c, &w, 2.0);
        assert_eq!(b.y, 800.0);
        // 위로 세게 던져도 화면 안에 머문다.
        w.platforms.clear();
        b.grab();
        b.release(3000.0, -4000.0);
        for _ in 0..180 {
            b.step(&c, &w, &mut rng, DT);
            assert!((32.0..=800.0).contains(&b.y), "{b:?}");
            assert!((16.0..=1000.0).contains(&b.x), "{b:?}");
        }
    }

    #[test]
    fn pushes_picture_inside_except_toward_next_monitor() {
        let mut w = world();
        let r = |left, top| Rect {
            left,
            top,
            right: left + 100.0,
            bottom: top + 100.0,
        };
        assert_eq!(
            w.push_inside(r(950.0, 750.0), 1000.0, 800.0),
            (-50.0, -50.0)
        );
        assert_eq!(w.push_inside(r(-30.0, -20.0), 0.0, 0.0), (30.0, 20.0));
        assert_eq!(w.push_inside(r(100.0, 100.0), 150.0, 200.0), (0.0, 0.0));
        w.areas.push(Rect {
            left: 1000.0,
            top: 0.0,
            right: 2000.0,
            bottom: 800.0,
        });
        assert_eq!(w.push_inside(r(950.0, 100.0), 990.0, 200.0), (0.0, 0.0));
    }

    #[test]
    fn crosses_to_adjacent_monitor() {
        let (mut c, mut w) = (sample(), world());
        c.animations.retain(|a| a.action != Action::Climb);
        w.areas.push(Rect {
            left: 1000.0,
            top: 0.0,
            right: 2000.0,
            bottom: 900.0,
        });
        let mut b = Body::new(960.0, 800.0, false);
        b.support = Support::Floor;
        b.set(Action::Walk, 3.0);
        run(&mut b, &c, &w, 2.5);
        assert!(b.x > 1000.0, "{b:?}");
        assert_eq!(b.y, 900.0, "더 낮은 모니터 바닥으로 떨어진다");
    }

    #[test]
    fn follows_cursor() {
        let (c, mut w) = (sample(), world());
        w.cursor = (800.0, 300.0);
        let mut b = Body::new(100.0, 800.0, true);
        run(&mut b, &c, &w, 20.0);
        let gap = |b: &Body, x: f64, y: f64| (b.x - x).hypot(b.y + b.center_dy - y);
        assert!(
            gap(&b, 800.0, 300.0) < 100.0,
            "공중에 있는 커서까지 간다 {b:?}"
        );
        assert_eq!(b.action, Action::Idle);
        assert_eq!(b.support, Support::Flying);

        b.react();
        assert_eq!(b.action, Action::React, "떠 있을 때도 클릭에 반응한다");

        let at = (b.x, b.y);
        b.paused = true;
        w.cursor = (100.0, 100.0);
        run(&mut b, &c, &w, 2.0);
        assert_eq!((b.x, b.y), at, "멈추면 그 자리에 떠 있는다");

        b.paused = false;
        b.follow = false;
        run(&mut b, &c, &w, 1.5);
        assert_eq!(b.y, 800.0, "따라오기를 끄면 내려온다");
    }

    #[test]
    fn flying_stays_on_screen_and_crosses_monitors() {
        let (c, mut w) = (sample(), world());
        let mut b = Body::new(500.0, 400.0, true);
        for cursor in [(999.0, 840.0), (0.0, 0.0), (0.0, 840.0), (999.0, 0.0)] {
            w.cursor = cursor;
            for _ in 0..20 {
                run(&mut b, &c, &w, 1.0);
                assert!(
                    (0.0..=1000.0).contains(&b.x) && (0.0..=800.0).contains(&b.y),
                    "{b:?}"
                );
            }
        }
        w.areas.push(Rect {
            left: 0.0,
            top: 800.0,
            right: 1000.0,
            bottom: 1600.0,
        });
        w.cursor = (500.0, 1300.0);
        run(&mut b, &c, &w, 20.0);
        assert!(b.y > 1100.0, "아래쪽 모니터로도 넘어간다 {b:?}");
    }

    #[test]
    fn command_while_flying_starts_after_landing() {
        let (c, mut w) = (sample(), world());
        w.cursor = (500.0, 200.0);
        let mut b = Body::new(500.0, 400.0, true);
        run(&mut b, &c, &w, 5.0);
        b.command(Action::Sit, &mut Rng::new(3));
        run(&mut b, &c, &w, 2.5);
        assert_eq!((b.y, b.action), (800.0, Action::Sit));
    }

    #[test]
    fn greets_once() {
        let mk = |x| {
            let mut b = Body::new(x, 800.0, false);
            b.support = Support::Floor;
            b.set(Action::Idle, 1.0);
            b
        };
        let (mut a, mut b) = (mk(100.0), mk(110.0));
        assert!(greet(&mut a, &mut b));
        assert_eq!((a.facing, b.facing), (Facing::Right, Facing::Left));
        a.set(Action::Idle, 1.0);
        b.set(Action::Idle, 1.0);
        assert!(
            !greet(&mut a, &mut b),
            "쿨다운 동안에는 다시 인사하지 않는다"
        );
    }

    #[test]
    fn menu_interactions_play_once_and_are_not_chosen_alone() {
        let (c, w) = (sample(), world());
        let others = [
            Action::Shy,
            Action::Laugh,
            Action::Scorn,
            Action::Curious,
            Action::Notice,
        ];
        for action in others.clone() {
            let mut b = Body::new(500.0, 800.0, false);
            b.support = Support::Floor;
            b.set(Action::Idle, 1.0);
            b.command(action.clone(), &mut Rng::new(3));
            assert_eq!(b.action, action);
            run(&mut b, &c, &w, 0.6);
            assert_eq!(b.action, action, "시키지 않으면 끝나기 전에 바뀌지 않는다");
            run(&mut b, &c, &w, 5.0);
            assert!(!others.contains(&b.action), "끝나면 다른 행동으로 돌아간다");
            assert!(matches!(b.action, Action::Idle | Action::Walk | Action::Run | Action::Sit | Action::Sleep));
        }
        // 스스로 고르는 동작 목록에는 들어가지 않는다.
        let mut seen = std::collections::HashSet::new();
        for seed in 1..=4 {
            let mut rng = Rng::new(seed * 7919);
            let mut b = Body::new(500.0, 800.0, false);
            b.support = Support::Floor;
            for _ in 0..60 * 60 * 5 {
                b.step(&c, &w, &mut rng, DT);
                seen.insert(b.action.clone());
            }
        }
        for action in others {
            assert!(!seen.contains(&action), "{action:?}은 스스로 하지 않는다");
        }
    }

    #[test]
    fn custom_actions_play_once_when_commanded_only() {
        let (mut c, w) = (sample(), world());
        let dance = Action::Custom("춤추기".into());
        let mut anim = c
            .animation(Action::Laugh)
            .expect("기본 마스코트에는 웃음 동작이 있다")
            .clone();
        anim.action = dance.clone();
        c.animations.push(anim);
        c.normalize().unwrap();

        let mut b = Body::new(500.0, 800.0, false);
        b.support = Support::Floor;
        b.set(Action::Idle, 1.0);
        b.command(dance.clone(), &mut Rng::new(3));
        assert_eq!(b.action, dance);
        run(&mut b, &c, &w, 0.5);
        assert_eq!(b.action, dance, "명령한 사용자 동작을 유지한다");
        run(&mut b, &c, &w, 5.0);
        assert_ne!(b.action, dance, "한 번 재생한 뒤 다른 행동으로 돌아간다");

        // 사용자 동작은 스스로 고르지 않는다. 그림이 있는 다른 동작도 함께 둔다.
        let mut seen = std::collections::HashSet::new();
        for seed in 1..=4 {
            let mut rng = Rng::new(seed * 7919);
            let mut b = Body::new(500.0, 800.0, false);
            b.support = Support::Floor;
            for _ in 0..60 * 60 * 3 {
                b.step(&c, &w, &mut rng, DT);
                seen.insert(b.action.clone());
            }
        }
        assert!(!seen.contains(&dance), "사용자 동작은 스스로 하지 않는다");
    }

    #[test]
    fn custom_action_names_are_validated() {
        let mut c = sample();
        assert!(Action::parse("  춤추기  ").is_some());
        assert_eq!(
            Action::parse("Walk"),
            None,
            "기본 동작 이름은 대소문자가 달라도 쓸 수 없다"
        );
        assert_eq!(Action::parse(""), None);
        assert_eq!(Action::parse("가".repeat(25).as_str()), None);
        assert_eq!(Action::parse("줄\n바꿈"), None);

        let mut dance = c.animation(Action::Laugh).unwrap().clone();
        dance.action = Action::Custom("춤추기".into());
        c.animations.push(dance.clone());
        assert!(c.clone().normalize().is_ok());
        let mut baseline = sample();
        baseline.animations.push(dance.clone());
        baseline.animations.push(dance);
        assert!(
            baseline.normalize().is_err(),
            "같은 사용자 동작이 두 번 있으면 거부한다"
        );
        let mut clash = sample();
        let mut laugh = clash.animation(Action::Laugh).unwrap().clone();
        laugh.action = Action::Custom(" Laugh ".into());
        clash.animations.push(laugh);
        assert!(clash.normalize().is_err(), "대소문자만 다른 기본 동작과 겹치면 거부한다");
    }

    #[test]
    fn covered_window_edges_are_not_platforms() {
        let r = |l, t, rt, b| Rect {
            left: l,
            top: t,
            right: rt,
            bottom: b,
        };
        let tops = visible_tops(&[
            (1, r(200.0, 0.0, 400.0, 500.0)),
            (2, r(100.0, 100.0, 600.0, 700.0)),
        ]);
        let of2: Vec<_> = tops
            .iter()
            .filter(|p| p.id == 2)
            .map(|p| (p.left, p.right))
            .collect();
        assert_eq!(of2, vec![(100.0, 200.0), (400.0, 600.0)]);
    }
}
