//! `.pixelpot` 캐릭터 패키지. 형식 설명은 docs/data-format.md 참고.
//! 패키지는 신뢰할 수 없는 입력이므로 크기를 제한하고, 경로를 디스크에 풀지 않는다.

use crate::error::{Error, Result};
use crate::model::Character;
use crate::store::{Images, Store};
use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::fs::File;
use std::io::{Read, Seek, Write};
use std::path::Path;
use zip::write::SimpleFileOptions;
use zip::{CompressionMethod, ZipArchive, ZipWriter};

const FORMAT: &str = "pixelpot-character";
const FORMAT_VERSION: u32 = 1;
pub const MANIFEST: &str = "manifest.json";
const MAX_MANIFEST: u64 = 8 << 20;
pub const MAX_IMAGE: u64 = 24 << 20;
pub const MAX_TOTAL: u64 = 512 << 20;
/// 변신으로 이어진 모습을 한 파일에 담는 최대 개수
const MAX_FORMS: usize = 8;

#[derive(Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct Header {
    format: String,
    format_version: u32,
}

#[derive(Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct Manifest {
    #[serde(flatten)]
    header: Header,
    character: Character,
    /// 변신으로 이어진 다른 모습들. 이전 버전은 무시하고 `character`만 가져온다.
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    forms: Vec<Character>,
}

/// 압축을 푼 크기를 `limit`로 제한해 읽는다.
pub fn read_entry<R: Read + Seek>(
    zip: &mut ZipArchive<R>,
    name: &str,
    limit: u64,
) -> Result<Vec<u8>> {
    let mut out = Vec::new();
    zip.by_name(name)?.take(limit + 1).read_to_end(&mut out)?;
    if out.len() as u64 > limit {
        return Err(Error::invalid(format!(
            "패키지 안의 파일이 너무 큽니다: {name}"
        )));
    }
    Ok(out)
}

/// 끌어다 놓은 이미지 파일을 읽는다. 확장자가 아니라 내용으로 이미지인지 확인한다.
pub fn read_image_file(path: &Path) -> Result<Vec<u8>> {
    let mut out = Vec::new();
    File::open(path)?
        .take(MAX_IMAGE + 1)
        .read_to_end(&mut out)?;
    if out.len() as u64 > MAX_IMAGE {
        return Err(Error::invalid(format!(
            "이미지 파일은 {}MB까지 쓸 수 있습니다.",
            MAX_IMAGE >> 20
        )));
    }
    if image::guess_format(&out).is_err() {
        return Err(Error::invalid("이미지 파일이 아닙니다."));
    }
    Ok(out)
}

fn image_path(hash: &str) -> String {
    format!("images/{hash}.png")
}

pub fn export(store: &Store, id: &str, path: &Path) -> Result<()> {
    let mut all = vec![store.get(id)?];
    while let Some(next) = all.last().map(|c| c.transform.clone()) {
        if all.len() == MAX_FORMS || all.iter().any(|c| c.id == next) {
            break;
        }
        match store.get(&next) {
            Ok(c) => all.push(c),
            Err(_) => break,
        }
    }
    let mut images = Images::new();
    for c in &all {
        images.extend(store.images_of(c)?);
    }
    // id 대신 파일 안의 순서로 서로를 가리킨다.
    let ids: Vec<String> = all.iter().map(|c| c.id.clone()).collect();
    for (i, c) in all.iter_mut().enumerate() {
        c.transform = ids
            .iter()
            .position(|id| *id == c.transform)
            .map(|n| n.to_string())
            .unwrap_or_default();
        c.id = if ids.len() > 1 {
            i.to_string()
        } else {
            String::new()
        };
    }
    let character = all.remove(0);
    let manifest = Manifest {
        header: Header {
            format: FORMAT.into(),
            format_version: FORMAT_VERSION,
        },
        character,
        forms: all,
    };

    // 임시 파일에 다 쓴 뒤 바꿔서, 실패해도 기존 파일이 망가지지 않게 한다.
    let mut tmp = path.as_os_str().to_owned();
    tmp.push(".tmp");
    let tmp = Path::new(&tmp);
    let write = || -> Result<()> {
        let mut zip = ZipWriter::new(File::create(tmp)?);
        let deflate = SimpleFileOptions::default().compression_method(CompressionMethod::Deflated);
        let stored = SimpleFileOptions::default().compression_method(CompressionMethod::Stored);
        zip.start_file(MANIFEST, deflate)?;
        zip.write_all(&serde_json::to_vec_pretty(&manifest)?)?;
        for (hash, png) in &images {
            zip.start_file(image_path(hash), stored)?;
            zip.write_all(png)?;
        }
        zip.finish()?.sync_all()?;
        std::fs::rename(tmp, path)?;
        Ok(())
    };
    write().inspect_err(|_| {
        let _ = std::fs::remove_file(tmp);
    })
}

pub fn import<R: Read + Seek>(store: &Store, zip: &mut ZipArchive<R>) -> Result<Vec<Character>> {
    let bytes = read_entry(zip, MANIFEST, MAX_MANIFEST)
        .map_err(|_| Error::invalid("PixelPot 캐릭터 패키지가 아닙니다."))?;
    let header: Header = serde_json::from_slice(&bytes)
        .map_err(|_| Error::invalid("PixelPot 캐릭터 패키지가 아닙니다."))?;
    if header.format != FORMAT {
        return Err(Error::invalid("PixelPot 캐릭터 패키지가 아닙니다."));
    }
    if header.format_version > FORMAT_VERSION {
        return Err(Error::invalid(
            "더 새로운 버전의 PixelPot에서 만든 패키지입니다. 프로그램을 업데이트해 주세요.",
        ));
    }
    let manifest = serde_json::from_slice::<Manifest>(&bytes)?;
    let mut all = vec![manifest.character];
    all.extend(manifest.forms);
    if all.len() > MAX_FORMS {
        return Err(Error::invalid("패키지에 든 모습이 너무 많습니다."));
    }
    let links: Vec<Option<usize>> = all
        .iter()
        .map(|c| c.transform.parse().ok().filter(|n| *n < all.len()))
        .collect();
    for c in &mut all {
        c.id.clear();
        c.transform.clear();
        c.normalize()?;
    }

    let mut renamed = HashMap::new();
    let mut total = 0;
    let mut hashes: Vec<String> = all.iter().flat_map(|c| c.image_hashes()).collect();
    hashes.sort();
    hashes.dedup();
    for hash in hashes {
        let png = read_entry(zip, &image_path(&hash), MAX_IMAGE)
            .map_err(|_| Error::invalid("패키지에 빠지거나 손상된 이미지가 있습니다."))?;
        total += png.len() as u64;
        if total > MAX_TOTAL {
            return Err(Error::invalid("패키지가 너무 큽니다."));
        }
        renamed.insert(hash, store.put_image(&png)?.hash);
    }
    for f in all
        .iter_mut()
        .flat_map(|c| c.animations.iter_mut())
        .flat_map(|a| a.frames.iter_mut())
    {
        f.image = renamed[&f.image].clone();
    }
    // 새 id가 정해져야 서로 이을 수 있어 두 번에 나눠 저장한다.
    let mut saved = all
        .into_iter()
        .map(|c| store.save(c))
        .collect::<Result<Vec<_>>>()?;
    for (i, link) in links.into_iter().enumerate() {
        if let Some(n) = link.filter(|n| *n != i) {
            saved[i].transform = saved[n].id.clone();
            saved[i] = store.save(saved[i].clone())?;
        }
    }
    Ok(saved)
}

/// 폴더, `.pixelpot`, 시메지 `.zip`을 구분해 가져온다.
pub fn import_path(store: &Store, path: &Path) -> Result<Vec<Character>> {
    if path.is_dir() {
        return crate::shimeji::import_dir(store, path);
    }
    let mut zip = ZipArchive::new(File::open(path)?).map_err(|_| {
        Error::invalid("지원하지 않는 파일입니다. .pixelpot 또는 시메지 .zip 파일을 골라 주세요.")
    })?;
    if zip.index_for_name(MANIFEST).is_some() {
        return import(store, &mut zip);
    }
    let name = path
        .file_stem()
        .map(|s| s.to_string_lossy().into_owned())
        .unwrap_or_default();
    crate::shimeji::import_zip(store, &mut zip, &name)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::builtin;
    use std::io::Cursor;

    #[test]
    fn dropped_file_must_be_an_image() {
        let dir = tempfile::tempdir().unwrap();
        let (good, bad) = (dir.path().join("a.png"), dir.path().join("b.png"));
        std::fs::write(&good, b"\x89PNG\r\n\x1a\n1234").unwrap();
        std::fs::write(&bad, b"password=1234").unwrap();
        assert!(read_image_file(&good).is_ok());
        assert!(read_image_file(&bad).is_err());
        assert!(read_image_file(dir.path()).is_err());
    }

    #[test]
    fn round_trip_to_another_pc() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("a.pixelpot");
        let (a, b) = (Store::memory(), Store::memory());
        let original = builtin::create(&a).unwrap();
        export(&a, &original.id, &path).unwrap();
        export(&a, &original.id, &path).unwrap(); // 덮어쓰기
        let got = import_path(&b, &path).unwrap().remove(0);
        assert_ne!(got.id, original.id);
        assert_eq!(
            (&got.name, &got.animations, &got.behavior),
            (&original.name, &original.animations, &original.behavior)
        );
        assert_eq!(b.images_of(&got).unwrap(), a.images_of(&original).unwrap());
        assert_eq!(
            std::fs::read_dir(dir.path()).unwrap().count(),
            1,
            "임시 파일이 남지 않는다"
        );
    }

    #[test]
    fn linked_forms_travel_together() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("a.pixelpot");
        let (a, b) = (Store::memory(), Store::memory());
        let mut one = builtin::create(&a).unwrap();
        let mut two = a.duplicate(&one.id).unwrap();
        (one.transform, two.transform) = (two.id.clone(), one.id.clone());
        let one = a.save(one).unwrap();
        a.save(two).unwrap();
        export(&a, &one.id, &path).unwrap();
        let got = import_path(&b, &path).unwrap();
        assert_eq!(got.len(), 2);
        assert_eq!(got[0].name, one.name);
        assert_eq!(got[0].transform, got[1].id);
        assert_eq!(got[1].transform, got[0].id);
        assert_ne!(got[0].id, one.id);
        assert_eq!(b.list().unwrap().len(), 2);

        // 상대가 지워졌으면 혼자만 담는다.
        a.delete(&one.transform).unwrap();
        export(&a, &one.id, &path).unwrap();
        let alone = import_path(&b, &path).unwrap();
        assert_eq!((alone.len(), alone[0].transform.as_str()), (1, ""));
    }

    fn zip_with(files: &[(&str, &str)]) -> ZipArchive<Cursor<Vec<u8>>> {
        let mut z = ZipWriter::new(Cursor::new(Vec::new()));
        for (n, d) in files {
            z.start_file(
                *n,
                SimpleFileOptions::default().compression_method(CompressionMethod::Stored),
            )
            .unwrap();
            z.write_all(d.as_bytes()).unwrap();
        }
        ZipArchive::new(z.finish().unwrap()).unwrap()
    }

    #[test]
    fn rejects_bad_packages_without_saving() {
        let s = Store::memory();
        let frame = r#"{"image":"../../evil","durationMs":100,"anchorX":0,"anchorY":0}"#;
        let missing = format!(
            r#"{{"format":"{FORMAT}","formatVersion":1,"character":{{"name":"x","animations":[{{"action":"idle","frames":[{frame}]}}]}}}}"#
        );
        let newer =
            format!(r#"{{"format":"{FORMAT}","formatVersion":2,"character":{{"changed":true}}}}"#);
        for m in [
            "{}",
            "nope",
            r#"{"format":"other","formatVersion":1}"#,
            &missing,
            &newer,
        ] {
            let r = import(&s, &mut zip_with(&[(MANIFEST, m)]));
            assert!(r.is_err(), "{m}");
            if m == newer {
                assert!(r.unwrap_err().to_string().contains("업데이트"));
            }
        }
        assert!(s.list().unwrap().is_empty());
    }
}
