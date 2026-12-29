//! Dziennik gier: składa mecz z tego, co CS2 samo wysyła przez Game State Integration.

use crate::store;
use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::path::Path;

#[derive(Serialize, Deserialize, Clone, Default, Debug, PartialEq)]
pub struct Totals {
    pub kills: u32,
    pub assists: u32,
    pub deaths: u32,
    pub mvps: u32,
}

#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
pub struct Round {
    pub n: u32,
    /// Strona gracza w tej rundzie: CT albo T.
    pub side: String,
    pub won: bool,
    pub kills: u32,
    pub deaths: u32,
    pub headshots: u32,
}

#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
pub struct Game {
    /// Początek meczu w sekundach od 1970.
    pub id: u64,
    pub end: u64,
    pub map: String,
    pub mode: String,
    pub side: String,
    /// Wynik: moja drużyna i przeciwnicy.
    pub score: [u32; 2],
    pub totals: Totals,
    pub rounds: Vec<Round>,
    pub done: bool,
    track: Track,
}

#[derive(Serialize, Deserialize, Clone, Default, Debug, PartialEq)]
struct Track {
    /// Suma na początku rundy.
    base: Totals,
    rebase: bool,
    /// Ostatnia runda czeka na zabójstwa po jej końcu.
    open: bool,
    headshots: u32,
    ct: u32,
    t: u32,
}

/// Tryby z rundami i drużynami.
pub const MODES: [&str; 4] = ["competitive", "premier", "scrimcomp2v2", "casual"];

fn num(v: &Value, path: &str) -> Option<u32> {
    v.pointer(path)?.as_i64().map(|n| n.clamp(0, 100_000) as u32)
}

fn text<'a>(v: &'a Value, path: &str) -> Option<&'a str> {
    v.pointer(path)?.as_str()
}

/// Dokłada jedną wiadomość z gry do meczu. Zwraca, czy zmieniło się coś do zapisania.
pub fn step(current: &mut Option<Game>, v: &Value, now: u64) -> bool {
    let (Some(map), Some(mode), Some(phase)) = (crate::gsi::map_name(v), text(v, "/map/mode"), text(v, "/map/phase")) else { return false };
    let (Some(ct), Some(t)) = (num(v, "/map/team_ct/score"), num(v, "/map/team_t/score")) else { return false };
    if !MODES.contains(&mode) {
        return false;
    }
    if phase == "warmup" {
        *current = None;
        return false;
    }
    // Po śmierci gra wysyła dane obserwowanego gracza, więc patrzymy tylko na własne.
    let mine = text(v, "/player/steamid").is_some_and(|id| Some(id) == text(v, "/provider/steamid"));
    let side = text(v, "/player/team").filter(|s| mine && (*s == "CT" || *s == "T"));
    let totals = (mine && side.is_some()).then(|| {
        let n = |k: &str| num(v, &format!("/player/match_stats/{k}"));
        Some(Totals { kills: n("kills")?, assists: n("assists")?, deaths: n("deaths")?, mvps: n("mvps")? })
    }).flatten();
    let round_phase = text(v, "/round/phase").unwrap_or_default();

    if current.as_ref().is_some_and(|g| g.map != map || g.mode != mode || ct + t < g.track.ct + g.track.t || (g.done && phase != "gameover")) {
        *current = None;
    }
    if current.is_none() {
        let (Some(side), Some(totals)) = (side, &totals) else { return false };
        if phase == "gameover" {
            return false;
        }
        *current = Some(Game {
            id: now, end: now, map, mode: mode.into(), side: side.into(), score: [0, 0], totals: totals.clone(), rounds: vec![], done: false,
            track: Track { base: totals.clone(), ct, t, ..Default::default() },
        });
    }
    let Some(g) = current else { return false };
    if g.done {
        return false;
    }
    let mut changed = false;

    let gained = (ct + t) - (g.track.ct + g.track.t);
    if gained > 0 {
        let winner = text(v, "/round/win_team").map(str::to_uppercase).filter(|w| w == "CT" || w == "T")
            .or_else(|| (ct == g.track.ct).then(|| "T".into()).or((t == g.track.t).then(|| "CT".into())));
        g.track.open = false;
        // Przy przerwie w danych nie zgadujemy, co się działo w brakujących rundach.
        if let (1, Some(winner)) = (gained, winner) {
            g.rounds.push(Round { n: ct + t, won: winner == g.side, side: g.side.clone(), kills: 0, deaths: 0, headshots: 0 });
            g.track.open = true;
        }
        (g.track.ct, g.track.t, g.track.rebase) = (ct, t, true);
        g.end = now;
        changed = true;
    }
    if let Some(side) = side {
        g.side = side.into();
    }
    if let Some(totals) = totals {
        let new_round = g.track.rebase && matches!(round_phase, "freezetime" | "live") && phase != "gameover";
        if !new_round {
            g.track.headshots = g.track.headshots.max(num(v, "/player/state/round_killhs").unwrap_or(0));
        }
        if g.track.open && let Some(last) = g.rounds.last_mut() {
            let before = last.clone();
            last.kills = totals.kills.saturating_sub(g.track.base.kills);
            last.deaths = totals.deaths.saturating_sub(g.track.base.deaths);
            last.headshots = g.track.headshots.min(last.kills);
            changed |= *last != before;
        }
        if new_round {
            g.track = Track { base: totals.clone(), ct, t, ..Default::default() };
        }
        g.totals = totals;
    }
    g.score = if g.side == "CT" { [ct, t] } else { [t, ct] };
    if phase == "gameover" {
        (g.done, g.end, changed) = (true, now, true);
    }
    changed && !g.rounds.is_empty()
}

const FILE: &str = "gry.json";
/// Mecz zapisuje się w tle, więc usuwanie nie może wejść mu w środek.
static LOCK: std::sync::Mutex<()> = std::sync::Mutex::new(());

pub fn list(data: &Path) -> Result<Vec<Game>, String> {
    match std::fs::read(data.join(FILE)) {
        Ok(b) => serde_json::from_slice(&b).map_err(|e| format!("Plik dziennika jest uszkodzony: {e}")),
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(vec![]),
        Err(e) => Err(e.to_string()),
    }
}

fn save(data: &Path, games: &[Game]) -> Result<(), String> {
    std::fs::create_dir_all(data).map_err(|e| e.to_string())?;
    store::write(&data.join(FILE), &serde_json::to_vec(games).map_err(|e| e.to_string())?)
}

/// Najnowsze na początku. Uszkodzonego pliku nie nadpisuje.
pub fn put(data: &Path, game: &Game) -> Result<(), String> {
    let _lock = LOCK.lock();
    let mut games = list(data)?;
    match games.iter_mut().find(|g| g.id == game.id) {
        Some(g) => *g = game.clone(),
        None => games.insert(0, game.clone()),
    }
    save(data, &games)
}

pub fn delete(data: &Path, id: u64) -> Result<Vec<Game>, String> {
    let _lock = LOCK.lock();
    let mut games = list(data)?;
    games.retain(|g| g.id != id);
    save(data, &games)?;
    Ok(games)
}

/// Mecz przerwany zamknięciem aplikacji, do którego można jeszcze wrócić.
pub fn unfinished(data: &Path, now: u64) -> Option<Game> {
    list(data).ok()?.into_iter().next().filter(|g| !g.done && now.saturating_sub(g.end) < 3600)
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[allow(clippy::too_many_arguments)]
    fn msg(phase: &str, round: &str, ct: u32, t: u32, win: Option<&str>, me: bool, team: &str, k: u32, d: u32, hs: u32) -> Value {
        json!({"provider": {"steamid": "1"}, "map": {"name": "de_nuke", "mode": "competitive", "phase": phase, "team_ct": {"score": ct}, "team_t": {"score": t}},
            "round": {"phase": round, "win_team": win},
            "player": {"steamid": if me { "1" } else { "2" }, "team": team, "state": {"round_killhs": hs}, "match_stats": {"kills": k, "assists": 0, "deaths": d, "mvps": 0}}})
    }

    #[test]
    fn builds_a_match_with_death_spectating_and_side_swap() {
        let mut g = None;
        let play = [
            msg("warmup", "live", 0, 0, None, true, "CT", 9, 9, 0),
            msg("live", "freezetime", 0, 0, None, true, "CT", 0, 0, 0),
            msg("live", "live", 0, 0, None, true, "CT", 2, 0, 1),
            msg("live", "over", 1, 0, Some("CT"), true, "CT", 2, 0, 1),
            msg("live", "over", 1, 0, Some("CT"), true, "CT", 3, 0, 1), // zabójstwo po końcu rundy
            msg("live", "freezetime", 1, 0, None, true, "CT", 3, 0, 0),
            msg("live", "live", 1, 0, None, false, "CT", 20, 5, 4), // śmierć i podgląd kolegi
            msg("live", "over", 1, 1, Some("T"), false, "CT", 20, 5, 4),
            msg("live", "freezetime", 1, 1, None, true, "T", 4, 1, 0), // zmiana stron
            msg("live", "over", 1, 2, Some("T"), true, "T", 5, 1, 1),
            msg("gameover", "over", 1, 2, Some("T"), true, "T", 5, 1, 1),
            msg("gameover", "over", 1, 2, Some("T"), false, "CT", 20, 5, 4),
        ];
        let saves = play.iter().enumerate().filter(|(i, m)| step(&mut g, m, 100 + *i as u64)).count();
        assert!(saves >= 3);
        let g = g.unwrap();
        assert_eq!((g.score, g.totals.kills, g.done, g.end), ([2, 1], 5, true, 110));
        let short: Vec<_> = g.rounds.iter().map(|r| (r.n, r.side.as_str(), r.won, r.kills, r.deaths, r.headshots)).collect();
        assert_eq!(short, [(1, "CT", true, 3, 0, 1), (2, "CT", false, 1, 1, 0), (3, "T", true, 1, 0, 1)]);
    }

    #[test]
    fn new_match_gap_and_other_modes() {
        let mut g = None;
        step(&mut g, &msg("live", "live", 5, 5, None, true, "CT", 7, 3, 0), 1);
        // Trzy rundy bez danych: nie zgadujemy ich.
        assert!(!step(&mut g, &msg("live", "live", 8, 5, None, true, "CT", 9, 3, 0), 2));
        step(&mut g, &msg("live", "over", 9, 5, Some("CT"), true, "CT", 10, 3, 0), 3);
        let r = &g.as_ref().unwrap().rounds;
        assert_eq!((r.len(), r[0].n, r[0].kills), (1, 14, 1));
        step(&mut g, &msg("live", "freezetime", 0, 0, None, true, "T", 0, 0, 0), 4);
        assert_eq!((g.as_ref().unwrap().id, g.as_ref().unwrap().rounds.len()), (4, 0));
        let mut dm = msg("live", "live", 1, 0, None, true, "T", 0, 0, 0);
        dm["map"]["mode"] = json!("deathmatch");
        let mut none = None;
        assert!(!step(&mut none, &dm, 5) && none.is_none());
        assert!(!step(&mut none, &json!({"map": {"name": "x"}}), 5));
    }

    #[test]
    fn stores_updates_and_deletes() {
        let dir = std::env::temp_dir().join(format!("konf-gry-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        let mut g = None;
        step(&mut g, &msg("live", "live", 0, 0, None, true, "CT", 0, 0, 0), 50);
        step(&mut g, &msg("live", "over", 1, 0, Some("CT"), true, "CT", 1, 0, 0), 60);
        let mut g = g.unwrap();
        put(&dir, &g).unwrap();
        assert_eq!(unfinished(&dir, 70), Some(g.clone()));
        assert_eq!(unfinished(&dir, 60 + 3601), None);
        g.done = true;
        put(&dir, &g).unwrap();
        assert_eq!((list(&dir).unwrap().len(), unfinished(&dir, 70)), (1, None));
        assert!(delete(&dir, 50).unwrap().is_empty());
        std::fs::write(dir.join(FILE), "zle").unwrap();
        assert!(put(&dir, &g).is_err());
    }
}
