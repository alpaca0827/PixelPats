use serde::{Serialize, Serializer};

#[derive(Debug, thiserror::Error)]
pub enum Error {
    #[error("데이터베이스 오류: {0}")]
    Db(#[from] rusqlite::Error),
    #[error("파일 오류: {0}")]
    Io(#[from] std::io::Error),
    #[error("데이터 형식 오류: {0}")]
    Json(#[from] serde_json::Error),
    #[error("이미지 오류: {0}")]
    Image(#[from] image::ImageError),
    #[error("압축 파일 오류: {0}")]
    Zip(#[from] zip::result::ZipError),
    #[error("{0}")]
    Invalid(String),
}

impl Error {
    pub fn invalid(msg: impl Into<String>) -> Self {
        Self::Invalid(msg.into())
    }
}

/// 프런트엔드에는 사람이 읽을 수 있는 메시지만 전달한다.
impl Serialize for Error {
    fn serialize<S: Serializer>(&self, s: S) -> std::result::Result<S::Ok, S::Error> {
        s.serialize_str(&self.to_string())
    }
}

pub type Result<T> = std::result::Result<T, Error>;
