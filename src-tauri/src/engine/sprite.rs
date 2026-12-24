//! 프레임 이미지를 `UpdateLayeredWindow`에 바로 쓸 수 있는 GDI 비트맵으로 바꾼다.

use crate::error::Result;
use crate::model::Frame;
use image::{imageops, RgbaImage};
use std::ptr::null_mut;
use windows_sys::Win32::Graphics::Gdi::*;

const MAX_SIDE: f64 = 2048.0;

pub struct Sprite {
    pub bitmap: HBITMAP,
    pub width: i32,
    pub height: i32,
    pub anchor_x: f64,
    pub anchor_y: f64,
}

impl Drop for Sprite {
    fn drop(&mut self) {
        unsafe { DeleteObject(self.bitmap) };
    }
}

/// 알파를 미리 곱한 BGRA로 바꾼다.
fn premultiply(img: &RgbaImage) -> Vec<u8> {
    let mul = |c: u8, a: u8| ((c as u16 * a as u16 + 127) / 255) as u8;
    img.pixels()
        .flat_map(|p| [mul(p[2], p[3]), mul(p[1], p[3]), mul(p[0], p[3]), p[3]])
        .collect()
}

impl Sprite {
    pub fn bytes(&self) -> usize {
        self.width as usize * self.height as usize * 4
    }

    pub fn build(
        png: &[u8],
        frame: &Frame,
        scale: f64,
        mirrored: bool,
        pixelated: bool,
    ) -> Result<Self> {
        let src = image::load_from_memory(png)?.to_rgba8();
        let (sw, sh) = (src.width() as f64, src.height() as f64);
        let scale = scale.min(MAX_SIDE / sw).min(MAX_SIDE / sh);
        let (w, h) = (
            (sw * scale).round().max(1.0) as u32,
            (sh * scale).round().max(1.0) as u32,
        );
        let mut img = if (w, h) == src.dimensions() {
            src
        } else if pixelated && scale >= 1.0 {
            imageops::resize(&src, w, h, imageops::FilterType::Nearest)
        } else {
            imageops::resize(&src, w, h, imageops::FilterType::Triangle)
        };
        if mirrored {
            imageops::flip_horizontal_in_place(&mut img);
        }
        let ax = if mirrored {
            sw - frame.anchor_x
        } else {
            frame.anchor_x
        };
        let bitmap = create_bitmap(w as i32, h as i32, &premultiply(&img))?;
        Ok(Self {
            bitmap,
            width: w as i32,
            height: h as i32,
            anchor_x: ax * scale,
            anchor_y: frame.anchor_y * scale,
        })
    }
}

fn create_bitmap(w: i32, h: i32, bgra: &[u8]) -> Result<HBITMAP> {
    unsafe {
        let mut info: BITMAPINFO = std::mem::zeroed();
        info.bmiHeader.biSize = size_of::<BITMAPINFOHEADER>() as u32;
        info.bmiHeader.biWidth = w;
        info.bmiHeader.biHeight = -h; // 위에서 아래로
        info.bmiHeader.biPlanes = 1;
        info.bmiHeader.biBitCount = 32;
        info.bmiHeader.biCompression = BI_RGB;
        let mut bits = null_mut();
        let bitmap = CreateDIBSection(null_mut(), &info, DIB_RGB_COLORS, &mut bits, null_mut(), 0);
        if bitmap.is_null() || bits.is_null() {
            return Err(std::io::Error::last_os_error().into());
        }
        std::ptr::copy_nonoverlapping(bgra.as_ptr(), bits.cast::<u8>(), bgra.len());
        Ok(bitmap)
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use image::Rgba;

    #[test]
    fn premultiplies_to_bgra() {
        let img = RgbaImage::from_pixel(1, 1, Rgba([200, 100, 50, 128]));
        assert_eq!(premultiply(&img), vec![25, 50, 100, 128]);
    }

    #[test]
    fn mirrors_anchor_and_scales() {
        let png = crate::builtin::encode(&RgbaImage::new(10, 20)).unwrap();
        let f = Frame {
            image: String::new(),
            duration_ms: 100,
            anchor_x: 2.0,
            anchor_y: 20.0,
        };
        let s = Sprite::build(&png, &f, 3.0, true, true).unwrap();
        assert_eq!(
            (s.width, s.height, s.anchor_x, s.anchor_y),
            (30, 60, 24.0, 60.0)
        );
    }
}
