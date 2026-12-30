//! Ranking znajomych: lista z plików Steama na tym komputerze i ich publiczne ekwipunki.
//! Steam odpowiada na kilka pytań na minutę, więc pobieranie idzie powoli w tle, a wyniki zostają na dysku.

use crate::{steam, store, worth};
use serde::{Deserialize, Serialize};
use std::{
    fs,
    path::{Path, PathBuf},
    sync::Mutex,
    time::Duration,
};

/// Przy przerwie 7 sekund Steam odmawia po około 10 pytaniach, przy 13 przeszło 26 z 26 (zmierzone 30.12.2026).
const PACE: Duration = Duration::from_secs(13);
const REST: Duration = Duration::from_secs(90);
const FRESH: u64 = 24 * 3600;

/// Zapisany odczyt jednego znajomego.
#[derive(Serialize, Deserialize)]
struct Seen {
    when: u64,
    private: bool,
    items: worth::Counts,
    looks: worth::Looks,
}

#[derive(Clone, Serialize)]
pub struct Progress {
    account: String,
    left: usize,
    /// Ile to jeszcze potrwa bez odmów.
    seconds: u64,
    /// Steam poprosił o przerwę.
    resting: bool,
}
impl Progress {
    fn new(account: &str, left: usize, resting: bool) -> Self {
        Self { account: account.into(), left, seconds: left as u64 * PACE.as_secs(), resting }
    }
}
static WORK: Mutex<Option<Progress>> = Mutex::new(None);

#[derive(Serialize)]
pub struct Friend {
    id: String,
    name: String,
    avatar: Option<String>,
    /// Kiedy odczytano. Bez tego jeszcze czeka w kolejce.
    when: Option<u64>,
    private: bool,
    value: f64,
    count: u32,
    best: Option<worth::Item>,
}

#[derive(Serialize)]
pub struct Ranking {
    friends: Vec<Friend>,
    work: Option<Progress>,
}

fn file(dir: &Path, id: &str) -> PathBuf {
    dir.join("znajomi").join(format!("{id}.json"))
}

fn seen(dir: &Path, id: &str) -> Option<Seen> {
    serde_json::from_slice(&fs::read(file(dir, id)).ok()?).ok()
}

fn work() -> std::sync::MutexGuard<'static, Option<Progress>> {
    WORK.lock().unwrap_or_else(|e| e.into_inner())
}

fn pause(time: Duration) {
    // Testy bez sieci nie czekają na Steama.
    #[cfg(debug_assertions)]
    if std::env::var_os("KONF_SIEC").is_some() {
        return std::thread::sleep(time / 100);
    }
    std::thread::sleep(time);
}

/// Najpierw ci, których jeszcze nie widzieliśmy, potem najstarsze odczyty.
fn waiting(dir: &Path, ids: impl Iterator<Item = String>, now: u64) -> Vec<String> {
    let mut old: Vec<_> = ids.map(|id| (seen(dir, &id).map_or(0, |s| s.when), id)).filter(|(when, _)| now.saturating_sub(*when) >= FRESH).collect();
    old.sort_by_key(|(when, _)| *when);
    old.into_iter().map(|(_, id)| id).collect()
}

fn collect(dir: &Path, account: &str, ids: Vec<String>) {
    let mine = |left: usize, resting: bool| {
        let mut w = work();
        // Inne konto przejęło pobieranie.
        let on = w.as_ref().is_some_and(|p| p.account == account);
        if on {
            *w = Some(Progress::new(account, left, resting));
        }
        on
    };
    let total = ids.len();
    let mut failed = 0;
    for (n, id) in ids.into_iter().enumerate() {
        loop {
            if !mine(total - n, false) {
                return;
            }
            let found = worth::from_steam(&id, || pause(PACE));
            let (private, (items, looks)) = match found {
                Ok(got) => (false, got),
                Err(401 | 403) => (true, Default::default()),
                Err(429) => {
                    if !mine(total - n, true) {
                        return;
                    }
                    pause(REST);
                    continue;
                }
                // Bez internetu nie ma sensu pytać o resztę.
                Err(_) if failed >= 3 => return finish(account),
                Err(_) => {
                    failed += 1;
                    pause(PACE);
                    break;
                }
            };
            failed = 0;
            pause(PACE);
            let text = serde_json::to_vec(&Seen { when: worth::now(), private, items, looks }).unwrap_or_default();
            if fs::create_dir_all(dir.join("znajomi")).is_err() || store::write(&file(dir, &id), &text).is_err() {
                return finish(account);
            }
            break;
        }
    }
    finish(account);
}

fn finish(account: &str) {
    let mut w = work();
    if w.as_ref().is_some_and(|p| p.account == account) {
        *w = None;
    }
}

/// Oddaje to, co już wiadomo. `start` włącza pobieranie brakujących w tle.
pub fn ranking(dir: &Path, account: &str, start: bool) -> Result<Ranking, String> {
    let people = steam::friends(account)?;
    if start {
        let ids = waiting(dir, people.iter().map(|p| p.id.clone()), worth::now());
        let mut w = work();
        if !ids.is_empty() && w.as_ref().is_none_or(|p| p.account != account) {
            *w = Some(Progress::new(account, ids.len(), false));
            let (dir, account) = (dir.to_path_buf(), account.to_owned());
            std::thread::spawn(move || collect(&dir, &account, ids));
        }
    }
    let prices = worth::prices(dir)?;
    let friends = people
        .into_iter()
        .map(|p| {
            let known = seen(dir, &p.id);
            let (when, private) = (known.as_ref().map(|s| s.when), known.as_ref().is_some_and(|s| s.private));
            let items = known.map(|s| worth::priced(s.items, &s.looks, &prices)).unwrap_or_default();
            let (value, count) = items.iter().fold((0.0, 0), |(v, n), i| (v + i.total(), n + i.count));
            let best = items.into_iter().filter(|i| i.price.is_some()).max_by(|a, b| a.price.partial_cmp(&b.price).unwrap_or(std::cmp::Ordering::Equal));
            Friend { id: p.id, name: p.name, avatar: p.avatar, when, private, value, count, best }
        })
        .collect();
    Ok(Ranking { friends, work: work().clone().filter(|p| p.account == account) })
}

pub fn items(dir: &Path, account: &str, id: &str) -> Result<Vec<worth::Item>, String> {
    if !steam::friends(account)?.iter().any(|p| p.id == id) {
        return Err("Nie ma takiego znajomego.".into());
    }
    let s = seen(dir, id).ok_or("Ten ekwipunek jeszcze się nie pobrał.")?;
    Ok(worth::priced(s.items, &s.looks, &worth::prices(dir)?))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn asks_first_about_the_unknown() {
        let dir = std::env::temp_dir().join(format!("zadyma-znajomi-{}", std::process::id()));
        fs::create_dir_all(dir.join("znajomi")).unwrap();
        let put = |id: &str, when: u64| fs::write(file(&dir, id), serde_json::to_vec(&Seen { when, private: false, items: Default::default(), looks: Default::default() }).unwrap()).unwrap();
        put("1", 1_000_000);
        put("2", 1_000_000 - FRESH - 5);
        put("3", 1_000_000 - FRESH - 9);
        let ids = ["1", "2", "3", "4"].map(String::from);
        assert_eq!(waiting(&dir, ids.into_iter(), 1_000_000), ["4", "3", "2"]);
        fs::remove_dir_all(&dir).unwrap();
    }
}
