//! Zapis zmian. Każdy zapis najpierw robi kopię wszystkich plików, których dotyka.

use crate::{
    cfg::{self, Cfg, OUR_CFG, RELOAD, SMOKE},
    kv,
    steam::Paths,
};
use serde::{Deserialize, Serialize};
use std::{
    collections::BTreeMap,
    fs,
    path::{Path, PathBuf},
    time::{SystemTime, UNIX_EPOCH},
};

#[derive(Deserialize, Default)]
pub struct Changes {
    #[serde(default)]
    pub convars: BTreeMap<String, String>,
    #[serde(default)]
    pub binds: BTreeMap<String, String>,
    #[serde(default)]
    pub video: BTreeMap<String, String>,
}

#[derive(Serialize, Deserialize)]
struct SavedFile {
    path: PathBuf,
    /// Nazwa kopii. Brak oznacza, że pliku wtedy nie było.
    copy: Option<String>,
}

#[derive(Serialize)]
pub struct Backup {
    pub id: String,
    pub time: u64,
}

pub fn read_text(path: &Path) -> String {
    fs::read(path).map(|b| String::from_utf8_lossy(&b).into_owned()).unwrap_or_default()
}

/// Zapis przez plik tymczasowy, żeby przerwany zapis nie zostawił połowy konfigu.
pub fn write(path: &Path, data: &[u8]) -> Result<(), String> {
    let tmp = path.with_extension("konf_tmp");
    fs::write(&tmp, data)
        .and_then(|_| fs::rename(&tmp, path))
        .map_err(|e| format!("Nie mogę zapisać {}: {e}", path.display()))
}

fn backup_dir(data: &Path) -> PathBuf {
    data.join("kopie")
}

pub fn backup(paths: &Paths, data: &Path) -> Result<String, String> {
    let fail = |e: std::io::Error| format!("Nie udało się zrobić kopii, więc nic nie zmieniłem: {e}");
    let id = SystemTime::now().duration_since(UNIX_EPOCH).map_or(0, |d| d.as_millis()).to_string();
    let dir = backup_dir(data).join(&id);
    fs::create_dir_all(&dir).map_err(fail)?;
    let mut manifest = vec![];
    for path in [paths.game_cfg.join("autoexec.cfg"), paths.game_cfg.join(OUR_CFG), paths.user_cfg.join("cs2_video.txt")] {
        let name = path.file_name().unwrap_or_default().to_string_lossy().into_owned();
        let copy = path.is_file().then_some(name);
        if let Some(name) = &copy {
            fs::copy(&path, dir.join(name)).map_err(fail)?;
        }
        manifest.push(SavedFile { path, copy });
    }
    fs::write(dir.join("manifest.json"), serde_json::to_vec_pretty(&manifest).map_err(|e| e.to_string())?).map_err(fail)?;
    Ok(id)
}

pub fn backups(data: &Path) -> Vec<Backup> {
    let mut all: Vec<Backup> = fs::read_dir(backup_dir(data))
        .into_iter()
        .flatten()
        .flatten()
        .filter(|d| d.path().join("manifest.json").is_file())
        .filter_map(|d| {
            let id = d.file_name().into_string().ok()?;
            Some(Backup { time: id.parse::<u64>().ok()? / 1000, id })
        })
        .collect();
    all.sort_by(|a, b| b.id.cmp(&a.id));
    all
}

pub fn restore(paths: &Paths, data: &Path, id: &str, game_running: bool) -> Result<(), String> {
    if game_running {
        return Err("Zamknij CS2 przed przywróceniem kopii.".into());
    }
    if id.is_empty() || !id.chars().all(|c| c.is_ascii_digit()) {
        return Err("Nie ma takiej kopii.".into());
    }
    let dir = backup_dir(data).join(id);
    let manifest: Vec<SavedFile> = fs::read(dir.join("manifest.json"))
        .ok()
        .and_then(|b| serde_json::from_slice(&b).ok())
        .ok_or("Ta kopia jest uszkodzona.")?;
    // Najpierw wczytaj wszystko, żeby nie przywrócić tylko części.
    let mut files = vec![];
    for f in manifest {
        let content = match &f.copy {
            Some(name) => Some(fs::read(dir.join(name)).map_err(|e| format!("Ta kopia jest uszkodzona: {e}"))?),
            None => None,
        };
        files.push((f.path, content));
    }
    backup(paths, data)?;
    for (path, content) in files {
        match content {
            Some(bytes) => write(&path, &bytes)?,
            // Bez kopii oznacza: pliku nie było. Usuwamy tylko nasz własny.
            None if path.file_name().is_some_and(|n| n == OUR_CFG) && path.exists() => {
                fs::remove_file(&path).map_err(|e| e.to_string())?
            }
            None => {}
        }
    }
    Ok(())
}

/// Podmienia wartości w cs2_video.txt, zostawiając resztę pliku bez zmian.
fn patch_video(src: &str, changes: &BTreeMap<String, String>) -> Result<String, String> {
    let mut left: Vec<&String> = changes.keys().collect();
    let out = src
        .split_inclusive('\n')
        .map(|line| {
            let Some(e) = kv::entries(line).into_iter().next() else { return line.to_string() };
            let Some(new) = changes.get(&e.key) else { return line.to_string() };
            left.retain(|k| **k != e.key);
            let end = line.len() - line.trim_end_matches(['\r', '\n']).len();
            format!("\t\"{}\"\t\t\"{new}\"{}", e.key, &line[line.len() - end..])
        })
        .collect();
    match left.first() {
        Some(k) => Err(format!("Gra nie ma opcji {k}. Uruchom CS2 raz i spróbuj ponownie.")),
        None => Ok(out),
    }
}

/// Klawisze do przeładowania konfigu i smoka. Bierze tylko wolne.
fn add_service_binds(ours: &mut Cfg, taken: &BTreeMap<String, String>, commands: &[&str]) {
    for &command in commands {
        if ours.binds.values().any(|v| v == command) {
            continue;
        }
        let free = ["F6", "F7", "F5", "F4", "F3", "F2", "F1"].into_iter().find(|k| {
            let used = ours.binds.get(*k).or_else(|| taken.get(*k));
            used.is_none_or(|v| v.is_empty() || v == "<unbound>")
        });
        if let Some(key) = free {
            ours.binds.insert(key.into(), command.into());
        }
    }
}

pub fn apply(paths: &Paths, data: &Path, changes: Changes, taken: &BTreeMap<String, String>, game_running: bool) -> Result<(), String> {
    for (k, v) in changes.convars.iter().chain(&changes.binds).chain(&changes.video) {
        cfg::check(k, v)?;
    }
    if game_running && !changes.video.is_empty() {
        return Err("Zamknij CS2, żeby zapisać grafikę. Gra nadpisałaby te zmiany przy wyjściu.".into());
    }
    let video_path = paths.user_cfg.join("cs2_video.txt");
    let video = (!changes.video.is_empty())
        .then(|| patch_video(&read_text(&video_path), &changes.video))
        .transpose()?;

    backup(paths, data)?;

    if let Some(video) = video {
        write(&video_path, video.as_bytes())?;
    }
    if changes.convars.is_empty() && changes.binds.is_empty() {
        return Ok(());
    }
    write_cfg(paths, changes, taken, &[RELOAD, SMOKE])
}

/// Dodaje same klawisze aplikacji, bez zmiany ustawień.
pub fn add_keys(paths: &Paths, data: &Path, taken: &BTreeMap<String, String>, commands: &[&str]) -> Result<(), String> {
    backup(paths, data)?;
    write_cfg(paths, Changes::default(), taken, commands)
}

fn write_cfg(paths: &Paths, changes: Changes, taken: &BTreeMap<String, String>, commands: &[&str]) -> Result<(), String> {
    let our_path = paths.game_cfg.join(OUR_CFG);
    let mut ours = cfg::parse(&read_text(&our_path));
    ours.convars.extend(changes.convars);
    ours.binds.extend(changes.binds.into_iter().map(|(k, v)| (k.to_uppercase(), v)));
    add_service_binds(&mut ours, taken, commands);
    write(&our_path, cfg::render(&ours).as_bytes())?;

    let auto_path = paths.game_cfg.join("autoexec.cfg");
    let mut auto = fs::read(&auto_path).unwrap_or_default();
    if !cfg::has_command(&String::from_utf8_lossy(&auto), RELOAD) {
        auto.extend_from_slice(b"\r\n// Zadyma\r\nexec konfigurator\r\n");
        write(&auto_path, &auto)?;
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn setup(name: &str) -> (Paths, PathBuf) {
        let root = std::env::temp_dir().join(format!("konf-{name}-{}", std::process::id()));
        let _ = fs::remove_dir_all(&root);
        let paths = Paths { game_cfg: root.join("cfg"), user_cfg: root.join("user") };
        fs::create_dir_all(&paths.game_cfg).unwrap();
        fs::create_dir_all(&paths.user_cfg).unwrap();
        fs::write(paths.game_cfg.join("autoexec.cfg"), b"volume 1 // g\xb3os\r\nhost_writeconfig").unwrap();
        fs::write(paths.user_cfg.join("cs2_video.txt"), "\"video.cfg\"\r\n{\r\n\t\"setting.msaa_samples\"\t\t\"4\"\r\n\t\"setting.mat_vsync\"\t\t\"0\"\r\n}\r\n").unwrap();
        (paths, root.join("data"))
    }

    fn map(k: &str, v: &str) -> BTreeMap<String, String> {
        BTreeMap::from([(k.to_string(), v.to_string())])
    }

    #[test]
    fn saves_keeps_autoexec_and_restores_exactly() {
        let (p, data) = setup("apply");
        let auto = p.game_cfg.join("autoexec.cfg");
        let video = p.user_cfg.join("cs2_video.txt");
        let (auto_before, video_before) = (fs::read(&auto).unwrap(), fs::read(&video).unwrap());
        for value in ["0.4", "0.6"] {
            let c = Changes { convars: map("volume", value), binds: map("q", "slot8"), video: map("setting.msaa_samples", "2") };
            apply(&p, &data, c, &map("F6", "drop"), false).unwrap();
        }
        let after = fs::read(&auto).unwrap();
        assert!(after.starts_with(&auto_before), "stara treść, także nie-UTF-8, zostaje");
        assert_eq!(String::from_utf8_lossy(&after).matches(RELOAD).count(), 1);
        let ours = cfg::parse(&read_text(&p.game_cfg.join(OUR_CFG)));
        assert_eq!(ours.convars["volume"], "0.6");
        assert_eq!(ours.binds["Q"], "slot8");
        assert_eq!((ours.binds["F7"].as_str(), ours.binds["F5"].as_str()), (RELOAD, SMOKE));
        assert!(!ours.binds.contains_key("F6"), "zajęty klawisz zostaje");
        assert_eq!(read_text(&video), String::from_utf8_lossy(&video_before).replace("\"4\"", "\"2\""));

        let first = backups(&data).pop().unwrap().id;
        restore(&p, &data, &first, false).unwrap();
        assert_eq!(fs::read(&auto).unwrap(), auto_before);
        assert_eq!(fs::read(&video).unwrap(), video_before);
        assert!(!p.game_cfg.join(OUR_CFG).exists());
    }

    #[test]
    fn refuses_without_touching_files() {
        let (p, data) = setup("refuse");
        let video = || Changes { video: map("setting.msaa_samples", "2"), ..Default::default() };
        assert!(apply(&p, &data, video(), &BTreeMap::new(), true).is_err());
        let unknown = Changes { video: map("setting.nope", "2"), ..Default::default() };
        assert!(apply(&p, &data, unknown, &BTreeMap::new(), false).is_err());
        let bad = Changes { convars: map("volume", "1\"; quit"), ..Default::default() };
        assert!(apply(&p, &data, bad, &BTreeMap::new(), false).is_err());
        assert!(!p.game_cfg.join(OUR_CFG).exists() && backups(&data).is_empty());
        assert!(restore(&p, &data, "../x", false).is_err());
    }
}
