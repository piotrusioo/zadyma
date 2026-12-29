//! Paczka dla znajomych: jeden plik ze smokami, taktykami, celownikiem i HUD-em.
//! Plik przychodzi od kogoś innego, więc przyjmujemy tylko znane ustawienia i sprawdzone wartości.

use crate::{
    cfg,
    smokes::{self, Smoke, Tactic},
};
use serde::{Deserialize, Serialize};
use std::{
    collections::BTreeMap,
    fs,
    path::{Path, PathBuf},
};

const FORMAT: &str = "cs2-konfigurator";
const VERSION: u32 = 1;
/// Tylko wygląd: nic, co zmienia klawisze, czułość albo grafikę.
const ALLOWED: [&str; 11] = [
    "cl_crosshair", "cl_hud_", "cl_radar_", "viewmodel_", "hud_scaling", "safezonex", "safezoney", "cl_showloadout",
    "cl_teamcounter_playercount_instead_of_avatars", "cl_prefer_lefthanded", "cl_showhud",
];

#[derive(Serialize, Deserialize, Default)]
#[serde(default)]
pub struct Pack {
    format: String,
    version: u32,
    pub name: String,
    pub convars: BTreeMap<String, String>,
    pub smokes: Vec<Smoke>,
    pub stars: Vec<String>,
    pub tactics: Vec<Tactic>,
}

fn allowed(name: &str) -> bool {
    ALLOWED.iter().any(|p| if p.ends_with('_') || *p == "cl_crosshair" { name.starts_with(p) } else { name == *p })
}

/// Wygląd to same liczby i przełączniki.
fn plain(value: &str) -> bool {
    value.len() <= 24 && (matches!(value, "true" | "false") || value.parse::<f64>().is_ok_and(f64::is_finite))
}

impl Pack {
    fn check(&self) -> Result<(), String> {
        let bad = |what: &str| Err(format!("Ta paczka ma błędne dane ({what}), więc nic z niej nie wziąłem."));
        if self.format != FORMAT {
            return Err("To nie jest paczka z Zadymy.".into());
        }
        if self.version > VERSION {
            return Err("Ta paczka jest z nowszej wersji aplikacji. Zaktualizuj swoją.".into());
        }
        if self.convars.iter().any(|(k, v)| !allowed(k) || !plain(v) || cfg::check(k, v).is_err()) {
            return bad("ustawienia");
        }
        if !smokes::text(&self.name, 60) || self.stars.len() > 5000 || !self.stars.iter().all(|s| smokes::id(s)) {
            return bad("gwiazdki");
        }
        if self.smokes.len() > 2000 || !self.smokes.iter().all(Smoke::valid) {
            return bad("smoki");
        }
        if self.tactics.len() > 500 || !self.tactics.iter().all(Tactic::valid) {
            return bad("taktyki");
        }
        Ok(())
    }
}

pub fn read(text: &str) -> Result<Pack, String> {
    if text.len() > 4 << 20 {
        return Err("Ten plik jest za duży na paczkę.".into());
    }
    let pack: Pack = serde_json::from_str(text.trim_start_matches('\u{feff}')).map_err(|_| "To nie jest paczka z Zadymy.")?;
    pack.check()?;
    Ok(pack)
}

/// Zapisuje paczkę pod wolną nazwą, więc nigdy nie nadpisuje innego pliku.
pub fn write(dir: &Path, mut pack: Pack) -> Result<PathBuf, String> {
    pack.format = FORMAT.into();
    pack.version = VERSION;
    pack.convars.retain(|k, v| allowed(k) && plain(v));
    pack.check()?;
    let text = serde_json::to_vec_pretty(&pack).map_err(|e| e.to_string())?;
    let clean: String = pack.name.chars().map(|c| if c.is_alphanumeric() || c == ' ' || c == '-' { c } else { '_' }).collect();
    let base = if clean.trim().is_empty() { "Paczka CS2" } else { clean.trim() };
    for i in 1..1000 {
        let path = dir.join(if i == 1 { format!("{base}.cs2paczka") } else { format!("{base} ({i}).cs2paczka") });
        match fs::OpenOptions::new().write(true).create_new(true).open(&path) {
            Ok(mut f) => {
                std::io::Write::write_all(&mut f, &text).map_err(|e| e.to_string())?;
                return Ok(path);
            }
            Err(e) if e.kind() == std::io::ErrorKind::AlreadyExists => {}
            Err(e) => return Err(format!("Nie mogę zapisać paczki: {e}")),
        }
    }
    Err("Za dużo paczek o tej nazwie.".into())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn pack(convars: &[(&str, &str)]) -> String {
        let convars: BTreeMap<_, _> = convars.iter().copied().collect();
        serde_json::json!({"format": FORMAT, "version": 1, "name": "Ania", "convars": convars}).to_string()
    }

    #[test]
    fn takes_only_looks() {
        assert!(read(&pack(&[("cl_crosshair_length", "4"), ("cl_crosshairdot", "true"), ("viewmodel_offset_x", "-2.5"), ("hud_scaling", "0.9")])).is_ok());
        for (k, v) in [("sensitivity", "9"), ("hud_scaling_x", "1"), ("cl_crosshair_length", "4; quit"), ("cl_crosshairdot", "quit"), ("cl_hud_color", "1\nquit"), ("cl_hud_ color", "1")] {
            assert!(read(&pack(&[(k, v)])).is_err(), "{k} {v}");
        }
        assert!(read("{}").is_err() && read("nic").is_err());
        assert!(read(&pack(&[]).replace("\"version\":1", "\"version\":2")).is_err());
        assert!(read(&pack(&[]).replace("}", ",\"stars\":[\"../x\"]}")).is_err());
    }

    #[test]
    fn never_overwrites() {
        let dir = std::env::temp_dir().join(format!("konf-paczka-{}", std::process::id()));
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(&dir).unwrap();
        let make = || Pack { name: "a/b".into(), convars: BTreeMap::from([("hud_scaling".into(), "1".into()), ("volume".into(), "1".into())]), ..Default::default() };
        let (a, b) = (write(&dir, make()).unwrap(), write(&dir, make()).unwrap());
        assert!(a.ends_with("a_b.cs2paczka") && a != b);
        assert_eq!(read(&fs::read_to_string(b).unwrap()).unwrap().convars.len(), 1);
    }
}
