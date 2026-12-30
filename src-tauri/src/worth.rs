//! Wartość ekwipunku: publiczny ekwipunek ze Steama, cennik i kurs NBP.
//! Zawartości schowków Steam nie pokazuje, więc pochodzi z pliku schowki.json na tym komputerze.

use crate::{steam::STEAM_ID_BASE, store};
use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::{
    collections::{BTreeMap, HashMap},
    fs,
    path::Path,
    sync::Mutex,
    time::{Duration, Instant, SystemTime, UNIX_EPOCH},
};

const PRICES: &str = "https://prices.csgotrader.app/latest/steam.json";
const RATE: &str = "https://api.nbp.pl/api/exchangerates/rates/a/usd/?format=json";
/// Cennik zmienia się raz dziennie.
const PRICES_FRESH: u64 = 6 * 3600;
/// Steam szybko blokuje zbyt częste pytania.
const ITEMS_FRESH: Duration = Duration::from_secs(300);

pub type Counts = BTreeMap<String, u32>;
/// Obraz na serwerze Steama i kolor rzadkości.
pub type Looks = BTreeMap<String, (String, String)>;
static LAST: Mutex<Option<(String, Instant, Counts, Looks)>> = Mutex::new(None);
/// Najnowsza cena, a potem średnie z 7, 30 i 90 dni.
const SPANS: [&str; 4] = ["last_24h", "last_7d", "last_30d", "last_90d"];

/// Cennik w dolarach razem z kursem, zapisany na dysku.
#[derive(Serialize, Deserialize)]
pub struct Prices {
    when: u64,
    rate: f64,
    usd: HashMap<String, [f64; 4]>,
}

/// Ostatni udany odczyt, na wypadek gdy Steam odmówi.
#[derive(Serialize, Deserialize)]
struct Kept {
    konto: String,
    when: u64,
    rzeczy: Counts,
    #[serde(default)]
    wyglad: Looks,
}

#[derive(Deserialize)]
struct Units {
    konto: String,
    data: String,
    schowki: Vec<Unit>,
    #[serde(default)]
    wyglad: Looks,
}

#[derive(Deserialize)]
struct Unit {
    nazwa: String,
    rzeczy: Counts,
}

#[derive(Serialize)]
pub struct Item {
    name: String,
    pub count: u32,
    /// Cena sztuki w złotych.
    pub price: Option<f64>,
    /// Średnie z 90, 30 i 7 dni, też w złotych.
    past: Option<[f64; 3]>,
    icon: Option<String>,
    color: Option<String>,
}

impl Item {
    pub fn total(&self) -> f64 {
        self.price.unwrap_or(0.0) * f64::from(self.count)
    }
}

#[derive(Serialize)]
pub struct Place {
    name: Option<String>,
    /// Dzień, w którym odczytano schowek.
    date: Option<String>,
    items: Vec<Item>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Worth {
    places: Vec<Place>,
    prices_from: u64,
    /// Dlaczego brakuje rzeczy ze Steama.
    problem: Option<String>,
    /// Kiedy pobrano rzeczy ze Steama, jeśli to starsza kopia.
    old_items: Option<u64>,
    /// Zapisana wartość całości: numer dnia od 1970 roku i złotówki.
    days: Vec<(u64, f64)>,
}

pub fn now() -> u64 {
    SystemTime::now().duration_since(UNIX_EPOCH).map_or(0, |d| d.as_secs())
}

/// Curl jest w każdym Windows 10 i 11, więc nie dokładamy biblioteki sieciowej.
pub fn curl() -> std::process::Command {
    let curl = std::env::var_os("SystemRoot").map_or("curl.exe".into(), |w| Path::new(&w).join(r"System32\curl.exe"));
    #[allow(unused_mut)]
    let mut ask = std::process::Command::new(curl);
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        const CREATE_NO_WINDOW: u32 = 0x0800_0000;
        ask.creation_flags(CREATE_NO_WINDOW);
    }
    ask
}

/// Err zawiera kod odpowiedzi albo 0, gdy nie ma połączenia.
pub fn get(url: &str) -> Result<Value, u16> {
    // Testy bez sieci; tylko w wersji deweloperskiej.
    #[cfg(debug_assertions)]
    if let Some(dir) = std::env::var_os("KONF_SIEC") {
        let file = if url.starts_with("https://api.github.com/") { "wydanie.json" } else if url == PRICES { "ceny.json" } else if url == RATE { "kurs.json" } else { "ekwipunek.json" };
        // Ekwipunek konkretnej osoby może mieć własny plik. Sama liczba w pliku to kod odmowy.
        let own = url.split("/inventory/").nth(1).and_then(|u| u.split('/').next()).map(|id| Path::new(&dir).join(format!("{id}.json"))).filter(|f| f.is_file());
        if let Some(text) = own.and_then(|f| fs::read(f).ok()) {
            let v: Value = serde_json::from_slice(&text).map_err(|_| 0u16)?;
            return v.as_u64().map_or(Ok(v), |code| Err(code as u16));
        }
        let text = fs::read(Path::new(&dir).join(file)).map_err(|_| 0u16)?;
        return serde_json::from_slice(&text).map_err(|_| 403);
    }
    let mut ask = curl();
    ask.args(["-q", "--silent", "--user-agent", "zadyma", "--max-time", "40", "--write-out", "\n%{http_code}", url]);
    // Serwer cennika zawsze wysyła spakowany plik.
    if url == PRICES {
        ask.arg("--compressed");
    }
    let out = ask.output().map_err(|_| 0u16)?.stdout;
    let end = out.iter().rposition(|b| *b == b'\n').ok_or(0u16)?;
    match std::str::from_utf8(&out[end + 1..]).ok().and_then(|c| c.trim().parse().ok()).unwrap_or(0) {
        200 => serde_json::from_slice(&out[..end]).map_err(|_| 0),
        code => Err(code),
    }
}

fn usd(prices: Value) -> HashMap<String, [f64; 4]> {
    let Value::Object(all) = prices else { return HashMap::new() };
    all.into_iter()
        .filter_map(|(name, p)| {
            let known = SPANS.map(|k| p[k].as_f64().filter(|v| *v > 0.0));
            // Brakujący okres dostaje cenę najbliższego znanego, najpierw nowszego.
            let newest = known.iter().flatten().next().copied()?;
            let mut last = newest;
            Some((name, known.map(|v| { last = v.unwrap_or(last); last })))
        })
        .collect()
}

pub fn prices(dir: &Path) -> Result<Prices, String> {
    let file = dir.join("ceny.json");
    let old = fs::read(&file).ok().and_then(|t| serde_json::from_slice::<Prices>(&t).ok());
    if let Some(p) = &old
        && now().saturating_sub(p.when) < PRICES_FRESH
    {
        return Ok(old.unwrap());
    }
    let fresh = || {
        let rate = get(RATE).ok()?["rates"][0]["mid"].as_f64()?;
        let usd = usd(get(PRICES).ok()?);
        (!usd.is_empty()).then_some(Prices { when: now(), rate, usd })
    };
    match fresh() {
        Some(p) => {
            // Cennik da się pobrać ponownie, więc nieudany zapis niczego nie psuje.
            let _ = fs::create_dir_all(dir).and_then(|()| fs::write(&file, serde_json::to_vec(&p).unwrap_or_default()));
            Ok(p)
        }
        None => old.ok_or("Nie mogę pobrać cen. Sprawdź internet i spróbuj ponownie.".into()),
    }
}

fn safe_look(icon: &str, color: &str) -> bool {
    icon.len() < 900 && !icon.is_empty() && icon.chars().all(|c| c.is_ascii_alphanumeric() || c == '-' || c == '_') && color.len() == 6 && color.chars().all(|c| c.is_ascii_hexdigit())
}

/// Kolor rzadkości jest w tagach, bo kolor nazwy przy nożach i StatTrak mówi o czymś innym.
fn looks(page: &Value, looks: &mut Looks) {
    for d in page["descriptions"].as_array().into_iter().flatten() {
        let color = d["tags"].as_array().into_iter().flatten().find(|t| t["category"] == "Rarity").and_then(|t| t["color"].as_str()).unwrap_or("b0c3d9");
        if let (Some(name), Some(icon)) = (d["market_hash_name"].as_str(), d["icon_url"].as_str())
            && safe_look(icon, color)
        {
            looks.insert(name.into(), (icon.into(), color.into()));
        }
    }
}

fn count(page: &Value, counts: &mut Counts) {
    let key = |v: &Value| (v["classid"].as_str().unwrap_or("").to_owned(), v["instanceid"].as_str().unwrap_or("").to_owned());
    let none = Vec::new();
    let names: HashMap<_, _> = page["descriptions"].as_array().unwrap_or(&none).iter()
        .filter_map(|d| Some((key(d), d["market_hash_name"].as_str()?)))
        .collect();
    for a in page["assets"].as_array().unwrap_or(&none) {
        if let Some(name) = names.get(&key(a)) {
            *counts.entry((*name).to_owned()).or_default() += a["amount"].as_str().and_then(|n| n.parse().ok()).unwrap_or(1);
        }
    }
}

/// `pause` rozdziela kolejne strony dużego ekwipunku. Err to kod odpowiedzi Steama.
pub fn from_steam(account: &str, pause: impl Fn()) -> Result<(Counts, Looks), u16> {
    let id = account.parse::<u64>().map_err(|_| 0u16)? + STEAM_ID_BASE;
    let (mut counts, mut seen, mut start) = (Counts::new(), Looks::new(), String::new());
    // Zapas na 20 tysięcy rzeczy, żeby zła odpowiedź nie zapętliła aplikacji.
    for n in 0..10 {
        if n > 0 {
            pause();
        }
        let page = get(&format!("https://steamcommunity.com/inventory/{id}/730/2?l=english&count=2000{start}"))?;
        // Kto nie ma nic w CS2, dostaje pustą odpowiedź.
        if page.is_null() {
            break;
        }
        if page["success"].as_i64() != Some(1) {
            return Err(0);
        }
        count(&page, &mut counts);
        looks(&page, &mut seen);
        match (page["more_items"].as_i64(), page["last_assetid"].as_str()) {
            (Some(1), Some(last)) => start = format!("&start_assetid={last}"),
            _ => break,
        }
    }
    Ok((counts, seen))
}

pub fn priced(counts: Counts, looks: &Looks, prices: &Prices) -> Vec<Item> {
    counts.into_iter()
        .map(|(name, count)| {
            let known = prices.usd.get(&name).map(|p| p.map(|v| v * prices.rate));
            let (icon, color) = looks.get(&name).filter(|(i, c)| safe_look(i, c)).cloned().unzip();
            Item { price: known.map(|p| p[0]), past: known.map(|[_, week, month, quarter]| [quarter, month, week]), icon, color, name, count }
        })
        .collect()
}

fn place(name: Option<String>, date: Option<String>, counts: Counts, looks: &Looks, prices: &Prices) -> Place {
    Place { name, date, items: priced(counts, looks, prices) }
}

fn refusal(code: u16) -> String {
    match code {
        401 | 403 => "Twój ekwipunek jest prywatny. W Steamie otwórz Edytuj profil, Ustawienia prywatności i ustaw Ekwipunek jako publiczny.",
        429 => "Steam prosi o przerwę. Spróbuj za kilka minut.",
        _ => "Nie mogę pobrać ekwipunku ze Steama. Spróbuj za chwilę.",
    }
    .into()
}

fn units(dir: &Path, account: &str) -> Result<Option<Units>, String> {
    let Ok(text) = fs::read(dir.join("schowki.json")) else { return Ok(None) };
    let units: Units = serde_json::from_slice(&text).map_err(|_| "Plik schowki.json jest uszkodzony.")?;
    Ok(Some(units).filter(|u| u.konto == account))
}

/// Dopisuje dzisiejszą wartość i oddaje wszystkie zapisane dni.
fn remember(dir: &Path, account: &str, day: u64, total: Option<f64>) -> Vec<(u64, f64)> {
    let file = dir.join("wartosc.json");
    let text = fs::read(&file).ok();
    let mut all: BTreeMap<String, BTreeMap<u64, f64>> = match text.as_deref().map(serde_json::from_slice) {
        Some(Ok(all)) => all,
        None => BTreeMap::new(),
        // Uszkodzonego pliku nie nadpisujemy, bo to jedyna kopia historii.
        Some(Err(_)) => return Vec::new(),
    };
    let days = all.entry(account.into()).or_default();
    if let Some(total) = total.map(|t| (t * 100.0).round() / 100.0)
        && days.get(&day) != Some(&total)
    {
        days.insert(day, total);
        let _ = store::write(&file, &serde_json::to_vec(&all).unwrap_or_default());
    }
    all.remove(account).unwrap_or_default().into_iter().collect()
}

pub fn read(dir: &Path, account: &str, force: bool) -> Result<Worth, String> {
    let units = units(dir, account)?;
    let prices = prices(dir)?;
    let kept = LAST.lock().unwrap_or_else(|e| e.into_inner()).clone().filter(|(a, t, ..)| !force && a == account && t.elapsed() < ITEMS_FRESH);
    let file = dir.join("ekwipunek.json");
    let (mut places, mut problem, mut old_items) = (Vec::new(), None, None);
    match kept.clone().map_or_else(|| from_steam(account, || ()).map_err(refusal), |(_, _, c, l)| Ok((c, l))) {
        Ok((counts, seen)) => {
            if kept.is_none() {
                let copy = Kept { konto: account.into(), when: now(), rzeczy: counts.clone(), wyglad: seen.clone() };
                let _ = fs::write(&file, serde_json::to_vec(&copy).unwrap_or_default());
                *LAST.lock().unwrap_or_else(|e| e.into_inner()) = Some((account.to_owned(), Instant::now(), counts.clone(), seen.clone()));
            }
            places.push(place(None, None, counts, &seen, &prices));
        }
        Err(e) => {
            problem = Some(e);
            let old = fs::read(&file).ok().and_then(|t| serde_json::from_slice::<Kept>(&t).ok()).filter(|k| k.konto == account);
            if let Some(k) = old {
                old_items = Some(k.when);
                places.push(place(None, None, k.rzeczy, &k.wyglad, &prices));
            }
        }
    }
    if let Some(u) = units {
        places.extend(u.schowki.into_iter().map(|s| place(Some(s.nazwa), Some(u.data.clone()), s.rzeczy, &u.wyglad, &prices)));
    }
    // Niepełny odczyt zrobiłby w historii dołek, którego nie było.
    let total = problem.is_none().then(|| places.iter().flat_map(|p| &p.items).map(|i| i.price.unwrap_or(0.0) * f64::from(i.count)).sum());
    let days = remember(dir, account, now() / 86400, total);
    Ok(Worth { places, prices_from: prices.when, problem, old_items, days })
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn takes_newest_known_price() {
        let p = usd(json!({ "A": { "last_24h": null, "last_7d": 2.5, "last_30d": 9.0 }, "B": { "last_24h": 1.0 }, "C": { "last_90d": null }, "D": null }));
        assert_eq!((p.get("A"), p.get("B"), p.len()), (Some(&[2.5, 2.5, 9.0, 9.0]), Some(&[1.0; 4]), 2));
    }

    #[test]
    fn keeps_only_safe_images() {
        let mut l = Looks::new();
        looks(&json!({ "descriptions": [
            { "market_hash_name": "A", "icon_url": "ab-C_1", "tags": [{ "category": "Rarity", "color": "eb4b4b" }] },
            { "market_hash_name": "B", "icon_url": "../x?y" }, { "market_hash_name": "C" }
        ] }), &mut l);
        assert_eq!(l, Looks::from([("A".into(), ("ab-C_1".into(), "eb4b4b".into()))]));
    }

    #[test]
    fn remembers_one_value_a_day() {
        let dir = std::env::temp_dir().join(format!("konf-days-{}", std::process::id()));
        fs::create_dir_all(&dir).unwrap();
        remember(&dir, "7", 10, Some(5.0));
        remember(&dir, "7", 10, Some(6.0));
        remember(&dir, "8", 10, Some(1.0));
        assert_eq!(remember(&dir, "7", 11, None), [(10, 6.0)]);
        fs::write(dir.join("wartosc.json"), "{").unwrap();
        assert!(remember(&dir, "7", 12, Some(1.0)).is_empty());
        assert_eq!(fs::read(dir.join("wartosc.json")).unwrap(), b"{");
        fs::remove_dir_all(&dir).unwrap();
    }

    #[test]
    fn counts_same_items_together() {
        let mut c = Counts::new();
        let page = json!({
            "assets": [{ "classid": "1", "instanceid": "0", "amount": "1" }, { "classid": "1", "instanceid": "0", "amount": "3" }, { "classid": "2", "instanceid": "0", "amount": "1" }],
            "descriptions": [{ "classid": "1", "instanceid": "0", "market_hash_name": "Case" }]
        });
        count(&page, &mut c);
        assert_eq!(c, Counts::from([("Case".into(), 4)]));
    }

    #[test]
    fn units_only_for_their_owner() {
        let dir = std::env::temp_dir().join(format!("konf-worth-{}", std::process::id()));
        fs::create_dir_all(&dir).unwrap();
        fs::write(dir.join("schowki.json"), r#"{"konto":"7","data":"2026-12-29","schowki":[{"nazwa":"x","rzeczy":{"Case":2}}]}"#).unwrap();
        assert!(units(&dir, "7").unwrap().is_some());
        assert!(units(&dir, "8").unwrap().is_none());
        fs::write(dir.join("schowki.json"), "{").unwrap();
        assert!(units(&dir, "7").is_err());
        fs::remove_dir_all(&dir).unwrap();
        assert!(units(&dir, "7").unwrap().is_none());
    }
}
