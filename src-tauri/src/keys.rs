//! AI 서비스의 API 키. Windows 자격 증명 관리자에만 두고 DB, 패키지, 프런트엔드로는 내보내지 않는다.

use crate::error::{Error, Result};
use std::ptr::null_mut;
use windows_sys::Win32::Foundation::{GetLastError, ERROR_NOT_FOUND};
use windows_sys::Win32::Security::Credentials::*;

pub struct Key {
    /// Cloudflare 계정 ID처럼 키와 함께 쓰는 값. 없으면 빈 문자열.
    pub account: String,
    pub secret: String,
}

fn wide(s: &str) -> Vec<u16> {
    s.encode_utf16().chain([0]).collect()
}

/// 개발용 데이터 폴더를 쓸 때는 설치된 앱의 키를 건드리지 않는다.
fn target(name: &str) -> Vec<u16> {
    let app = if std::env::var_os(crate::DATA_DIR_VAR).is_some() {
        "PixelPot-dev"
    } else {
        "PixelPot"
    };
    wide(&format!("{app}/{name}"))
}

pub fn read(name: &str) -> Option<Key> {
    let mut found: *mut CREDENTIALW = null_mut();
    unsafe {
        if CredReadW(target(name).as_ptr(), CRED_TYPE_GENERIC, 0, &mut found) == 0 {
            return None;
        }
        let c = &*found;
        let blob = if c.CredentialBlob.is_null() {
            &[]
        } else {
            std::slice::from_raw_parts(c.CredentialBlob, c.CredentialBlobSize as usize)
        };
        let secret = String::from_utf8_lossy(blob).into_owned();
        let mut account = String::new();
        if !c.UserName.is_null() {
            let len = (0..).take_while(|&i| *c.UserName.add(i) != 0).count();
            account = String::from_utf16_lossy(std::slice::from_raw_parts(c.UserName, len));
        }
        CredFree(found as _);
        Some(Key { account, secret })
    }
}

pub fn write(name: &str, account: &str, secret: &str) -> Result<()> {
    let (mut target, mut user) = (target(name), wide(account));
    let mut credential: CREDENTIALW = unsafe { std::mem::zeroed() };
    credential.Type = CRED_TYPE_GENERIC;
    credential.TargetName = target.as_mut_ptr();
    credential.UserName = user.as_mut_ptr();
    credential.CredentialBlob = secret.as_ptr() as *mut u8;
    credential.CredentialBlobSize = secret.len() as u32;
    credential.Persist = CRED_PERSIST_LOCAL_MACHINE;
    if unsafe { CredWriteW(&credential, 0) } == 0 {
        return Err(Error::invalid("API 키를 저장하지 못했습니다."));
    }
    Ok(())
}

pub fn delete(name: &str) -> Result<()> {
    let ok = unsafe { CredDeleteW(target(name).as_ptr(), CRED_TYPE_GENERIC, 0) } != 0;
    if ok || unsafe { GetLastError() } == ERROR_NOT_FOUND {
        Ok(())
    } else {
        Err(Error::invalid("API 키를 지우지 못했습니다."))
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn round_trip() {
        let name = format!("test-{}", uuid::Uuid::new_v4());
        assert!(read(&name).is_none());
        write(&name, "계정", "secret-1").unwrap();
        let key = read(&name).unwrap();
        delete(&name).unwrap();
        assert_eq!(
            (key.account.as_str(), key.secret.as_str()),
            ("계정", "secret-1")
        );
        assert!(read(&name).is_none());
        delete(&name).unwrap();
    }
}
