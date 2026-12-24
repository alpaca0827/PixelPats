//! SQLite 저장소. 이미지도 BLOB으로 함께 저장해 캐릭터와 이미지가 한 트랜잭션으로 보존된다.

use crate::error::{Error, Result};
use crate::model::{Character, Instance, Settings, MAX_IMAGE_SIDE};
use rusqlite::{params, Connection, OptionalExtension};
use serde::Serialize;
use sha2::{Digest, Sha256};
use std::collections::HashMap;
use std::io::Cursor;
use std::path::Path;
use std::sync::{Arc, Mutex, MutexGuard};
use std::time::{SystemTime, UNIX_EPOCH};

const SCHEMA_VERSION: i64 = 1;

const SCHEMA_V1: &str = "
CREATE TABLE characters (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  data TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE TABLE images (
  hash TEXT PRIMARY KEY,
  width INTEGER NOT NULL,
  height INTEGER NOT NULL,
  data BLOB NOT NULL
);
CREATE TABLE character_images (
  character_id TEXT NOT NULL REFERENCES characters(id) ON DELETE CASCADE,
  hash TEXT NOT NULL REFERENCES images(hash),
  PRIMARY KEY (character_id, hash)
) WITHOUT ROWID;
CREATE INDEX character_images_hash ON character_images(hash);
CREATE TABLE settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
CREATE TABLE instances (
  id TEXT PRIMARY KEY,
  character_id TEXT NOT NULL REFERENCES characters(id) ON DELETE CASCADE,
  x REAL NOT NULL,
  y REAL NOT NULL
);
";

#[derive(Debug, Clone, Serialize)]
pub struct ImageInfo {
    pub hash: String,
    pub width: u32,
    pub height: u32,
}

pub type Images = HashMap<String, Arc<Vec<u8>>>;

pub struct Store {
    conn: Mutex<Connection>,
}

pub fn now_ms() -> i64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis() as i64)
        .unwrap_or(0)
}

/// 이미지를 디코딩해 검증한다. PNG가 아니면 PNG로 다시 인코딩한다.
fn normalize_image(bytes: &[u8]) -> Result<(Vec<u8>, u32, u32)> {
    let reader = image::ImageReader::new(Cursor::new(bytes)).with_guessed_format()?;
    let is_png = reader.format() == Some(image::ImageFormat::Png);
    let (w, h) = image::ImageReader::new(Cursor::new(bytes))
        .with_guessed_format()?
        .into_dimensions()?;
    if w == 0 || h == 0 || w > MAX_IMAGE_SIDE || h > MAX_IMAGE_SIDE {
        return Err(Error::invalid(format!(
            "이미지는 가로세로 {MAX_IMAGE_SIDE}px 이하여야 합니다. (현재 {w}×{h})"
        )));
    }
    let img = reader.decode()?;
    if is_png {
        return Ok((bytes.to_vec(), w, h));
    }
    let mut out = Vec::new();
    img.write_to(&mut Cursor::new(&mut out), image::ImageFormat::Png)?;
    Ok((out, w, h))
}

impl Store {
    pub fn open(path: &Path) -> Result<Self> {
        if let Some(dir) = path.parent() {
            std::fs::create_dir_all(dir)?;
        }
        Self::init(Connection::open(path)?)
    }

    #[cfg(test)]
    pub fn memory() -> Self {
        Self::init(Connection::open_in_memory().unwrap()).unwrap()
    }

    fn init(mut conn: Connection) -> Result<Self> {
        conn.busy_timeout(std::time::Duration::from_secs(5))?;
        conn.pragma_update(None, "journal_mode", "WAL")?;
        conn.pragma_update(None, "synchronous", "FULL")?;
        conn.pragma_update(None, "foreign_keys", true)?;
        let version: i64 = conn.pragma_query_value(None, "user_version", |r| r.get(0))?;
        if version > SCHEMA_VERSION {
            return Err(Error::invalid(
                "더 새로운 버전의 PixelPot에서 만든 데이터입니다. 프로그램을 업데이트해 주세요.",
            ));
        }
        if version < 1 {
            let tx = conn.transaction()?;
            tx.execute_batch(SCHEMA_V1)?;
            tx.pragma_update(None, "user_version", 1)?;
            tx.commit()?;
        }
        Ok(Self {
            conn: Mutex::new(conn),
        })
    }

    fn lock(&self) -> MutexGuard<'_, Connection> {
        self.conn.lock().unwrap_or_else(|e| e.into_inner())
    }

    pub fn put_image(&self, bytes: &[u8]) -> Result<ImageInfo> {
        let (png, width, height) = normalize_image(bytes)?;
        let hash: String = Sha256::digest(&png)
            .iter()
            .map(|b| format!("{b:02x}"))
            .collect();
        self.lock().execute(
            "INSERT OR IGNORE INTO images (hash, width, height, data) VALUES (?1, ?2, ?3, ?4)",
            params![hash, width, height, png],
        )?;
        Ok(ImageInfo {
            hash,
            width,
            height,
        })
    }

    pub fn image(&self, hash: &str) -> Result<Vec<u8>> {
        self.lock()
            .query_row("SELECT data FROM images WHERE hash = ?1", [hash], |r| {
                r.get(0)
            })
            .optional()?
            .ok_or_else(|| Error::invalid("이미지를 찾을 수 없습니다."))
    }

    pub fn images_of(&self, c: &Character) -> Result<Images> {
        c.image_hashes()
            .into_iter()
            .map(|h| Ok((h.clone(), Arc::new(self.image(&h)?))))
            .collect()
    }

    pub fn list(&self) -> Result<Vec<Character>> {
        let conn = self.lock();
        let mut stmt = conn.prepare("SELECT data FROM characters ORDER BY created_at, id")?;
        let rows = stmt
            .query_map([], |r| r.get::<_, String>(0))?
            .collect::<rusqlite::Result<Vec<_>>>()?;
        rows.iter().map(|s| Ok(serde_json::from_str(s)?)).collect()
    }

    pub fn get(&self, id: &str) -> Result<Character> {
        let data: String = self
            .lock()
            .query_row("SELECT data FROM characters WHERE id = ?1", [id], |r| {
                r.get(0)
            })
            .optional()?
            .ok_or_else(|| Error::invalid("캐릭터를 찾을 수 없습니다."))?;
        Ok(serde_json::from_str(&data)?)
    }

    /// id가 비어 있으면 새로 만들고, 있으면 덮어쓴다.
    pub fn save(&self, mut c: Character) -> Result<Character> {
        c.normalize()?;
        let now = now_ms();
        if c.id.is_empty() {
            c.id = uuid::Uuid::new_v4().to_string();
            c.created_at = now;
        }
        c.updated_at = now;
        let hashes = c.image_hashes();
        let mut conn = self.lock();
        let tx = conn.transaction()?;
        tx.execute(
            "INSERT INTO characters (id, name, data, created_at, updated_at) VALUES (?1, ?2, ?3, ?4, ?5)
             ON CONFLICT(id) DO UPDATE SET name = ?2, data = ?3, updated_at = ?5",
            params![c.id, c.name, serde_json::to_string(&c)?, c.created_at, c.updated_at],
        )?;
        tx.execute(
            "DELETE FROM character_images WHERE character_id = ?1",
            [&c.id],
        )?;
        for h in &hashes {
            let known: bool = tx.query_row(
                "SELECT EXISTS(SELECT 1 FROM images WHERE hash = ?1)",
                [h],
                |r| r.get(0),
            )?;
            if !known {
                return Err(Error::invalid(
                    "저장되지 않은 이미지를 쓰는 프레임이 있습니다.",
                ));
            }
            tx.execute(
                "INSERT INTO character_images (character_id, hash) VALUES (?1, ?2)",
                [&c.id, h],
            )?;
        }
        tx.commit()?;
        Ok(c)
    }

    pub fn delete(&self, id: &str) -> Result<()> {
        self.lock()
            .execute("DELETE FROM characters WHERE id = ?1", [id])?;
        Ok(())
    }

    /// 이 캐릭터로 변신하던 캐릭터들의 연결을 끊고, 바뀐 캐릭터의 id를 돌려준다.
    pub fn unlink(&self, id: &str) -> Result<Vec<String>> {
        let mut changed = Vec::new();
        for mut c in self.list()?.into_iter().filter(|c| c.transform == id) {
            c.transform.clear();
            changed.push(self.save(c)?.id);
        }
        Ok(changed)
    }

    pub fn duplicate(&self, id: &str) -> Result<Character> {
        let mut c = self.get(id)?;
        c.id.clear();
        c.name = format!("{} 사본", c.name.chars().take(75).collect::<String>());
        self.save(c)
    }

    /// 어떤 캐릭터도 쓰지 않는 이미지를 지운다.
    /// 편집기의 저장 전 이미지가 지워지지 않도록 앱을 시작할 때만 부른다.
    pub fn collect_garbage(&self) -> Result<usize> {
        Ok(self.lock().execute(
            "DELETE FROM images WHERE hash NOT IN (SELECT hash FROM character_images)",
            [],
        )?)
    }

    fn value(&self, key: &str) -> Result<Option<String>> {
        Ok(self
            .lock()
            .query_row("SELECT value FROM settings WHERE key = ?1", [key], |r| {
                r.get(0)
            })
            .optional()?)
    }

    fn set_value(&self, key: &str, value: &str) -> Result<()> {
        self.lock().execute(
            "INSERT INTO settings (key, value) VALUES (?1, ?2) ON CONFLICT(key) DO UPDATE SET value = ?2",
            [key, value],
        )?;
        Ok(())
    }

    pub fn settings(&self) -> Result<Settings> {
        let mut s: Settings = match self.value("app")? {
            Some(v) => serde_json::from_str(&v)?,
            None => Settings::default(),
        };
        s.normalize();
        Ok(s)
    }

    /// 사용자가 Codex CLI를 등록했는지
    pub fn codex(&self) -> Result<bool> {
        Ok(self.value("codex")?.is_some_and(|v| v == "1"))
    }

    pub fn set_codex(&self, on: bool) -> Result<()> {
        self.set_value("codex", if on { "1" } else { "0" })
    }

    pub fn save_settings(&self, s: &Settings) -> Result<()> {
        self.set_value("app", &serde_json::to_string(s)?)
    }

    /// 마지막으로 넣은 기본 캐릭터의 버전. 아직 없으면 0.
    /// 사용자가 지운 기본 캐릭터를 되살리지 않기 위한 표시다.
    pub fn seeded(&self) -> Result<u32> {
        Ok(self
            .value("seeded")?
            .and_then(|v| v.parse().ok())
            .unwrap_or(0))
    }

    pub fn mark_seeded(&self, version: u32) -> Result<()> {
        self.set_value("seeded", &version.to_string())
    }

    pub fn instances(&self) -> Result<Vec<Instance>> {
        let conn = self.lock();
        let mut stmt =
            conn.prepare("SELECT id, character_id, x, y FROM instances ORDER BY rowid")?;
        let rows = stmt.query_map([], |r| {
            Ok(Instance {
                id: r.get(0)?,
                character_id: r.get(1)?,
                x: r.get(2)?,
                y: r.get(3)?,
            })
        })?;
        Ok(rows.collect::<rusqlite::Result<Vec<_>>>()?)
    }

    pub fn save_instances(&self, list: &[Instance]) -> Result<()> {
        let mut conn = self.lock();
        let tx = conn.transaction()?;
        tx.execute("DELETE FROM instances", [])?;
        for i in list {
            // 방금 삭제된 캐릭터의 인스턴스는 건너뛴다.
            tx.execute(
                "INSERT INTO instances (id, character_id, x, y)
                 SELECT ?1, ?2, ?3, ?4 WHERE EXISTS (SELECT 1 FROM characters WHERE id = ?2)",
                params![i.id, i.character_id, i.x, i.y],
            )?;
        }
        tx.commit()?;
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::builtin;

    #[test]
    fn crud_and_gc() {
        let s = Store::memory();
        let a = builtin::create(&s).unwrap();
        assert_eq!(s.get(&a.id).unwrap(), a);
        let b = s.duplicate(&a.id).unwrap();
        assert_ne!(a.id, b.id);
        assert_eq!(s.list().unwrap().len(), 2);
        s.delete(&a.id).unwrap();
        assert_eq!(
            s.collect_garbage().unwrap(),
            0,
            "사본이 쓰는 이미지는 남아야 한다"
        );
        assert_eq!(s.images_of(&b).unwrap().len(), b.image_hashes().len());
        s.delete(&b.id).unwrap();
        assert!(s.collect_garbage().unwrap() > 0);
    }

    #[test]
    fn unlink_clears_only_links_to_the_deleted_form() {
        let s = Store::memory();
        let form = builtin::create(&s).unwrap();
        let mut a = s.duplicate(&form.id).unwrap();
        a.transform = form.id.clone();
        let a = s.save(a).unwrap();
        let mut b = s.duplicate(&form.id).unwrap();
        b.transform = a.id.clone();
        let b = s.save(b).unwrap();
        assert_eq!(s.unlink(&form.id).unwrap(), [a.id.clone()]);
        assert_eq!(s.get(&a.id).unwrap().transform, "");
        assert_eq!(s.get(&b.id).unwrap().transform, a.id);
        // 자기 자신으로는 변신하지 않는다.
        let mut own = b.clone();
        own.transform = own.id.clone();
        assert_eq!(s.save(own).unwrap().transform, "");
    }

    #[test]
    fn failed_save_keeps_previous_data() {
        let s = Store::memory();
        let a = builtin::create(&s).unwrap();
        let mut broken = a.clone();
        broken.animations[0].frames[0].image = "missing".into();
        assert!(s.save(broken).is_err());
        assert_eq!(s.get(&a.id).unwrap(), a);
        assert!(!s.images_of(&a).unwrap().is_empty());
    }

    #[test]
    fn survives_reopen() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("sub/p.db");
        let id = {
            let s = Store::open(&path).unwrap();
            let c = builtin::create(&s).unwrap();
            s.save_settings(&Settings {
                max_pets: 7,
                ..Default::default()
            })
            .unwrap();
            let inst = |cid: &str| Instance {
                id: cid.into(),
                character_id: cid.into(),
                x: 1.0,
                y: 2.0,
            };
            s.save_instances(&[inst(&c.id), inst("deleted")]).unwrap();
            c.id
        };
        let s = Store::open(&path).unwrap();
        assert_eq!(s.settings().unwrap().max_pets, 7);
        assert_eq!(s.instances().unwrap().len(), 1);
        assert_eq!(s.get(&id).unwrap().id, id);
    }

    #[test]
    fn rejects_bad_images_and_newer_schema() {
        let s = Store::memory();
        assert!(s.put_image(b"not an image").is_err());
        let conn = Connection::open_in_memory().unwrap();
        conn.pragma_update(None, "user_version", 99).unwrap();
        assert!(Store::init(conn).is_err());
    }

    #[test]
    fn image_side_limit() {
        let s = Store::memory();
        let png = |w, h| crate::builtin::encode(&image::RgbaImage::new(w, h)).unwrap();
        assert!(s.put_image(&png(MAX_IMAGE_SIDE, MAX_IMAGE_SIDE)).is_ok());
        assert!(s.put_image(&png(MAX_IMAGE_SIDE + 1, 1)).is_err());
    }
}
