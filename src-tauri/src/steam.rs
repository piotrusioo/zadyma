//! Szukanie Steama, CS2 i konfigu gracza. Ten moduł TYLKO CZYTA.

use crate::{
    cfg::{self, Cfg, NEXT, OUR_CFG, RELOAD, SMOKE},
    gsi, kv,
    store::read_text as read,
};
use serde::Serialize;
use std::{
    collections::BTreeMap,
    fs,
    path::{Path, PathBuf},
    time::{SystemTime, UNIX_EPOCH},
};

const CS2_DIR: &str = r"steamapps\common\Counter-Strike Global Offensive\game\csgo\cfg";
pub const STEAM_ID_BASE: u64 = 76_561_197_960_265_728;
const CONVARS: &str = "cs2_user_convars_0_slot0.vcfg";

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Account {
    pub id: String,
    pub name: Option<String>,
    /// Sekundy od 1970, kiedy gra ostatnio zapisała konfig.
    pub last_used: u64,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct FoundConfig {
    pub game_cfg_dir: PathBuf,
    pub user_cfg_dir: PathBuf,
    pub has_autoexec: bool,
    pub game_running: bool,
    pub map_detection: bool,
    /// Gra wysyła też wyniki, potrzebne do dziennika.
    pub journal: bool,
    /// Podpowiedzi na rundę.
    pub hints: bool,
    /// Klawisz, który w grze wczytuje zapisane zmiany.
    pub reload_key: Option<String>,
    pub smoke_key: Option<String>,
    pub next_key: Option<String>,
    pub account: Account,
    pub accounts: Vec<Account>,
    pub convars: BTreeMap<String, String>,
    pub binds: BTreeMap<String, String>,
    pub video: BTreeMap<String, String>,
}

pub struct Paths {
    pub game_cfg: PathBuf,
    pub user_cfg: PathBuf,
}

#[cfg(windows)]
fn steam_root() -> Option<PathBuf> {
    // Testy na kopii konfigu; tylko w wersji deweloperskiej.
    #[cfg(debug_assertions)]
    if let Some(p) = std::env::var_os("KONF_STEAM") {
        return Some(p.into());
    }
    use winreg::{RegKey, enums::HKEY_CURRENT_USER};
    let path: String = RegKey::predef(HKEY_CURRENT_USER)
        .open_subkey(r"Software\Valve\Steam")
        .ok()?
        .get_value("SteamPath")
        .ok()?;
    Some(PathBuf::from(path)).filter(|p| p.is_dir())
}

#[cfg(not(windows))]
fn steam_root() -> Option<PathBuf> {
    None
}

fn values(path: &Path) -> BTreeMap<String, String> {
    kv::entries(&read(path)).into_iter().map(|e| (e.key, e.value)).collect()
}

fn find_game_cfg(steam: &Path) -> Option<PathBuf> {
    let libraries = kv::entries(&read(&steam.join("steamapps/libraryfolders.vdf")));
    std::iter::once(steam.to_path_buf())
        .chain(libraries.into_iter().filter(|e| e.key == "path").map(|e| PathBuf::from(e.value)))
        .map(|lib| lib.join(CS2_DIR))
        .find(|p| p.is_dir())
}

fn persona_name(login_users: &[kv::Entry], account_id: &str) -> Option<String> {
    let steam_id = (account_id.parse::<u64>().ok()? + STEAM_ID_BASE).to_string();
    login_users
        .iter()
        .find(|e| e.key == "PersonaName" && e.path.last() == Some(&steam_id))
        .map(|e| e.value.clone())
}

pub struct Person {
    pub id: String,
    pub name: String,
    /// Skrót obrazka na serwerze Steama.
    pub avatar: Option<String>,
}

/// Znajomi, których Steam zapisał na tym komputerze. Z pliku bierzemy tylko nazwy i obrazki.
pub fn friends(account_id: &str) -> Result<Vec<Person>, String> {
    if account_id.is_empty() || !account_id.chars().all(|c| c.is_ascii_digit()) {
        return Err("Nie znam numeru tego konta Steam.".into());
    }
    let steam = steam_root().ok_or("Nie znalazłem Steama na tym komputerze.")?;
    let found = people(&kv::entries(&read(&steam.join("userdata").join(account_id).join("config/localconfig.vdf"))), account_id);
    if found.is_empty() { Err("Steam nie zapisał na tym komputerze listy znajomych. Zaloguj się w Steamie i spróbuj ponownie.".into()) } else { Ok(found) }
}

fn people(entries: &[kv::Entry], me: &str) -> Vec<Person> {
    let mut all: BTreeMap<u32, BTreeMap<&str, &str>> = BTreeMap::new();
    for e in entries {
        // Dłuższe numery to grupy.
        if let [_, block, id] = e.path.as_slice()
            && block == "friends" && id != me && let Ok(id) = id.parse()
        {
            all.entry(id).or_default().insert(&e.key, &e.value);
        }
    }
    all.into_iter()
        .filter(|(_, p)| !p.contains_key("tag"))
        .filter_map(|(id, p)| {
            let avatar = p.get("avatar").filter(|a| a.len() == 40 && a.chars().all(|c| c.is_ascii_hexdigit()) && a.chars().any(|c| c != '0'));
            Some(Person { id: id.to_string(), name: p.get("name").filter(|n| !n.trim().is_empty())?.to_string(), avatar: avatar.map(|a| a.to_string()) })
        })
        .collect()
}

/// Konta, które mają konfig CS2, od ostatnio używanego.
fn accounts(steam: &Path) -> Vec<Account> {
    let logins = kv::entries(&read(&steam.join("config/loginusers.vdf")));
    let mut found: Vec<Account> = fs::read_dir(steam.join("userdata"))
        .into_iter()
        .flatten()
        .flatten()
        .filter_map(|dir| {
            let modified = fs::metadata(dir.path().join("730/local/cfg").join(CONVARS))
                .and_then(|m| m.modified())
                .unwrap_or(UNIX_EPOCH);
            let id = dir.file_name().into_string().ok()?;
            (modified > UNIX_EPOCH).then(|| Account {
                name: persona_name(&logins, &id),
                last_used: modified.duration_since(SystemTime::UNIX_EPOCH).map_or(0, |d| d.as_secs()),
                id,
            })
        })
        .collect();
    found.sort_by_key(|a| std::cmp::Reverse(a.last_used));
    found
}

fn locate(account_id: Option<String>) -> Result<(Paths, Account, Vec<Account>), String> {
    let steam = steam_root().ok_or("Nie znalazłem Steama na tym komputerze.")?;
    let game_cfg = find_game_cfg(&steam).ok_or("Steam jest, ale nie widzę zainstalowanego CS2.")?;
    let mut accounts = accounts(&steam);
    let index = match account_id {
        Some(id) => accounts.iter().position(|a| a.id == id),
        None => (!accounts.is_empty()).then_some(0),
    }
    .ok_or("Nie ma jeszcze konfigu gracza. Uruchom CS2 raz i spróbuj ponownie.")?;
    let account = accounts.remove(index);
    let user_cfg = steam.join("userdata").join(&account.id).join(r"730\local\cfg");
    Ok((Paths { game_cfg, user_cfg }, account, accounts))
}

pub fn paths(account_id: Option<String>) -> Result<Paths, String> {
    locate(account_id).map(|l| l.0)
}

/// Czy CS2 działa. Czyta tylko nazwy z listy programów, którą daje Windows.
/// Celowo nie otwiera procesu gry (bez `OpenProcess`), zobacz BEZPIECZENSTWO.md.
pub fn game_running() -> bool {
    #[cfg(debug_assertions)]
    if let Some(v) = std::env::var_os("KONF_GRA") {
        return v == "1";
    }
    running("cs2.exe")
}

fn running(wanted: &str) -> bool {
    use windows_sys::Win32::{
        Foundation::{CloseHandle, INVALID_HANDLE_VALUE},
        System::Diagnostics::ToolHelp::{CreateToolhelp32Snapshot, PROCESSENTRY32W, Process32FirstW, Process32NextW, TH32CS_SNAPPROCESS},
    };
    // SAFETY: struktura ma ustawiony rozmiar, a uchwyt do listy zamykamy przed wyjściem.
    unsafe {
        let list = CreateToolhelp32Snapshot(TH32CS_SNAPPROCESS, 0);
        if list == INVALID_HANDLE_VALUE {
            return false;
        }
        let mut entry: PROCESSENTRY32W = std::mem::zeroed();
        entry.dwSize = size_of::<PROCESSENTRY32W>() as u32;
        let mut more = Process32FirstW(list, &mut entry) != 0;
        let mut found = false;
        while more && !found {
            let len = entry.szExeFile.iter().position(|c| *c == 0).unwrap_or(entry.szExeFile.len());
            found = String::from_utf16_lossy(&entry.szExeFile[..len]).eq_ignore_ascii_case(wanted);
            more = Process32NextW(list, &mut entry) != 0;
        }
        CloseHandle(list);
        found
    }
}

/// Wartości w kolejności, w jakiej wczytuje je gra: jej pliki, autoexec, nasz plik.
fn effective(paths: &Paths) -> Cfg {
    let mut out = Cfg {
        convars: values(&paths.user_cfg.join("cs2_machine_convars.vcfg")),
        binds: BTreeMap::new(),
    };
    out.convars.extend(values(&paths.user_cfg.join(CONVARS)));
    let keys = values(&paths.user_cfg.join("cs2_user_keys_0_slot0.vcfg"));
    out.binds.extend(keys.into_iter().map(|(k, v)| (k.to_uppercase(), v)));

    let auto = read(&paths.game_cfg.join("autoexec.cfg"));
    let mut layers = vec![cfg::parse(&auto)];
    if cfg::has_command(&auto, RELOAD) {
        layers.push(cfg::parse(&read(&paths.game_cfg.join(OUR_CFG))));
    }
    for layer in layers {
        out.convars.extend(layer.convars);
        out.binds.extend(layer.binds);
    }
    out.binds.retain(|_, v| !v.is_empty() && v != "<unbound>");
    out
}

pub fn find(account_id: Option<String>) -> Result<FoundConfig, String> {
    let (paths, account, accounts) = locate(account_id)?;
    let Cfg { convars, binds } = effective(&paths);
    let key_for = |cmd: &str| binds.iter().find(|(_, v)| *v == cmd).map(|(k, _)| k.clone());
    Ok(FoundConfig {
        has_autoexec: paths.game_cfg.join("autoexec.cfg").is_file(),
        game_running: game_running(),
        map_detection: gsi::enabled(&paths.game_cfg),
        journal: gsi::sends_results(&paths.game_cfg),
        hints: gsi::sends_weapons(&paths.game_cfg),
        reload_key: key_for(RELOAD),
        smoke_key: key_for(SMOKE),
        next_key: key_for(NEXT),
        video: values(&paths.user_cfg.join("cs2_video.txt")),
        convars,
        binds,
        game_cfg_dir: paths.game_cfg,
        user_cfg_dir: paths.user_cfg,
        account,
        accounts,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn sees_running_programs_by_name() {
        let me = std::env::current_exe().unwrap().file_name().unwrap().to_string_lossy().to_uppercase();
        assert!(running(&me));
        assert!(!running("nie-ma-takiego-programu.exe"));
    }

    /// Kod aplikacji nie może otwierać innych procesów ani wysyłać klawiszy.
    #[test]
    fn reads_people_without_groups_and_me() {
        let hash = "a".repeat(40);
        let e = kv::entries(&format!(r#""UserLocalConfigStore" {{ "friends" {{ "7" {{ "name" "Ja" }} "8" {{ "name" "Ala" "avatar" "{hash}" "NameHistory" {{ "0" "Stara" }} }} "9" {{ "name" "Ola" "avatar" "../x" }} "103582791429521412" {{ "name" "Grupa" }} "10" {{ "name" "Klan" "tag" "K" }} "PersonaName" "Ja" }} "inne" {{ "11" {{ "name" "x" }} }} }}"#));
        let p: Vec<_> = people(&e, "7").into_iter().map(|p| (p.id, p.name, p.avatar)).collect();
        assert_eq!(p, [("8".into(), "Ala".into(), Some(hash)), ("9".into(), "Ola".into(), None)]);
        assert!(friends("../7").is_err());
    }

    #[test]
    fn never_touches_other_processes() {
        for file in std::fs::read_dir("src").unwrap() {
            let path = file.unwrap().path();
            let text = std::fs::read_to_string(&path).unwrap();
            for bad in ["OpenProcess", "ReadProcessMemory", "WriteProcessMemory", "CreateRemoteThread", "SetWindowsHookEx", "SendInput", "keybd_event", "GetAsyncKeyState"] {
                let uses = text.lines().filter(|l| l.contains(&format!("{bad}(")) || l.contains(&format!("{bad},"))).count();
                assert_eq!(uses, 0, "{bad} w {}", path.display());
            }
        }
    }

    /// Wymaga zainstalowanego CS2: `cargo test -- --ignored --nocapture`
    #[test]
    #[ignore]
    fn finds_real_config() {
        let c = find(None).unwrap();
        println!(
            "cfg: {:?}\nautoexec: {}\ninnych kont: {}\nustawienia: {}, bindy: {}, grafika: {}",
            c.game_cfg_dir, c.has_autoexec, c.accounts.len(), c.convars.len(), c.binds.len(), c.video.len()
        );
        assert!(c.convars.contains_key("cl_crosshair_length"));
        assert!(!c.binds.is_empty());
        assert!(c.video.contains_key("setting.msaa_samples"));
    }
}
