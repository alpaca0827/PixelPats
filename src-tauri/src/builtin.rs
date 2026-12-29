//! 처음 실행할 때 넣어 주는 기본 캐릭터이자 마스코트 "푸른 나비". 외부 그림 없이 코드로 그린다.
//! 앱 아이콘도 이 그림에서 만든다 (`npm run icon`).

use crate::error::Result;
use crate::model::*;
use crate::store::Store;
use image::{Rgba, RgbaImage};
use std::io::Cursor;

const SIZE: u32 = 128;
/// 날개가 모이는 빛나는 중심. 원본 그림처럼 몸통과 더듬이는 그리지 않는다.
const ROOT: (f64, f64) = (72.0, 108.0);

const fn rgb(r: u8, g: u8, b: u8) -> Rgba<u8> {
    Rgba([r, g, b, 255])
}
/// 날개 색. 중심에서 끝으로 갈수록 뒤쪽 색을 쓴다.
const FLAME: [Rgba<u8>; 9] = [
    rgb(246, 254, 255),
    rgb(186, 242, 255),
    rgb(104, 218, 255),
    rgb(52, 178, 250),
    rgb(36, 134, 238),
    rgb(38, 96, 216),
    rgb(42, 68, 182),
    rgb(42, 48, 138),
    rgb(36, 36, 92),
];
const GOLD: [Rgba<u8>; 5] = [
    rgb(255, 252, 232),
    rgb(255, 236, 176),
    rgb(255, 212, 116),
    rgb(252, 180, 76),
    rgb(236, 142, 64),
];
/// 반응할 때만 쓰는 색. scripts/smoke.ps1이 이 색으로 반응을 확인한다.
const JOY: Rgba<u8> = rgb(255, 236, 140);

/// 불꽃처럼 휘어지는 날개깃 하나. 각도는 도 단위이고 90이 위쪽이다.
struct Plume {
    angle: f64,
    curve: f64,
    length: f64,
    width: f64,
    /// 색을 끝 쪽(양수)이나 중심 쪽(음수)으로 민다.
    tone: f64,
    /// 그리기 시작하는 지점. 중심에서 떨어진 조각을 만들 때 쓴다.
    from: f64,
}

const fn plume(angle: f64, curve: f64, length: f64, width: f64, tone: f64) -> Plume {
    Plume {
        angle,
        curve,
        length,
        width,
        tone,
        from: 0.0,
    }
}
const fn shard(angle: f64, curve: f64, length: f64, width: f64, from: f64) -> Plume {
    Plume {
        angle,
        curve,
        length,
        width,
        tone: 0.0,
        from,
    }
}

/// 뒤쪽 날개: 어둡고 반투명하며 끝이 길게 흩어진다.
const BACK_WING: [Plume; 7] = [
    plume(147.0, -14.0, 84.0, 2.6, 0.34),
    plume(126.0, -10.0, 70.0, 9.0, 0.30),
    plume(110.0, -4.0, 80.0, 12.0, 0.26),
    plume(92.0, 13.0, 100.0, 8.0, 0.24),
    plume(76.0, -12.0, 96.0, 8.0, 0.24),
    plume(62.0, 2.0, 80.0, 8.5, 0.22),
    plume(46.0, 10.0, 58.0, 6.0, 0.20),
];
/// 앞쪽 날개: 밝은 하늘색에서 파랑으로 번진다.
const FRONT_WING: [Plume; 7] = [
    plume(186.0, -12.0, 72.0, 5.5, -0.16),
    plume(170.0, -12.0, 60.0, 8.0, -0.12),
    plume(150.0, -8.0, 52.0, 8.0, 0.0),
    plume(128.0, -4.0, 50.0, 8.5, 0.06),
    plume(104.0, -10.0, 66.0, 9.5, 0.08),
    plume(78.0, 6.0, 72.0, 10.0, 0.04),
    plume(54.0, 8.0, 52.0, 7.0, 0.02),
];
/// 중심에서 튀어 나가는 금빛 조각
const SHARDS: [Plume; 8] = [
    shard(82.0, 6.0, 50.0, 2.6, 0.34),
    shard(66.0, -8.0, 30.0, 2.0, 0.15),
    shard(48.0, 10.0, 43.0, 2.3, 0.36),
    shard(104.0, -6.0, 27.0, 1.8, 0.15),
    shard(126.0, 4.0, 34.0, 2.2, 0.30),
    shard(148.0, -6.0, 25.0, 1.8, 0.15),
    shard(166.0, -4.0, 35.0, 2.2, 0.36),
    shard(184.0, -4.0, 27.0, 1.8, 0.2),
];

#[derive(Clone, Copy)]
struct Pose {
    /// 날개를 든 정도. 1은 위로 활짝, 0은 수평, 음수는 아래로 내린 상태.
    lift: f64,
    /// 날개의 앞뒤 폭. 접으면 작아진다.
    spread: f64,
    dy: i32,
    asleep: bool,
    /// 불꽃이 일렁이는 위상 (0 이상 1 미만, 한 바퀴 돌면 처음과 같다)
    phase: f64,
    joy: bool,
}

const BASE: Pose = Pose {
    lift: 1.0,
    spread: 1.0,
    dy: 0,
    asleep: false,
    phase: 0.0,
    joy: false,
};

fn put(img: &mut RgbaImage, x: f64, y: f64, c: Rgba<u8>) {
    let (x, y) = (x.floor(), y.floor());
    if x >= 0.0 && y >= 0.0 && x < SIZE as f64 && y < SIZE as f64 {
        img.put_pixel(x as u32, y as u32, c);
    }
}

fn hash(x: i64, y: i64) -> f64 {
    let mut h = (x.wrapping_mul(374_761_393) ^ y.wrapping_mul(668_265_263)) as u32;
    h = (h ^ (h >> 13)).wrapping_mul(1_274_126_177);
    (h ^ (h >> 16)) as f64 / u32::MAX as f64
}

/// 부드럽게 이어지는 값 잡음 (0~1)
fn noise(x: f64, y: f64) -> f64 {
    let (ix, iy) = (x.floor(), y.floor());
    let ease = |t: f64| t * t * (3.0 - 2.0 * t);
    let (fx, fy) = (ease(x - ix), ease(y - iy));
    let (ix, iy) = (ix as i64, iy as i64);
    let row = |j| hash(ix, j) * (1.0 - fx) + hash(ix + 1, j) * fx;
    row(iy) * (1.0 - fy) + row(iy + 1) * fy
}

/// 색 사이를 도트로 섞기 위한 4×4 순서 디더링 (-0.5~0.5)
fn dither(x: u32, y: u32) -> f64 {
    const BAYER: [u8; 16] = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
    BAYER[(y % 4 * 4 + x % 4) as usize] as f64 / 16.0 - 0.47
}

fn blend(img: &mut RgbaImage, x: u32, y: u32, c: Rgba<u8>, alpha: f64) {
    let old = *img.get_pixel(x, y);
    let base = old[3] as f64 / 255.0;
    let out = alpha + base * (1.0 - alpha);
    let mix = |i: usize| {
        ((c[i] as f64 * alpha + old[i] as f64 * base * (1.0 - alpha)) / out).round() as u8
    };
    img.put_pixel(
        x,
        y,
        Rgba([mix(0), mix(1), mix(2), (out * 255.0).round() as u8]),
    );
}

fn draw_plume(img: &mut RgbaImage, p: &Plume, pose: Pose, colors: &[Rgba<u8>], back: bool) {
    let sway = (pose.phase * std::f64::consts::TAU + p.angle * 0.05).sin();
    let lift = if pose.lift.abs() < 0.06 {
        0.06
    } else {
        pose.lift
    };
    for y in 0..SIZE {
        for x in 0..SIZE {
            // 날갯짓으로 눌린 좌표를 펼친 날개의 좌표로 되돌린다.
            let dx = (x as f64 + 0.5 - ROOT.0) / pose.spread;
            let dy = -(y as f64 + 0.5 - ROOT.1 - pose.dy as f64) / lift;
            let r = dx.hypot(dy);
            let t = r / p.length;
            if t >= 1.0 || t < p.from {
                continue;
            }
            let mut turn = dy.atan2(dx).to_degrees() - (p.angle + (p.curve + sway * 5.0) * t);
            turn = (turn + 540.0).rem_euclid(360.0) - 180.0;
            let side = r * turn.to_radians();
            if side.abs() > p.width * 2.0 + 1.0 {
                continue;
            }
            // 가장자리는 결을 따라 갈라지고, 끝으로 갈수록 더 거칠게 흩어진다.
            let s = (t - p.from) / (1.0 - p.from);
            let grain = noise(r * 0.16 - sway * 0.4, side * 0.22 + p.angle) - 0.5;
            let fine = noise(r * 0.45 + p.angle, side * 0.5) - 0.5;
            let shape = (std::f64::consts::PI * s.powf(0.72)).sin().max(0.0);
            let half = p.width * shape * (1.0 + 1.1 * grain) + p.width * fine * 0.7 * s;
            let edge = half - side.abs();
            if edge < 0.0 || (s > 0.78 && fine + 0.5 < (s - 0.78) * 2.4) {
                continue;
            }
            let rim = 1.0 - (edge / p.width).min(1.0);
            let tone = t * 0.80 + rim * 0.13 + grain * 0.16 + p.tone;
            let level = tone * colors.len() as f64 + dither(x, y) * 0.8;
            let color = colors[(level.max(0.0) as usize).min(colors.len() - 1)];
            // 뒷날개와 날개 끝은 뒤가 비친다.
            let fade: f64 = if back { 0.86 } else { 1.0 };
            let alpha = if s > 0.85 {
                fade * 0.62
            } else if s > 0.68 {
                fade * 0.84
            } else {
                fade
            };
            blend(img, x, y, color, alpha);
        }
    }
}

fn draw(pose: Pose) -> RgbaImage {
    let mut img = RgbaImage::new(SIZE, SIZE);
    for p in &BACK_WING {
        draw_plume(&mut img, p, pose, &FLAME, true);
    }
    for p in &FRONT_WING {
        draw_plume(&mut img, p, pose, &FLAME, false);
    }
    for p in &SHARDS {
        draw_plume(&mut img, p, pose, &GOLD, false);
    }
    // 하얗게 타오르는 중심
    let (cx, cy) = (ROOT.0, ROOT.1 + pose.dy as f64);
    for y in -7..=7 {
        for x in -9..=9 {
            let (fx, fy) = (x as f64, y as f64);
            let d = (fx / 1.3).hypot(fy) + noise(fx * 0.6 + 9.0, fy * 0.6 + pose.phase * 3.0) * 4.0;
            if d < 5.0 {
                put(
                    &mut img,
                    cx + fx,
                    cy + fy,
                    if d < 3.8 { FLAME[0] } else { FLAME[1] },
                );
            }
        }
    }
    // 흩날리는 불티. 위로 떠오르며 사라진다.
    if !pose.asleep {
        for i in 0..16_i64 {
            let seed = |k| hash(i * 7 + k, 91);
            let age = (seed(3) + pose.phase).fract();
            let a = (40.0 + 150.0 * seed(1)).to_radians();
            let r = 34.0 + 48.0 * seed(2);
            let (sx, sy) = (
                cx + a.cos() * r,
                cy - a.sin() * r * (0.4 + 0.6 * pose.lift.abs()) - age * 9.0,
            );
            if age < 0.7 {
                put(&mut img, sx, sy, FLAME[1 + (seed(4) * 4.0) as usize]);
                if age < 0.3 {
                    put(&mut img, sx + 1.0, sy, FLAME[2]);
                }
            }
        }
    }
    if pose.joy {
        for (i, (sx, sy)) in [
            (112.0, 40.0),
            (100.0, 20.0),
            (14.0, 26.0),
            (118.0, 108.0),
            (36.0, 116.0),
            (10.0, 70.0),
        ]
        .iter()
        .enumerate()
        {
            let arm = 2 + ((pose.phase * 8.0) as i32 + i as i32) % 4;
            for o in -arm..=arm {
                put(&mut img, sx + o as f64, *sy, JOY);
                put(&mut img, *sx, sy + o as f64, JOY);
            }
        }
    }
    img
}

pub fn encode(img: &RgbaImage) -> Result<Vec<u8>> {
    let mut out = Vec::new();
    img.write_to(&mut Cursor::new(&mut out), image::ImageFormat::Png)?;
    Ok(out)
}

type Frames = Vec<(RgbaImage, u32)>;

/// 날갯짓 한 번. 날개를 내리칠 때 중심이 떠오른다.
fn flutter(ms: u32, joy: bool) -> Frames {
    [
        (1.0, 2),
        (0.82, 1),
        (0.5, 0),
        (0.12, -2),
        (-0.3, -4),
        (0.12, -3),
        (0.5, -1),
        (0.82, 1),
    ]
    .iter()
    .enumerate()
    .map(|(i, (lift, dy))| {
        (
            draw(Pose {
                lift: *lift,
                dy: *dy,
                phase: i as f64 / 8.0,
                joy,
                ..BASE
            }),
            ms,
        )
    })
    .collect()
}

/// 날개를 접었다 펴며 쉰다.
fn rest(folded: f64, opened: f64, ms: u32, asleep: bool) -> Frames {
    (0..8)
        .map(|i| {
            let phase = i as f64 / 8.0;
            let open = 0.5 + 0.5 * (phase * std::f64::consts::TAU).cos();
            let spread = folded + (opened - folded) * open;
            (
                draw(Pose {
                    lift: 0.9 + 0.1 * open,
                    spread,
                    phase,
                    asleep,
                    ..BASE
                }),
                ms,
            )
        })
        .collect()
}

fn animations() -> Vec<(Action, (f64, f64), Frames)> {
    // 걷는 대신 바닥에서 조금 떠서 난다. 벽과 천장도 살짝 떨어져 난다.
    let hover = (72.0, 128.0);
    let perch = (72.0, 116.0);
    let landed = vec![(draw(Pose { lift: 0.8, ..BASE }), 300)];
    vec![
        (Action::Idle, hover, flutter(85, false)),
        (Action::Walk, hover, flutter(60, false)),
        (Action::Run, hover, flutter(38, false)),
        (Action::Sit, perch, rest(0.55, 0.95, 180, false)),
        (Action::Sleep, perch, rest(0.4, 0.5, 340, true)),
        (Action::Climb, (126.0, 96.0), flutter(48, false)),
        (Action::Ceiling, (72.0, -4.0), flutter(60, false)),
        (Action::Fall, hover, flutter(70, false)),
        (Action::Land, perch, landed),
        (Action::Drag, (72.0, 108.0), flutter(30, false)),
        (Action::React, hover, flutter(50, true)),
        (Action::Shy, hover, flutter(120, true)),
        (Action::Laugh, hover, flutter(45, true)),
        (Action::Scorn, hover, flutter(100, false)),
        (Action::Curious, hover, flutter(65, true)),
        (Action::Notice, hover, flutter(55, true)),
    ]
}

/// 마스코트를 바꾸면 올린다. 기존 사용자에게 새 마스코트를 한 번만 넣어 준다. (1은 화분 "포트")
const VERSION: u32 = 2;

pub fn seed(store: &Store) -> Result<()> {
    if store.seeded()? < VERSION {
        create(store)?;
        store.mark_seeded(VERSION)?;
    }
    Ok(())
}

pub fn create(store: &Store) -> Result<Character> {
    let animations = animations()
        .into_iter()
        .map(|(action, (anchor_x, anchor_y), frames)| {
            let looped = action != Action::Land;
            let frames = frames
                .into_iter()
                .map(|(img, duration_ms)| {
                    let image = store.put_image(&encode(&img)?)?.hash;
                    Ok(Frame {
                        image,
                        duration_ms,
                        anchor_x,
                        anchor_y,
                    })
                })
                .collect::<Result<_>>()?;
            Ok(Animation {
                action,
                looped,
                frames,
            })
        })
        .collect::<Result<_>>()?;
    store.save(Character {
        id: String::new(),
        name: "푸른 나비".into(),
        author: "PixelPot".into(),
        description: "푸른 불꽃 날개로 화면을 떠다니는 나비. PixelPot의 마스코트입니다.".into(),
        scale: 1.0,
        pixelated: true,
        facing: Facing::Right,
        transform: String::new(),
        behavior: Behavior {
            speed: 80.0,
            // 떨어지지 않고 천천히 내려앉는다.
            gravity: 100.0,
            weights: Weights {
                idle: 2.0,
                walk: 5.0,
                run: 1.0,
                sit: 2.0,
                sleep: 0.5,
                climb: 8.0,
            },
            ..Behavior::default()
        },
        animations,
        created_at: 0,
        updated_at: 0,
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use image::imageops;

    #[test]
    fn has_every_action() {
        let c = create(&Store::memory()).unwrap();
        assert_eq!(c.animations.len(), 16);
    }

    #[test]
    fn seeds_once_and_upgrades_old_data() {
        let s = Store::memory();
        s.mark_seeded(1).unwrap();
        seed(&s).unwrap();
        let list = s.list().unwrap();
        assert_eq!(list.len(), 1);
        s.delete(&list[0].id).unwrap();
        seed(&s).unwrap();
        assert!(
            s.list().unwrap().is_empty(),
            "지운 마스코트는 되살리지 않는다"
        );
    }

    /// 아이콘 원본을 만든다. `npm run icon`이 부른다.
    #[test]
    #[ignore = "파일을 쓰는 도구"]
    fn export_icon() {
        imageops::resize(&draw(BASE), 1024, 1024, imageops::FilterType::Nearest)
            .save("icons/source.png")
            .unwrap();
    }

    /// 모든 동작을 한 장에 펼친다. 그림을 고칠 때 PIXELPOT_SHEET에 저장할 경로를 준다.
    #[test]
    #[ignore = "파일을 쓰는 도구"]
    fn export_sheet() {
        let list = animations();
        let mut sheet = RgbaImage::from_pixel(8 * 130, list.len() as u32 * 130, rgb(90, 96, 120));
        for (row, (_, _, frames)) in list.iter().enumerate() {
            for (col, (img, _)) in frames.iter().enumerate() {
                imageops::overlay(&mut sheet, img, col as i64 * 130 + 1, row as i64 * 130 + 1);
            }
        }
        sheet
            .save(std::env::var("PIXELPOT_SHEET").unwrap())
            .unwrap();
    }
}
