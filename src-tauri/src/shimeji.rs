//! Shimeji / Shimeji-ee 캐릭터 가져오기.
//!
//! `img/<이름>/shime1.png …`와 `actions.xml`(일본어판은 `動作.xml`)을 읽는다.
//! 자세와 시간은 그대로 옮기고, 스크립트 조건식과 behaviors.xml은 PixelPot 행동 설정으로 대신한다.
//! 지원 범위는 docs/data-format.md 참고.

use crate::error::{Error, Result};
use crate::model::*;
use crate::package::{read_entry, MAX_IMAGE, MAX_TOTAL};
use crate::store::Store;
use std::collections::BTreeMap;
use std::io::{Read, Seek};
use std::path::Path;
use zip::ZipArchive;

const TICK_MS: u32 = 40;
const MAX_FILES: usize = 20_000;
const MAX_CHARACTERS: usize = 50;

/// 소문자, `/` 구분 경로 → (원래 경로, 내용)
type Files = BTreeMap<String, (String, Vec<u8>)>;

/// PixelPot 동작에 대응하는 시메지 액션 이름. 앞에 있을수록 우선한다.
const NAMES: &[(Action, &[&str])] = &[
    (Action::Idle, &["Stand", "立つ"]),
    (Action::Walk, &["Walk", "歩く"]),
    (Action::Run, &["Run", "Dash", "走る", "猛ダッシュ"]),
    (Action::Sit, &["Sit", "座る"]),
    (Action::Sleep, &["Sprawl", "寝そべる"]),
    (Action::Climb, &["ClimbWall", "壁を登る"]),
    (Action::Ceiling, &["ClimbCeiling", "天井を伝う"]),
    (Action::Fall, &["Falling", "落ちる", "落下する"]),
    (Action::Land, &["Bouncing", "跳ねる"]),
    (
        Action::Drag,
        &["Pinched", "Dragged", "つままれる", "ドラッグされる"],
    ),
    (
        Action::React,
        &["SitAndSpinHeadAction", "SitAndLookUp", "座って見上げる"],
    ),
];

/// actions.xml이 없거나 해당 동작이 없을 때 쓰는 표준 배치: (동작, [(번호, 틱)], 기준점)
type Default = (Action, &'static [(u32, u32)], (f64, f64));
const DEFAULTS: &[Default] = &[
    (Action::Idle, &[(1, 250)], (64.0, 128.0)),
    (
        Action::Walk,
        &[(1, 6), (2, 6), (1, 6), (3, 6)],
        (64.0, 128.0),
    ),
    (
        Action::Run,
        &[(1, 2), (2, 2), (1, 2), (3, 2)],
        (64.0, 128.0),
    ),
    (Action::Sit, &[(11, 250)], (64.0, 128.0)),
    (Action::Sleep, &[(21, 250)], (64.0, 128.0)),
    (
        Action::Climb,
        &[(14, 16), (12, 4), (13, 4), (13, 16), (12, 4), (14, 4)],
        (64.0, 128.0),
    ),
    (
        Action::Ceiling,
        &[(25, 16), (23, 4), (24, 4), (24, 16), (23, 4), (25, 4)],
        (64.0, 48.0),
    ),
    (Action::Fall, &[(4, 250)], (64.0, 128.0)),
    (Action::Land, &[(18, 4), (19, 4)], (64.0, 128.0)),
    (Action::Drag, &[(5, 5), (6, 5)], (64.0, 16.0)),
    (
        Action::React,
        &[
            (26, 5),
            (15, 5),
            (27, 5),
            (16, 5),
            (28, 5),
            (17, 5),
            (29, 5),
            (11, 5),
        ],
        (64.0, 128.0),
    ),
];

struct Pose {
    image: String,
    anchor: (f64, f64),
    ticks: u32,
}

fn wanted(path: &str) -> bool {
    path.ends_with(".png") || path.ends_with(".xml")
}

pub fn import_zip<R: Read + Seek>(
    store: &Store,
    zip: &mut ZipArchive<R>,
    fallback: &str,
) -> Result<Vec<Character>> {
    if zip.len() > MAX_FILES {
        return Err(Error::invalid("압축 파일 안에 파일이 너무 많습니다."));
    }
    let names: Vec<String> = zip
        .file_names()
        .filter_map(|n| n.ok().map(|n| n.into_owned()))
        .collect();
    let mut files = Files::new();
    let mut total = 0;
    for name in names {
        let path = name.replace('\\', "/");
        let key = path.to_lowercase();
        if !wanted(&key) {
            continue;
        }
        let data = read_entry(zip, &name, MAX_IMAGE)?;
        total += data.len() as u64;
        if total > MAX_TOTAL {
            return Err(Error::invalid("압축 파일이 너무 큽니다."));
        }
        files.insert(key, (path, data));
    }
    import_files(store, &files, fallback)
}

pub fn import_dir(store: &Store, root: &Path) -> Result<Vec<Character>> {
    let mut files = Files::new();
    let mut total = 0;
    let mut stack = vec![(root.to_path_buf(), 0)];
    while let Some((dir, depth)) = stack.pop() {
        for entry in std::fs::read_dir(dir)? {
            let entry = entry?;
            let kind = entry.file_type()?;
            let path = entry.path();
            if kind.is_dir() && depth < 6 {
                stack.push((path, depth + 1));
            } else if kind.is_file() {
                let rel = path
                    .strip_prefix(root)
                    .unwrap_or(&path)
                    .to_string_lossy()
                    .replace('\\', "/");
                let key = rel.to_lowercase();
                if !wanted(&key) {
                    continue;
                }
                total += entry.metadata()?.len();
                if total > MAX_TOTAL || files.len() >= MAX_FILES {
                    return Err(Error::invalid(
                        "폴더가 너무 큽니다. 시메지 캐릭터 폴더를 골라 주세요.",
                    ));
                }
                files.insert(key, (rel, std::fs::read(path)?));
            }
        }
    }
    let name = root
        .file_name()
        .map(|s| s.to_string_lossy().into_owned())
        .unwrap_or_default();
    import_files(store, &files, &name)
}

fn parent(path: &str) -> &str {
    path.rsplit_once('/').map_or("", |p| p.0)
}

fn import_files(store: &Store, files: &Files, fallback: &str) -> Result<Vec<Character>> {
    // shime1.png가 있는 폴더 하나를 캐릭터 하나로 본다.
    let mut dirs: Vec<(&str, &str)> = files
        .iter()
        .filter(|(k, _)| k.rsplit('/').next() == Some("shime1.png"))
        .map(|(k, (orig, _))| (parent(k), parent(orig)))
        .collect();
    dirs.truncate(MAX_CHARACTERS);
    if dirs.is_empty() {
        return Err(Error::invalid(
            "시메지 캐릭터를 찾지 못했습니다. shime1.png가 들어 있어야 합니다.",
        ));
    }
    // 하나라도 실패하면 아무것도 저장하지 않도록 모두 만든 다음 저장한다.
    let built = dirs
        .iter()
        .map(|(dir, orig)| {
            let base = orig.rsplit('/').next().unwrap_or("");
            let name = if base.is_empty() || base.eq_ignore_ascii_case("img") {
                fallback
            } else {
                base
            };
            build(
                store,
                files,
                dir,
                if name.is_empty() { "시메지" } else { name },
            )
        })
        .collect::<Result<Vec<_>>>()?;
    built.into_iter().map(|c| store.save(c)).collect()
}

/// 캐릭터 폴더 안의 conf, 이어서 상위 폴더들의 conf 순서로 찾는다.
fn find_actions<'a>(files: &'a Files, dir: &str) -> Option<&'a [u8]> {
    let mut at = Some(dir);
    while let Some(d) = at {
        let prefix = if d.is_empty() {
            String::new()
        } else {
            format!("{d}/")
        };
        for sub in ["conf/", ""] {
            for name in ["actions.xml", "動作.xml"] {
                if let Some((_, data)) = files.get(&format!("{prefix}{sub}{name}")) {
                    return Some(data);
                }
            }
        }
        at = if d.is_empty() { None } else { Some(parent(d)) };
    }
    None
}

fn build(store: &Store, files: &Files, dir: &str, name: &str) -> Result<Character> {
    let poses = match find_actions(files, dir) {
        Some(xml) => parse_actions(xml)?,
        None => BTreeMap::new(),
    };
    let lookup = |image: &str| -> Option<&[u8]> {
        let rel = image
            .replace('\\', "/")
            .trim_start_matches('/')
            .to_lowercase();
        let path = if dir.is_empty() {
            rel
        } else {
            format!("{dir}/{rel}")
        };
        files.get(&path).map(|f| f.1.as_slice())
    };
    let mut animations = Vec::new();
    for (action, numbers, anchor) in DEFAULTS {
        let names = NAMES
            .iter()
            .find(|n| n.0 == *action)
            .map_or(&[][..], |n| n.1);
        let from_xml = names.iter().find_map(|n| poses.get(*n));
        let standard: Vec<Pose> = numbers
            .iter()
            .map(|(n, ticks)| Pose {
                image: format!("shime{n}.png"),
                anchor: *anchor,
                ticks: *ticks,
            })
            .collect();
        let frames_of = |list: &[Pose]| -> Result<Vec<Frame>> {
            list.iter()
                .filter_map(|p| lookup(&p.image).map(|png| (p, png)))
                .map(|(p, png)| {
                    let info = store.put_image(png)?;
                    Ok(Frame {
                        image: info.hash,
                        duration_ms: p.ticks.clamp(1, 1500) * TICK_MS,
                        anchor_x: p.anchor.0,
                        anchor_y: p.anchor.1,
                    })
                })
                .collect()
        };
        let mut frames = from_xml
            .map(|p| frames_of(p))
            .transpose()?
            .unwrap_or_default();
        if frames.is_empty() {
            frames = frames_of(&standard)?;
        }
        if !frames.is_empty() {
            animations.push(Animation {
                action: action.clone(),
                looped: *action != Action::Land,
                frames,
            });
        }
    }
    let mut c = Character {
        id: String::new(),
        name: name.chars().take(80).collect(),
        author: String::new(),
        description: "시메지에서 가져온 캐릭터".into(),
        scale: 1.0,
        pixelated: false,
        facing: Facing::Left, // 시메지 그림은 왼쪽을 본다.
        behavior: Behavior {
            speed: 50.0,
            ..Behavior::default()
        },
        transform: String::new(),
        animations,
        created_at: 0,
        updated_at: 0,
    };
    c.normalize()?;
    Ok(c)
}

fn attr<'a>(n: &roxmltree::Node<'a, '_>, names: &[&str]) -> Option<&'a str> {
    names.iter().find_map(|k| n.attribute(*k))
}

fn pair(s: &str) -> Option<(f64, f64)> {
    let (a, b) = s.split_once(',')?;
    Some((a.trim().parse().ok()?, b.trim().parse().ok()?))
}

/// 액션 이름별로 첫 번째 애니메이션의 자세들을 모은다.
fn parse_actions(xml: &[u8]) -> Result<BTreeMap<String, Vec<Pose>>> {
    let text = String::from_utf8_lossy(xml);
    let doc = roxmltree::Document::parse(text.trim_start_matches('\u{feff}'))
        .map_err(|e| Error::invalid(format!("actions.xml을 읽지 못했습니다: {e}")))?;
    let is = |n: &roxmltree::Node, names: &[&str]| {
        n.is_element() && names.contains(&n.tag_name().name())
    };
    let mut out = BTreeMap::new();
    for action in doc.descendants().filter(|n| is(n, &["Action", "動作"])) {
        let Some(name) = attr(&action, &["Name", "名前"]) else {
            continue;
        };
        let Some(anim) = action
            .children()
            .find(|n| is(n, &["Animation", "アニメーション"]))
        else {
            continue;
        };
        let poses: Vec<Pose> = anim
            .children()
            .filter(|n| is(n, &["Pose", "ポーズ"]))
            .filter_map(|p| {
                Some(Pose {
                    image: attr(&p, &["Image", "画像"])?.to_string(),
                    anchor: attr(&p, &["ImageAnchor", "基準座標"])
                        .and_then(pair)
                        .unwrap_or((64.0, 128.0)),
                    ticks: attr(&p, &["Duration", "長さ"])
                        .and_then(|d| d.trim().parse().ok())
                        .unwrap_or(5),
                })
            })
            .collect();
        if !poses.is_empty() {
            out.entry(name.to_string()).or_insert(poses);
        }
    }
    Ok(out)
}

#[cfg(test)]
mod tests {
    use super::*;
    use image::{Rgba, RgbaImage};

    fn png(n: u8) -> Vec<u8> {
        crate::builtin::encode(&RgbaImage::from_pixel(128, 128, Rgba([n, 0, 0, 255]))).unwrap()
    }
    fn files(list: &[(&str, Vec<u8>)]) -> Files {
        list.iter()
            .map(|(p, d)| (p.to_lowercase(), (p.to_string(), d.clone())))
            .collect()
    }

    const XML: &str = r#"<?xml version="1.0" encoding="UTF-8"?>
<Mascot xmlns="http://www.group-finity.com/Mascot"><ActionList>
 <Action Name="Walk" Type="Move"><Animation>
  <Pose Image="/shime1.png" ImageAnchor="60,120" Velocity="-2,0" Duration="6"/>
  <Pose Image="/shime2.png" ImageAnchor="60,120" Velocity="-2,0" Duration="3"/>
 </Animation></Action></ActionList></Mascot>"#;

    #[test]
    fn reads_shimeji_ee_layout() {
        let s = Store::memory();
        let f = files(&[
            ("Pack/img/Miku/shime1.png", png(1)),
            ("Pack/img/Miku/shime2.png", png(2)),
            ("Pack/img/Rin/shime1.png", png(3)),
            ("Pack/conf/actions.xml", XML.into()),
        ]);
        let list = import_files(&s, &f, "zip").unwrap();
        assert_eq!(
            list.iter().map(|c| c.name.as_str()).collect::<Vec<_>>(),
            ["Miku", "Rin"]
        );
        let walk = list[0].animation(Action::Walk).unwrap();
        assert_eq!(
            walk.frames
                .iter()
                .map(|f| f.duration_ms)
                .collect::<Vec<_>>(),
            [240, 120]
        );
        assert_eq!(
            (walk.frames[0].anchor_x, walk.frames[0].anchor_y),
            (60.0, 120.0)
        );
        assert!(
            list[0].animation(Action::Idle).is_some(),
            "XML에 없는 동작은 표준 배치로 채운다"
        );
        assert!(
            list[0].animation(Action::Climb).is_none(),
            "그림이 없는 동작은 만들지 않는다"
        );
        assert_eq!(list[0].facing, Facing::Left);
    }

    #[test]
    fn reads_japanese_layout_without_character_folder() {
        let xml = r#"<マスコット xmlns="http://www.group-finity.com/Mascot"><動作リスト><動作 名前="歩く" 種類="移動"><アニメーション>
            <ポーズ 画像="/shime1.png" 基準座標="64,128" 移動速度="-2,0" 長さ="10"/></アニメーション></動作></動作リスト></マスコット>"#;
        let f = files(&[("img/shime1.png", png(1)), ("conf/動作.xml", xml.into())]);
        let c = import_files(&Store::memory(), &f, "しめじ")
            .unwrap()
            .remove(0);
        assert_eq!(c.name, "しめじ");
        assert_eq!(
            c.animation(Action::Walk).unwrap().frames[0].duration_ms,
            400
        );
    }

    #[test]
    fn failure_saves_nothing() {
        let s = Store::memory();
        let f = files(&[
            ("a/shime1.png", png(1)),
            ("b/shime1.png", b"broken".to_vec()),
        ]);
        assert!(import_files(&s, &f, "x").is_err());
        assert!(import_files(&s, &files(&[]), "x").is_err());
        assert!(s.list().unwrap().is_empty());
    }
}
