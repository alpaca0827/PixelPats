//! 참조 이미지로 그림을 만드는 외부 AI 서비스.
//! 무료 한도가 끝났거나 실패하면 다음 서비스로 넘어간다. 서비스를 더하려면 `Provider`와 `call`을 고친다.

use crate::error::{Error, Result};
use crate::keys::{self, Key};
use base64::{engine::general_purpose::STANDARD, Engine as _};
use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::time::Duration;

const MAX_REFERENCES: usize = 4;
/// Cloudflare는 가로세로가 512px보다 작은 참조 이미지만 받는다.
const MAX_REFERENCE_SIDE: u32 = 511;
const MAX_REFERENCE_BYTES: usize = 2 * 1024 * 1024;
const MAX_PROMPT_CHARS: usize = 4000;
const MAX_RESPONSE_BYTES: u64 = 40 * 1024 * 1024;
const OUTPUT_SIDE: u32 = 1024;
const TIMEOUT: Duration = Duration::from_secs(120);

/// 시험용 가짜 서버 주소. 개발용 데이터 폴더를 쓸 때만 읽는다.
const TEST_BASE_VAR: &str = "PIXELPOT_AI_BASE";

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum Provider {
    /// 사용자가 설치한 CLI. 키 대신 등록 여부로 구분한다.
    Codex,
    Cloudflare,
    Pollinations,
}

/// API 키를 쓰는 서비스를 시도하는 순서. 등록한 Codex가 있으면 그보다 먼저 쓴다.
const ORDER: [Provider; 2] = [Provider::Cloudflare, Provider::Pollinations];

impl Provider {
    fn key_name(self) -> &'static str {
        match self {
            Provider::Codex => "codex",
            Provider::Cloudflare => "cloudflare",
            Provider::Pollinations => "pollinations",
        }
    }
    fn label(self) -> &'static str {
        match self {
            Provider::Codex => "Codex",
            Provider::Cloudflare => "Cloudflare",
            Provider::Pollinations => "Pollinations",
        }
    }
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Request {
    pub prompt: String,
    /// Base64 PNG
    pub images: Vec<String>,
    pub seed: u32,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Generated {
    /// Base64 이미지. 형식은 서비스마다 다르다.
    pub image: String,
    pub provider: Provider,
    /// 앞선 서비스를 쓰지 못한 이유
    pub skipped: Vec<String>,
}

/// 키가 등록된 서비스를 시도하는 순서대로 돌려준다.
pub fn configured(codex: bool) -> Vec<Provider> {
    ready(codex).into_iter().map(|(p, _)| p).collect()
}

fn ready(codex: bool) -> Vec<(Provider, Key)> {
    let no_key = Key {
        account: String::new(),
        secret: String::new(),
    };
    codex
        .then_some((Provider::Codex, no_key))
        .into_iter()
        .chain(
            ORDER
                .into_iter()
                .filter_map(|p| keys::read(p.key_name()).map(|k| (p, k))),
        )
        .collect()
}

pub fn set_key(provider: Provider, account: &str, secret: &str) -> Result<()> {
    if !ORDER.contains(&provider) {
        return Err(Error::invalid("API 키를 쓰지 않는 서비스입니다."));
    }
    let (account, secret) = (account.trim(), secret.trim());
    if secret.is_empty() {
        return keys::delete(provider.key_name());
    }
    if secret.len() > 1000 || !secret.chars().all(|c| c.is_ascii_graphic()) {
        return Err(Error::invalid("API 키에 쓸 수 없는 문자가 있습니다."));
    }
    // 계정 ID는 주소에 들어가므로 형식을 확인한다.
    let is_id = account.len() == 32 && account.chars().all(|c| c.is_ascii_hexdigit());
    if provider == Provider::Cloudflare && !is_id {
        return Err(Error::invalid(
            "Cloudflare 계정 ID는 숫자와 a~f로 된 32자리입니다.",
        ));
    }
    keys::write(provider.key_name(), account, secret)
}

pub fn generate(request: Request, codex: bool) -> Result<Generated> {
    let images = check(&request)?;
    let base =
        std::env::var_os(crate::DATA_DIR_VAR).and_then(|_| std::env::var(TEST_BASE_VAR).ok());
    first_success(ready(codex), |p, key| match p {
        Provider::Codex => crate::codex::draw(&request.prompt, &images).map(|b| STANDARD.encode(b)),
        _ => call(p, key, &request, &images, base.as_deref()),
    })
}

fn first_success(
    ready: Vec<(Provider, Key)>,
    mut attempt: impl FnMut(Provider, &Key) -> std::result::Result<String, String>,
) -> Result<Generated> {
    if ready.is_empty() {
        return Err(Error::invalid(
            "등록된 AI가 없습니다. 설정에서 먼저 등록해 주세요.",
        ));
    }
    let mut skipped = Vec::new();
    for (provider, key) in &ready {
        match attempt(*provider, key) {
            Ok(image) => {
                return Ok(Generated {
                    image,
                    provider: *provider,
                    skipped,
                })
            }
            Err(reason) => skipped.push(format!("{}: {reason}", provider.label())),
        }
    }
    Err(Error::invalid(skipped.join("\n")))
}

fn check(request: &Request) -> Result<Vec<Vec<u8>>> {
    if request.images.is_empty() || request.images.len() > MAX_REFERENCES {
        return Err(Error::invalid(format!(
            "사진은 1장부터 {MAX_REFERENCES}장까지 쓸 수 있습니다."
        )));
    }
    if request.prompt.chars().count() > MAX_PROMPT_CHARS {
        return Err(Error::invalid("설명이 너무 깁니다."));
    }
    let bad = || Error::invalid("사진을 읽지 못했습니다.");
    request
        .images
        .iter()
        .map(|text| {
            let bytes = STANDARD.decode(text).map_err(|_| bad())?;
            let reader = image::ImageReader::with_format(
                std::io::Cursor::new(&bytes),
                image::ImageFormat::Png,
            );
            let (w, h) = reader.into_dimensions().map_err(|_| bad())?;
            if bytes.len() > MAX_REFERENCE_BYTES || w.max(h) > MAX_REFERENCE_SIDE {
                return Err(Error::invalid("사진이 너무 큽니다."));
            }
            Ok(bytes)
        })
        .collect()
}

fn agent() -> ureq::Agent {
    use ureq::tls::{RootCerts, TlsConfig, TlsProvider};
    ureq::Agent::config_builder()
        .timeout_global(Some(TIMEOUT))
        .http_status_as_error(false)
        // 키가 다른 주소로 넘어가지 않게 한다.
        .max_redirects(0)
        .tls_config(
            TlsConfig::builder()
                .provider(TlsProvider::NativeTls)
                .root_certs(RootCerts::PlatformVerifier)
                .build(),
        )
        .build()
        .into()
}

fn multipart(boundary: &str, fields: &[(&str, String)], files: &[(String, &[u8])]) -> Vec<u8> {
    let mut out = Vec::new();
    for (name, value) in fields {
        out.extend(
            format!("--{boundary}\r\nContent-Disposition: form-data; name=\"{name}\"\r\n\r\n{value}\r\n")
                .bytes(),
        );
    }
    for (name, bytes) in files {
        out.extend(
            format!("--{boundary}\r\nContent-Disposition: form-data; name=\"{name}\"; filename=\"reference.png\"\r\nContent-Type: image/png\r\n\r\n")
                .bytes(),
        );
        out.extend(*bytes);
        out.extend(b"\r\n");
    }
    out.extend(format!("--{boundary}--\r\n").bytes());
    out
}

fn call(
    provider: Provider,
    key: &Key,
    request: &Request,
    images: &[Vec<u8>],
    test_base: Option<&str>,
) -> std::result::Result<String, String> {
    let mut fields = vec![
        ("prompt", request.prompt.clone()),
        ("seed", (request.seed & 0x7fff_ffff).to_string()),
    ];
    let (url, files) = match provider {
        Provider::Codex => return Err("API로 부를 수 없는 서비스입니다.".into()),
        Provider::Cloudflare => {
            fields.push(("width", OUTPUT_SIDE.to_string()));
            fields.push(("height", OUTPUT_SIDE.to_string()));
            let base = test_base.unwrap_or("https://api.cloudflare.com");
            (
                format!(
                    "{base}/client/v4/accounts/{}/ai/run/@cf/black-forest-labs/flux-2-klein-4b",
                    key.account
                ),
                (0..)
                    .map(|i| format!("input_image_{i}"))
                    .zip(images)
                    .collect::<Vec<_>>(),
            )
        }
        Provider::Pollinations => {
            fields.push(("model", "black-forest-labs/flux.2-klein-4b".into()));
            fields.push(("size", format!("{OUTPUT_SIDE}x{OUTPUT_SIDE}")));
            fields.push(("response_format", "b64_json".into()));
            let base = test_base.unwrap_or("https://gen.pollinations.ai");
            (
                format!("{base}/v1/images/edits"),
                images.iter().map(|b| ("image".to_string(), b)).collect(),
            )
        }
    };
    let files: Vec<_> = files.into_iter().map(|(n, b)| (n, b.as_slice())).collect();
    let boundary = uuid::Uuid::new_v4().simple().to_string();
    let mut response = agent()
        .post(&url)
        .header("Authorization", format!("Bearer {}", key.secret))
        .header(
            "Content-Type",
            format!("multipart/form-data; boundary={boundary}"),
        )
        .send(&multipart(&boundary, &fields, &files)[..])
        .map_err(|e| match e {
            ureq::Error::Timeout(_) => "응답이 너무 늦습니다.".to_string(),
            _ => "연결하지 못했습니다. 인터넷 연결을 확인해 주세요.".to_string(),
        })?;
    let status = response.status().as_u16();
    let body = response
        .body_mut()
        .with_config()
        .limit(MAX_RESPONSE_BYTES)
        .read_to_vec()
        .map_err(|_| "응답을 끝까지 받지 못했습니다.".to_string())?;
    let json: Value = serde_json::from_slice(&body).unwrap_or(Value::Null);
    if !(200..300).contains(&status) || json["success"] == Value::Bool(false) {
        return Err(explain(provider, status, &json));
    }
    let image = match provider {
        Provider::Codex => None,
        Provider::Cloudflare => json["result"]["image"].as_str().or(json["image"].as_str()),
        Provider::Pollinations => json["data"][0]["b64_json"].as_str(),
    };
    image
        .filter(|s| !s.is_empty())
        .map(str::to_owned)
        .ok_or_else(|| "그림이 없는 응답을 받았습니다.".to_string())
}

/// 서비스의 오류를 사용자가 무엇을 해야 하는지 알 수 있는 말로 바꾼다.
fn explain(provider: Provider, status: u16, json: &Value) -> String {
    let code = json["errors"][0]["code"].as_i64().unwrap_or(0);
    match (provider, status, code) {
        (Provider::Cloudflare, _, 3036) => {
            "오늘의 무료 한도를 다 썼습니다. 매일 오전 9시(한국 시간)에 다시 채워집니다.".into()
        }
        (Provider::Cloudflare, _, 7003) => "계정 ID가 맞지 않습니다.".into(),
        (Provider::Cloudflare, 401 | 403, _) | (Provider::Cloudflare, _, 10000) => {
            "API 토큰이 맞지 않거나 Workers AI 권한이 없습니다.".into()
        }
        (Provider::Pollinations, 402, _) => "무료 잔액을 다 썼습니다.".into(),
        (Provider::Pollinations, 401 | 403, _) => "API 키가 맞지 않거나 권한이 없습니다.".into(),
        (_, 429, _) => "지금 요청이 많습니다. 잠시 뒤에 다시 시도해 주세요.".into(),
        _ => {
            let detail = json["errors"][0]["message"]
                .as_str()
                .or(json["error"]["message"].as_str())
                .unwrap_or("")
                .chars()
                .take(160)
                .collect::<String>();
            format!("오류가 났습니다 ({status}). {detail}")
                .trim()
                .into()
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;
    use std::io::{Read, Write};

    fn key() -> Key {
        Key {
            account: "0123456789abcdef0123456789abcdef".into(),
            secret: "test-key".into(),
        }
    }
    fn png(side: u32) -> Vec<u8> {
        crate::builtin::encode(&image::RgbaImage::new(side, side)).unwrap()
    }
    fn request(images: &[Vec<u8>]) -> Request {
        Request {
            prompt: "도트".into(),
            images: images.iter().map(|b| STANDARD.encode(b)).collect(),
            seed: u32::MAX,
        }
    }

    /// 요청 하나를 받아 정해진 응답을 돌려주고, 받은 요청을 넘겨주는 서버
    fn serve(status: u16, body: Value) -> (String, std::thread::JoinHandle<String>) {
        let listener = std::net::TcpListener::bind("127.0.0.1:0").unwrap();
        let base = format!("http://{}", listener.local_addr().unwrap());
        let thread = std::thread::spawn(move || {
            let (mut s, _) = listener.accept().unwrap();
            s.set_read_timeout(Some(Duration::from_secs(5))).unwrap();
            let (mut all, mut buf) = (Vec::new(), [0; 65536]);
            while !all.ends_with(b"--\r\n") {
                let n = s.read(&mut buf).unwrap();
                assert!(n > 0);
                all.extend(&buf[..n]);
            }
            let body = body.to_string();
            write!(
                s,
                "HTTP/1.1 {status} X\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{body}",
                body.len()
            )
            .unwrap();
            String::from_utf8_lossy(&all).into_owned()
        });
        (base, thread)
    }

    #[test]
    fn sends_references_to_each_service() {
        let images = vec![png(8), png(8)];
        let (base, seen) = serve(200, json!({"success": true, "result": {"image": "QUJD"}}));
        let r = request(&images);
        assert_eq!(
            call(Provider::Cloudflare, &key(), &r, &images, Some(&base)).unwrap(),
            "QUJD"
        );
        let seen = seen.join().unwrap();
        for part in [
            "/accounts/0123456789abcdef0123456789abcdef/ai/run/@cf/black-forest-labs/flux-2-klein-4b",
            "Bearer test-key",
            "name=\"input_image_0\"",
            "name=\"input_image_1\"",
        ] {
            assert!(seen.contains(part), "{part} 없음");
        }

        let (base, seen) = serve(200, json!({"data": [{"b64_json": "REVG"}]}));
        assert_eq!(
            call(Provider::Pollinations, &key(), &r, &images, Some(&base)).unwrap(),
            "REVG"
        );
        assert_eq!(seen.join().unwrap().matches("name=\"image\"").count(), 2);
    }

    #[test]
    fn explains_quota_and_moves_on() {
        let images = vec![png(8)];
        let r = request(&images);
        let (base, _seen) = serve(
            429,
            json!({"success": false, "errors": [{"code": 3036, "message": "quota"}]}),
        );
        let ready = vec![
            (Provider::Cloudflare, key()),
            (Provider::Pollinations, key()),
        ];
        let out = first_success(ready, |p, k| match p {
            Provider::Cloudflare => call(p, k, &r, &images, Some(&base)),
            _ => Ok("QUJD".into()),
        })
        .unwrap();
        assert_eq!(out.provider, Provider::Pollinations);
        assert!(out.skipped[0].contains("무료 한도"), "{:?}", out.skipped);

        let all_failed = first_success(vec![(Provider::Pollinations, key())], |p, _| {
            Err(explain(p, 402, &Value::Null))
        });
        assert!(all_failed.unwrap_err().to_string().contains("무료 잔액"));
        assert!(first_success(vec![], |_, _| unreachable!()).is_err());
    }

    #[test]
    fn rejects_bad_input() {
        assert!(check(&request(&[])).is_err());
        assert!(check(&request(&[png(512)])).is_err());
        assert!(check(&request(&[b"not a png".to_vec()])).is_err());
        assert!(check(&request(&vec![png(8); 5])).is_err());
        assert!(check(&request(&[png(511)])).is_ok());
        assert!(set_key(Provider::Cloudflare, "../../evil", "token").is_err());
        assert!(set_key(Provider::Codex, "", "token").is_err());
        assert!(set_key(Provider::Pollinations, "", "줄\n바꿈").is_err());
    }
}
