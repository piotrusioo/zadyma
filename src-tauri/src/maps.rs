//! Mapki radaru i widoki map prosto z plików zainstalowanej gry, więc aplikacja nie rozdaje grafik Valve.

use crate::kv;
use serde::Serialize;
use std::{
    fs::File,
    io::{Read, Seek, SeekFrom},
    path::Path,
};

const MAX_FILE: usize = 64 << 20;

fn u16_at(b: &[u8], p: usize) -> Option<usize> {
    Some(u16::from_le_bytes(b.get(p..p + 2)?.try_into().ok()?) as usize)
}
fn u32_at(b: &[u8], p: usize) -> Option<usize> {
    Some(u32::from_le_bytes(b.get(p..p + 4)?.try_into().ok()?) as usize)
}
fn text<'a>(b: &'a [u8], p: &mut usize) -> Option<&'a [u8]> {
    let rest = b.get(*p..)?;
    let len = rest.iter().position(|c| *c == 0)?;
    *p += len + 1;
    Some(&rest[..len])
}

/// Czyta jeden plik z archiwum pak01 gry.
pub fn game_file(csgo: &Path, dir: &str, name: &str, ext: &str) -> Option<Vec<u8>> {
    let index = std::fs::read(csgo.join("pak01_dir.vpk")).ok()?;
    let header = if u32_at(&index, 4)? == 2 { 28 } else { 12 };
    let data_start = header + u32_at(&index, 8)?;
    let mut p = header;
    loop {
        let e = text(&index, &mut p)?;
        if e.is_empty() {
            return None;
        }
        loop {
            let d = text(&index, &mut p)?;
            if d.is_empty() {
                break;
            }
            loop {
                let n = text(&index, &mut p)?;
                if n.is_empty() {
                    break;
                }
                let (preload, archive) = (u16_at(&index, p + 4)?, u16_at(&index, p + 6)?);
                let (offset, len) = (u32_at(&index, p + 8)?, u32_at(&index, p + 12)?);
                p += 18;
                let head = index.get(p..p + preload)?;
                p += preload;
                if e != ext.as_bytes() || d != dir.as_bytes() || n != name.as_bytes() || len > MAX_FILE {
                    continue;
                }
                let mut out = head.to_vec();
                if archive == 0x7fff {
                    out.extend_from_slice(index.get(data_start + offset..data_start + offset + len)?);
                } else {
                    let mut f = File::open(csgo.join(format!("pak01_{archive:03}.vpk"))).ok()?;
                    f.seek(SeekFrom::Start(offset as u64)).ok()?;
                    f.take(len as u64).read_to_end(&mut out).ok()?;
                }
                return Some(out);
            }
        }
    }
}

/// Rozpakowuje teksturę BGRA8888 (z LZ4 lub bez) i zwraca PNG.
fn texture_to_png(b: &[u8]) -> Option<Vec<u8>> {
    let body = u32_at(b, 0)?;
    let blocks = 8 + u32_at(b, 8)?;
    let data = (0..u32_at(b, 12)?).find_map(|i| {
        let q = blocks + i * 12;
        (b.get(q..q + 4)? == b"DATA").then(|| Some(q + 4 + u32_at(b, q + 4)?))?
    })?;
    let (w, h, format) = (u16_at(b, data + 20)?, u16_at(b, data + 22)?, *b.get(data + 26)?);
    let size = w * h * 4;
    if format != 28 || size == 0 || size > MAX_FILE {
        return None;
    }
    let raw = b.get(body..)?;
    let mut px = if raw.len() >= size { raw[..size].to_vec() } else { lz4_flex::block::decompress(raw, size).ok()? };
    if px.len() != size {
        return None;
    }
    px.chunks_exact_mut(4).for_each(|c| c.swap(0, 2));
    let mut out = vec![];
    let mut enc = png::Encoder::new(&mut out, w as u32, h as u32);
    enc.set_color(png::ColorType::Rgba);
    enc.set_depth(png::BitDepth::Eight);
    enc.write_header().ok()?.write_image_data(&px).ok()?;
    Some(out)
}

fn valid(map: &str) -> bool {
    !map.is_empty() && map.chars().all(|c| c.is_ascii_alphanumeric() || c == '_')
}

pub fn radar(csgo: &Path, map: &str) -> Option<Vec<u8>> {
    valid(map).then_some(())?;
    texture_to_png(&game_file(csgo, "panorama/images/overheadmaps", &format!("{map}_radar_psd"), "vtex_c")?)
}

/// Widok mapy z ekranu ładowania. Gra trzyma go jako gotowy PNG w pliku tekstury.
pub fn view(csgo: &Path, name: &str) -> Option<Vec<u8>> {
    valid(name).then_some(())?;
    let b = game_file(csgo, "panorama/images/map_icons/screenshots/1080p", &format!("{name}_png"), "vtex_c")?;
    let png = b.get(u32_at(&b, 0)?..)?;
    png.starts_with(b"\x89PNG\r\n\x1a\n").then(|| png.to_vec())
}

#[derive(Serialize)]
pub struct Overview {
    x: f64,
    y: f64,
    scale: f64,
}

pub fn overview(csgo: &Path, map: &str) -> Option<Overview> {
    valid(map).then_some(())?;
    let src = game_file(csgo, "resource/overviews", map, "txt")?;
    let entries = kv::entries(&String::from_utf8_lossy(&src));
    let num = |k: &str| entries.iter().find(|e| e.key == k)?.value.trim().parse().ok();
    Some(Overview { x: num("pos_x")?, y: num("pos_y")?, scale: num("scale")? })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn broken_texture_is_not_a_panic() {
        assert!(texture_to_png(&[]).is_none());
        assert!(texture_to_png(&[255; 64]).is_none());
    }

    #[test]
    #[ignore]
    fn reads_every_map_from_real_game() {
        let paths = crate::steam::paths(None).unwrap();
        let csgo = paths.game_cfg.parent().unwrap();
        for m in ["de_mirage", "de_dust2", "de_inferno", "de_nuke", "de_ancient", "de_anubis", "de_overpass", "de_train", "de_cache"] {
            println!("{m}: {:?} bajtów, przelicznik: {}", radar(csgo, m).map(|p| p.len()), overview(csgo, m).is_some());
        }
        assert!(radar(csgo, "de_mirage").is_some());
        for v in ["de_mirage_1", "de_dust2_2", "de_inferno", "de_nuke_1", "de_ancient_3", "de_anubis_3", "de_overpass_1", "de_train_2", "de_cache_1"] {
            assert!(view(csgo, v).is_some(), "{v}");
        }
    }
}
