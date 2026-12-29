//! Aktualizacje z publicznych wydań na GitHubie. Aplikacja tylko pyta o numer najnowszej wersji
//! i nie wysyła o graczu niczego. Instalator uruchamia się dopiero po kliknięciu i sprawdzeniu sumy.

use crate::worth;
use serde::{Deserialize, Serialize};
use serde_json::Value;
use sha2::{Digest, Sha256};
use std::path::{Path, PathBuf};

pub const REPO: &str = "piotrusioo/zadyma";
const MAX: u64 = 400 << 20;

#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
pub struct Release {
    pub version: String,
    pub notes: String,
    url: String,
    size: u64,
    sha256: String,
}

#[derive(Serialize)]
pub struct Status {
    current: &'static str,
    /// Tylko gdy jest nowsza niż ta.
    newer: Option<Release>,
}

fn numbers(v: &str) -> Option<[u32; 3]> {
    let mut n = v.trim_start_matches('v').split('.').map(|p| p.parse().ok());
    let all = [n.next()??, n.next()??, n.next()??];
    n.next().is_none().then_some(all)
}

/// Bierze tylko instalator z naszego repozytorium, z sumą kontrolną podaną przez GitHuba.
fn pick(reply: &Value, current: &str) -> Option<Release> {
    let tag = reply["tag_name"].as_str()?;
    if reply["draft"] == true || reply["prerelease"] == true || numbers(tag)? <= numbers(current)? {
        return None;
    }
    let home = format!("https://github.com/{REPO}/releases/download/{tag}/");
    reply["assets"].as_array()?.iter().find_map(|a| {
        let url = a["browser_download_url"].as_str().filter(|u| u.starts_with(&home) && u.ends_with("-setup.exe"))?;
        let sha256 = a["digest"].as_str()?.strip_prefix("sha256:").filter(|d| d.len() == 64 && d.chars().all(|c| c.is_ascii_hexdigit()))?;
        let size = a["size"].as_u64().filter(|s| *s > 0 && *s < MAX)?;
        Some(Release {
            version: tag.trim_start_matches('v').into(),
            notes: reply["body"].as_str().unwrap_or_default().chars().take(600).collect(),
            url: url.into(),
            size,
            sha256: sha256.to_lowercase(),
        })
    })
}

pub fn check() -> Result<Status, String> {
    let current = env!("CARGO_PKG_VERSION");
    match worth::get(&format!("https://api.github.com/repos/{REPO}/releases/latest")) {
        Ok(reply) => Ok(Status { current, newer: pick(&reply, current) }),
        // Nie ma jeszcze żadnego wydania.
        Err(404) => Ok(Status { current, newer: None }),
        Err(403 | 429) => Err("GitHub prosi o przerwę. Spróbuj za godzinę.".into()),
        Err(_) => Err("Nie mogę sprawdzić aktualizacji. Sprawdź internet.".into()),
    }
}

fn verify(file: &Path, r: &Release) -> Result<(), String> {
    let bytes = std::fs::read(file).map_err(|e| e.to_string())?;
    let sum: String = Sha256::digest(&bytes).iter().map(|b| format!("{b:02x}")).collect();
    if bytes.len() as u64 == r.size && sum == r.sha256 { Ok(()) } else { Err("Pobrany plik jest uszkodzony, więc go nie uruchamiam. Spróbuj ponownie.".into()) }
}

/// Pobiera najnowszy instalator do własnego folderu i sprawdza go przed oddaniem ścieżki.
pub fn download(data: &Path) -> Result<PathBuf, String> {
    let release = check()?.newer.ok_or("Masz już najnowszą wersję.")?;
    let dir = data.join("aktualizacja");
    let _ = std::fs::remove_dir_all(&dir);
    std::fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    let file = dir.join("zadyma-setup.exe");
    let done = worth::curl()
        .args(["-q", "--silent", "--fail", "--location", "--proto", "=https", "--proto-redir", "=https", "--max-time", "900", "--output"])
        .arg(&file)
        .arg(&release.url)
        .status()
        .is_ok_and(|s| s.success());
    if !done {
        return Err("Nie udało się pobrać aktualizacji. Sprawdź internet i spróbuj ponownie.".into());
    }
    verify(&file, &release).inspect_err(|_| { let _ = std::fs::remove_file(&file); })?;
    Ok(file)
}

/// Pasek postępu bez pytań, potem ponowne uruchomienie aplikacji.
pub fn install(file: &Path) -> Result<(), String> {
    std::process::Command::new(file).args(["/P", "/R", "/UPDATE"]).spawn().map(|_| ()).map_err(|e| format!("Nie mogę uruchomić instalatora: {e}"))
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    fn reply(tag: &str, url: &str, digest: &str) -> Value {
        json!({ "tag_name": tag, "body": "Nowe smoki", "assets": [{ "browser_download_url": url, "digest": digest, "size": 3 }] })
    }

    #[test]
    fn takes_only_newer_checked_installers_from_our_repo() {
        let good = format!("https://github.com/{REPO}/releases/download/v1.2.0/Zadyma_1.2.0_x64-setup.exe");
        let sum = format!("sha256:{}", "a".repeat(64));
        assert_eq!(pick(&reply("v1.2.0", &good, &sum), "1.1.9").unwrap().version, "1.2.0");
        assert!(pick(&reply("v1.2.0", &good, &sum), "1.2.0").is_none());
        assert!(pick(&reply("v1.2.0", &good, &sum), "1.10.0").is_none());
        assert!(pick(&reply("v1.2.0", &good, ""), "1.0.0").is_none());
        assert!(pick(&reply("v1.2.0", &good.replace("github.com", "github.com.zle.pl"), &sum), "1.0.0").is_none());
        assert!(pick(&reply("v1.2.0", &good.replace(REPO, "ktos/inny"), &sum), "1.0.0").is_none());
        assert!(pick(&reply("nowa", &good, &sum), "1.0.0").is_none());
        assert!(pick(&json!({}), "1.0.0").is_none());
    }

    #[test]
    fn damaged_file_is_refused() {
        let file = std::env::temp_dir().join(format!("konf-akt-{}", std::process::id()));
        std::fs::write(&file, b"abc").unwrap();
        let mut r = Release { version: "1.0.0".into(), notes: String::new(), url: String::new(), size: 3, sha256: "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad".into() };
        assert!(verify(&file, &r).is_ok());
        r.sha256 = "0".repeat(64);
        assert!(verify(&file, &r).is_err());
        std::fs::remove_file(&file).unwrap();
    }
}
