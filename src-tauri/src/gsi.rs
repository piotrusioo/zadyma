//! Game State Integration: CS2 samo mówi aplikacji, na jakiej mapie jesteś i jaki jest wynik.

use crate::{csgo_dir, journal, smokes::SIGNAL, store};
use serde_json::Value;
use std::{
    io::Read,
    path::{Path, PathBuf},
    sync::atomic::{AtomicBool, Ordering},
    time::{SystemTime, UNIX_EPOCH},
};
use tauri::{AppHandle, Emitter};

const ADDRESS: &str = "127.0.0.1:47813";
const FILE: &str = "gamestate_integration_cs2konfigurator.cfg";

pub fn enabled(game_cfg: &Path) -> bool {
    game_cfg.join(FILE).is_file()
}

pub fn sends_results(game_cfg: &Path) -> bool {
    store::read_text(&game_cfg.join(FILE)).contains("player_match_stats")
}

/// Podpowiedzi na rundę: gra wysyła też broń i granaty, które gracz sam ma przy sobie.
pub fn sends_weapons(game_cfg: &Path) -> bool {
    store::read_text(&game_cfg.join(FILE)).contains("player_weapons")
}

/// Wyłączone podpowiedzi działają od razu, bez czekania na ponowne uruchomienie gry.
static HINTS: AtomicBool = AtomicBool::new(false);

pub fn set_hints(game_cfg: &Path, on: bool) -> Result<(), String> {
    write(game_cfg, on)?;
    HINTS.store(on, Ordering::Relaxed);
    if !on && let Some(m) = LIVE.lock().unwrap_or_else(|e| e.into_inner()).as_mut() {
        m.now = None;
    }
    Ok(())
}

pub fn enable(game_cfg: &Path) -> Result<(), String> {
    write(game_cfg, sends_weapons(game_cfg))
}

/// Prosimy tylko o dane samego gracza. Danych innych graczy (`allplayers`, `allgrenades`) nie ma tu nigdy.
fn write(game_cfg: &Path, weapons: bool) -> Result<(), String> {
    let mut wanted = vec!["provider", "map", "round", "player_id", "player_state", "player_match_stats"];
    if weapons {
        wanted.push("player_weapons");
    }
    let parts: String = wanted.iter().map(|p| format!("  \"{p}\" \"1\"\r\n")).collect();
    let text = format!(
        "\"Zadyma\"\r\n{{\r\n \"uri\" \"http://{ADDRESS}\"\r\n \"timeout\" \"5.0\"\r\n \"buffer\" \"0.1\"\r\n \"throttle\" \"0.2\"\r\n \"heartbeat\" \"10.0\"\r\n \"data\"\r\n {{\r\n{parts} }}\r\n}}\r\n"
    );
    store::write(&game_cfg.join(FILE), text.as_bytes())
}

pub fn map_name(v: &Value) -> Option<String> {
    let name = v.get("map")?.get("name")?.as_str()?.rsplit('/').next()?;
    (name.len() < 64 && name.chars().all(|c| c.is_ascii_alphanumeric() || c == '_')).then(|| name.to_string())
}

/// Sygnał z klawiszy treningu: numer kroku i litera (P: powtórka, N: następny).
fn signal(v: &Value) -> Option<(u32, String)> {
    ["team_ct", "team_t"].iter().find_map(|team| {
        let mut words = v.get("map")?.get(team)?.get("name")?.as_str()?.split(' ');
        let (SIGNAL, Some(step), Some(letter @ ("P" | "N"))) = (words.next()?, words.next(), words.next()) else { return None };
        Some((step.parse().ok()?, letter.to_string()))
    })
}

/// Trwający mecz. Czyta go też telefon.
pub static LIVE: std::sync::Mutex<Option<Match>> = std::sync::Mutex::new(None);

#[derive(serde::Serialize, Clone, Debug, PartialEq)]
pub struct Match {
    map: String,
    mode: String,
    /// Tylko z własnych danych gracza, nie z podglądu innych.
    side: Option<String>,
    /// Bieżąca runda, tylko przy włączonych podpowiedziach.
    now: Option<Now>,
}

/// Co gracz ma w tej rundzie. Wszystko widzi też na własnym ekranie.
#[derive(serde::Serialize, Clone, Debug, PartialEq)]
struct Now {
    /// Ile rund już było.
    round: u32,
    /// freezetime, live albo over.
    phase: String,
    money: u32,
    armor: u32,
    helmet: bool,
    /// Bez tego gra nie wczytała jeszcze nowych ustawień.
    carry: Option<Carry>,
}

#[derive(serde::Serialize, Clone, Debug, PartialEq, Default)]
struct Carry {
    rifle: bool,
    smoke: u32,
    flash: u32,
    molotov: u32,
}

fn carry(v: &Value) -> Option<Carry> {
    let mut c = Carry::default();
    for w in v.pointer("/player/weapons")?.as_object()?.values() {
        let text = |k: &str| w.get(k).and_then(Value::as_str).unwrap_or_default();
        c.rifle |= matches!(text("type"), "Rifle" | "SniperRifle");
        let count = w.get("ammo_reserve").and_then(Value::as_u64).unwrap_or(1).min(9) as u32;
        match text("name") {
            "weapon_smokegrenade" => c.smoke += count,
            "weapon_flashbang" => c.flash += count,
            "weapon_molotov" | "weapon_incgrenade" => c.molotov += count,
            _ => {}
        }
    }
    Some(c)
}

fn round_now(v: &Value) -> Option<Now> {
    let n = |p: &str| v.pointer(p).and_then(Value::as_u64).map(|n| n.min(100_000) as u32);
    let phase = v.pointer("/round/phase")?.as_str().filter(|p| matches!(*p, "freezetime" | "live" | "over"))?;
    // Martwy gracz niczego nie rzuci.
    if n("/player/state/health")? == 0 || v.pointer("/map/phase")?.as_str() == Some("warmup") {
        return None;
    }
    Some(Now {
        round: n("/map/round")?,
        phase: phase.into(),
        money: n("/player/state/money")?,
        armor: n("/player/state/armor")?,
        helmet: v.pointer("/player/state/helmet")?.as_bool()?,
        carry: carry(v),
    })
}

fn live_match(v: &Value, hints: bool) -> Option<Match> {
    let text = |p: &str| v.pointer(p).and_then(Value::as_str);
    let mode = text("/map/mode").filter(|m| journal::MODES.contains(m))?;
    if text("/map/phase") == Some("gameover") {
        return None;
    }
    let mine = text("/player/steamid").is_some_and(|id| Some(id) == text("/provider/steamid"));
    let side = text("/player/team").filter(|s| mine && matches!(*s, "CT" | "T"));
    Some(Match { map: map_name(v)?, mode: mode.into(), side: side.map(Into::into), now: if hints && side.is_some() { round_now(v) } else { None } })
}

fn now() -> u64 {
    SystemTime::now().duration_since(UNIX_EPOCH).map_or(0, |d| d.as_secs())
}

pub fn listen(app: AppHandle, data: PathBuf) {
    std::thread::spawn(move || {
        HINTS.store(csgo_dir(None).is_ok_and(|d| sends_weapons(&d.join("cfg"))), Ordering::Relaxed);
        // Zajęty port oznacza zwykle drugą kopię aplikacji; reszta działa bez tego.
        // KONF_GSI pozwala testom działać obok otwartej aplikacji.
        let address = std::env::var("KONF_GSI").unwrap_or_else(|_| ADDRESS.into());
        let Ok(server) = tiny_http::Server::http(address.as_str()) else { return };
        let mut game = journal::unfinished(&data, now());
        for mut req in server.incoming_requests() {
            // Gra nie wysyła Origin. Strona w przeglądarce tak, więc nic nie wpisze do dziennika.
            if req.headers().iter().any(|h| h.field.equiv("Origin")) {
                let _ = req.respond(tiny_http::Response::empty(403));
                continue;
            }
            let mut body = String::new();
            let _ = req.as_reader().take(1 << 20).read_to_string(&mut body);
            let _ = req.respond(tiny_http::Response::empty(200));
            let Ok(v) = serde_json::from_str::<Value>(&body) else { continue };
            if let Some(map) = map_name(&v) {
                let _ = app.emit("map", map);
            }
            let mut found = live_match(&v, HINTS.load(Ordering::Relaxed));
            let _ = app.emit("match", &found);
            {
                let mut live = LIVE.lock().unwrap_or_else(|e| e.into_inner());
                // Po śmierci gra pokazuje kolegę, więc strona zostaje z poprzedniego odczytu.
                if let (Some(new), Some(old)) = (&mut found, &*live)
                    && new.side.is_none() && new.map == old.map && new.mode == old.mode
                {
                    new.side = old.side.clone();
                }
                *live = found;
            }
            if let Some(s) = signal(&v) {
                let _ = app.emit("training", s);
            }
            if journal::step(&mut game, &v, now())
                && let Some(g) = &game
            {
                let _ = match journal::put(&data, g) {
                    Ok(()) => app.emit("games", ()),
                    Err(e) => app.emit("games_error", e),
                };
            }
        }
    });
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn reads_map_name_and_training_signal() {
        assert_eq!(map_name(&json!({"map": {"name": "de_mirage"}})).as_deref(), Some("de_mirage"));
        assert_eq!(map_name(&json!({"provider": {}})), None);
        assert_eq!(map_name(&json!({"map": {"name": "<img>"}})), None);
        let team = |n: &str| json!({"map": {"team_ct": {"score": 0}, "team_t": {"name": n}}});
        assert_eq!(signal(&team("KONF 12 P")), Some((12, "P".into())));
        assert_eq!(signal(&team("Vitality")), None);
        assert_eq!(signal(&team("KONF x N")), None);
    }

    #[test]
    fn reads_side_only_from_own_data() {
        let v = |me: &str, phase: &str, mode: &str| json!({"provider": {"steamid": "1"}, "map": {"name": "de_nuke", "mode": mode, "phase": phase}, "player": {"steamid": me, "team": "CT"}});
        assert_eq!(live_match(&v("1", "live", "competitive"), true).unwrap().side.as_deref(), Some("CT"));
        assert_eq!(live_match(&v("2", "live", "competitive"), true).unwrap().side, None);
        assert_eq!(live_match(&v("1", "gameover", "competitive"), true), None);
        assert_eq!(live_match(&v("1", "live", "deathmatch"), true), None);
        assert_eq!(live_match(&json!({"provider": {"steamid": "1"}}), true), None);
    }

    #[test]
    fn hints_use_only_own_things() {
        let v = |me: &str, health: u32| json!({"provider": {"steamid": "1"}, "map": {"name": "de_nuke", "mode": "competitive", "phase": "live", "round": 3}, "round": {"phase": "live"},
            "player": {"steamid": me, "team": "T", "state": {"health": health, "armor": 100, "helmet": true, "money": 450},
                "weapons": {"weapon_0": {"name": "weapon_knife_t", "type": "Knife"}, "weapon_1": {"name": "weapon_ak47", "type": "Rifle", "ammo_reserve": 90},
                    "weapon_2": {"name": "weapon_flashbang", "type": "Grenade", "ammo_reserve": 2}, "weapon_3": {"name": "weapon_smokegrenade", "type": "Grenade"}}}});
        let now = live_match(&v("1", 100), true).unwrap().now.unwrap();
        assert_eq!((now.round, now.money, now.carry), (3, 450, Some(Carry { rifle: true, smoke: 1, flash: 2, molotov: 0 })));
        assert_eq!(live_match(&v("1", 100), false).unwrap().now, None);
        assert_eq!(live_match(&v("2", 100), true).unwrap().now, None);
        assert_eq!(live_match(&v("1", 0), true).unwrap().now, None);
    }

    #[test]
    fn never_asks_for_other_players() {
        let dir = std::env::temp_dir().join(format!("zadyma-gsi-{}", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();
        write(&dir, true).unwrap();
        // Ponowne włączenie dziennika nie gasi podpowiedzi.
        enable(&dir).unwrap();
        let text = store::read_text(&dir.join(FILE));
        assert!(sends_weapons(&dir) && sends_results(&dir));
        for bad in ["allplayers", "allgrenades", "position", "bomb"] {
            assert!(!text.contains(bad), "{bad}");
        }
        write(&dir, false).unwrap();
        assert!(!sends_weapons(&dir));
        let _ = std::fs::remove_dir_all(&dir);
    }
}
