//! Smoki zapisane przez gracza i plik, który przenosi go na miejsce rzutu.

use crate::store;
use serde::{Deserialize, Serialize};
use std::path::Path;

#[derive(Serialize, Deserialize, Clone)]
pub struct Smoke {
    pub id: String,
    pub map: String,
    pub name: String,
    pub throw: String,
    pub pos: [f64; 3],
    pub ang: [f64; 3],
    /// Miejsce lądowania w jednostkach gry, jeśli gracz je zaznaczył.
    pub land: Option<[f64; 2]>,
    /// T albo CT. Bez strony pasuje do obu.
    #[serde(default)]
    pub side: Option<String>,
    /// `flash` albo `molotov`. Bez rodzaju to smoke.
    #[serde(default)]
    pub kind: Option<String>,
}

/// Krótki tekst bez znaków sterujących.
pub fn text(t: &str, max: usize) -> bool {
    t.chars().count() <= max && !t.chars().any(char::is_control)
}

/// Identyfikator trafia do nazwy pliku ze zdjęciem.
pub fn id(t: &str) -> bool {
    !t.is_empty() && t.len() <= 60 && t.chars().all(|c| c.is_ascii_alphanumeric() || c == '-')
}

fn side(s: Option<&str>) -> bool {
    matches!(s, None | Some("T" | "CT"))
}

impl Smoke {
    pub fn valid(&self) -> bool {
        id(&self.id)
            && text(&self.map, 40) && text(&self.name, 80) && text(&self.throw, 80)
            && side(self.side.as_deref())
            && matches!(self.kind.as_deref(), None | Some("flash" | "molotov"))
            && self.pos.iter().chain(&self.ang).chain(self.land.iter().flatten()).all(|n| n.is_finite() && n.abs() < 1e5)
    }

    fn weapon(&self) -> &'static str {
        match self.kind.as_deref() {
            Some("flash") => "weapon_flashbang",
            Some("molotov") => "weapon_molotov",
            _ => "weapon_smokegrenade",
        }
    }
}

/// Kilka granatów razem, z podziałem na graczy.
#[derive(Serialize, Deserialize, Clone)]
pub struct Tactic {
    pub id: String,
    pub map: String,
    pub name: String,
    pub side: String,
    pub steps: Vec<Step>,
}

#[derive(Serialize, Deserialize, Clone)]
pub struct Step {
    /// Identyfikator granatu.
    pub throw: String,
    /// Gracz od 1 do 5.
    pub who: u8,
}

impl Tactic {
    pub fn valid(&self) -> bool {
        id(&self.id) && text(&self.map, 40) && text(&self.name, 80) && side(Some(&self.side))
            && self.steps.len() <= 20
            && self.steps.iter().all(|s| id(&s.throw) && (1..=5).contains(&s.who))
    }
}

pub fn tactics(data: &Path) -> Result<Vec<Tactic>, String> {
    match std::fs::read(data.join("taktyki.json")) {
        Ok(b) => serde_json::from_slice(&b).map_err(|e| format!("Plik z taktykami jest uszkodzony: {e}")),
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(vec![]),
        Err(e) => Err(e.to_string()),
    }
}

pub fn save_tactics(data: &Path, all: &[Tactic]) -> Result<(), String> {
    if !all.iter().all(Tactic::valid) {
        return Err("Ta taktyka ma błędne dane.".into());
    }
    std::fs::create_dir_all(data).map_err(|e| e.to_string())?;
    store::write(&data.join("taktyki.json"), &serde_json::to_vec_pretty(all).map_err(|e| e.to_string())?)
}

pub fn list(data: &Path) -> Result<Vec<Smoke>, String> {
    match std::fs::read(data.join("smoki.json")) {
        Ok(b) => serde_json::from_slice(&b).map_err(|e| format!("Plik ze smokami jest uszkodzony: {e}")),
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(vec![]),
        Err(e) => Err(e.to_string()),
    }
}

pub fn save(data: &Path, smokes: &[Smoke]) -> Result<(), String> {
    std::fs::create_dir_all(data).map_err(|e| e.to_string())?;
    store::write(&data.join("smoki.json"), &serde_json::to_vec_pretty(smokes).map_err(|e| e.to_string())?)
}

/// Pozycje zapisujemy jak `getpos`, czyli na wysokości oczu.
const EYES: f64 = 64.0;

fn script(s: &Smoke) -> Result<String, String> {
    if !s.pos.iter().chain(&s.ang).all(|n| n.is_finite()) {
        return Err("Ten smok ma błędną pozycję.".into());
    }
    let ([x, y, z], [p, w, r]) = (s.pos, s.ang);
    let weapon = s.weapon();
    // `setpos` ustawia stopy. Zapas 2 jednostek chroni przed utknięciem w podłodze.
    let feet = z - EYES + 2.0;
    Ok(format!(
        "// Dziala tylko na wlasnym serwerze z cheatami.\r\nsv_cheats 1\r\ngive {weapon}\r\nsetpos {x:.6} {y:.6} {feet:.6}\r\nsetang {p:.6} {w:.6} {r:.6}\r\nuse {weapon}\r\n"
    ))
}

/// Podgląd lotu i nieskończone granaty, żeby dało się od razu ćwiczyć. Gra pozwala na to tylko z `sv_cheats`.
const HELP: &str = "sv_infinite_ammo 1\r\nsv_grenade_trajectory_prac_pipreview 1\r\nsv_grenade_trajectory_prac_trailtime 8\r\nent_fire smokegrenade_projectile kill\r\n";

/// Starsze wersje zostawiały pliki z opóźnieniem. Nie używamy już żadnych opóźnień, więc je usuwamy.
fn drop_old(game_cfg: &Path) {
    for n in [7, 8, 10] {
        let _ = std::fs::remove_file(game_cfg.join(format!("konf_reka{n}.cfg")));
    }
}

pub fn load(game_cfg: &Path, s: &Smoke) -> Result<(), String> {
    drop_old(game_cfg);
    store::write(&game_cfg.join("konf_smok.cfg"), script(s)?.replacen("sv_cheats 1\r\n", &format!("sv_cheats 1\r\n{HELP}"), 1).as_bytes())
}

/// Nowa runda cofnęłaby gracza na resp, więc rozgrzewka trwa, a wyrzucenie botów nie kończy rundy.
const TRAINING: &str = "mp_ignore_round_win_conditions 1\r\nbot_kick\r\nmp_warmup_pausetimer 1\r\nmp_roundtime 60\r\nmp_roundtime_defuse 60\r\n";

/// Nazwa drużyny na własnym serwerze wraca do aplikacji przez GSI.
/// Dzięki temu wiadomo, który klawisz treningu został wciśnięty.
pub const SIGNAL: &str = "KONF";

/// Dwa pliki treningu: powtórka obecnego smoka i przejście do następnego.
pub fn train(game_cfg: &Path, current: Option<&Smoke>, next: &Smoke, step: u32) -> Result<(), String> {
    let file = |s: &Smoke, letter: char| {
        script(s).map(|t| t.replacen("sv_cheats 1\r\n", &format!("sv_cheats 1\r\n{TRAINING}{HELP}"), 1) + &format!("mp_teamname_1 \"{SIGNAL} {step} {letter}\"\r\n"))
    };
    drop_old(game_cfg);
    let again = file(current.unwrap_or(next), if current.is_some() { 'P' } else { 'N' })?;
    let forward = file(next, 'N')?;
    store::write(&game_cfg.join("konf_smok.cfg"), again.as_bytes())?;
    store::write(&game_cfg.join("konf_nast.cfg"), forward.as_bytes())
}

/// Po treningu klawisz następnego smoka nic już nie robi.
pub fn end_training(game_cfg: &Path) -> Result<(), String> {
    store::write(&game_cfg.join("konf_nast.cfg"), b"// Trening wylaczony w aplikacji.\r\n")
}

/// Gwiazdki i postępy.
#[derive(Serialize, Deserialize, Clone, Default)]
#[serde(default)]
pub struct Training {
    pub stars: Vec<String>,
    pub progress: std::collections::BTreeMap<String, Progress>,
}

#[derive(Serialize, Deserialize, Clone, Copy)]
pub struct Progress {
    pub level: u32,
    /// Milisekundy od 1970.
    pub last: f64,
}

pub fn training(data: &Path) -> Result<Training, String> {
    match std::fs::read(data.join("trening.json")) {
        Ok(b) => serde_json::from_slice(&b).map_err(|e| format!("Plik z gwiazdkami jest uszkodzony: {e}")),
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(Training::default()),
        Err(e) => Err(e.to_string()),
    }
}

pub fn save_training(data: &Path, t: &Training) -> Result<(), String> {
    std::fs::create_dir_all(data).map_err(|e| e.to_string())?;
    store::write(&data.join("trening.json"), &serde_json::to_vec_pretty(t).map_err(|e| e.to_string())?)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn script_has_only_numbers_from_the_smoke() {
        let s = Smoke { id: "1".into(), map: "de_mirage".into(), name: "x\nquit".into(), throw: "stoisz".into(), pos: [-31.915405, -1418.03125, -104.374969], ang: [-32.5, -116.9, 0.0], land: Some([5.0, 6.0]), side: None, kind: None };
        let t = script(&s).unwrap();
        assert!(t.contains("setpos -31.915405 -1418.031250 -166.374969"));
        assert!(!t.contains("quit"));
        assert!(t.contains("give weapon_smokegrenade") && t.contains("use weapon_smokegrenade") && !t.contains("exec"));
        let flash = script(&Smoke { kind: Some("flash".into()), ..s.clone() }).unwrap();
        assert!(flash.contains("give weapon_flashbang") && flash.contains("use weapon_flashbang"));
        let dir = std::env::temp_dir().join(format!("konf-trening-{}", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();
        train(&dir, Some(&s), &Smoke { pos: [1.0, 2.0, 3.0], ..s.clone() }, 7).unwrap();
        let (again, next) = (store::read_text(&dir.join("konf_smok.cfg")), store::read_text(&dir.join("konf_nast.cfg")));
        assert!(again.contains("setpos -31.9") && again.contains("mp_teamname_1 \"KONF 7 P\""));
        assert!(next.contains("setpos 1.0") && next.contains("mp_teamname_1 \"KONF 7 N\"") && !next.contains("quit"));
        end_training(&dir).unwrap();
        assert!(!store::read_text(&dir.join("konf_nast.cfg")).contains("setpos"));
        assert!(script(&Smoke { pos: [f64::NAN, 0.0, 0.0], ..s }).is_err());
    }
}
