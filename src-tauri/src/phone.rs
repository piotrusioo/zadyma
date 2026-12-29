//! Telefon jako drugi ekran. Mały serwer w sieci domowej, który tylko czyta: mapę, stronę i granaty.
//! Działa po włączeniu przez gracza, a dane oddaje tylko z kluczem z kodu QR.

use crate::{csgo_dir, gsi, guides, maps, smokes, steam, store};
use serde::{Deserialize, Serialize};
use serde_json::json;
use std::{
    fs,
    io::Write,
    net::{IpAddr, Ipv4Addr, UdpSocket},
    path::{Path, PathBuf},
    sync::{Arc, Mutex},
    time::{Duration, Instant},
};
use tauri::AppHandle;
use tiny_http::{Method, Request, Server};

const PORT: u16 = 47814;
const FILE: &str = "telefon.json";
const WORKERS: usize = 4;
const SAFETY: &str = "X-Content-Type-Options: nosniff\r\nReferrer-Policy: no-referrer\r\nContent-Security-Policy: default-src 'self'; img-src 'self' blob: data:; style-src 'self' 'unsafe-inline'; font-src 'self' data:; frame-ancestors 'none'\r\n";
type Res<T> = Result<T, String>;

/// Klucz zostaje między uruchomieniami, żeby telefonu nie trzeba było łączyć co dzień.
#[derive(Serialize, Deserialize)]
struct Saved {
    key: String,
    on: bool,
}

struct Running {
    server: Arc<Server>,
    url: String,
    seen: Option<Instant>,
}
static NOW: Mutex<Option<Running>> = Mutex::new(None);

#[derive(Serialize)]
pub struct State {
    /// Adres do kodu QR. Klucz jest po #, więc przeglądarka nie wysyła go w adresie.
    url: Option<String>,
    connected: bool,
}

fn running() -> std::sync::MutexGuard<'static, Option<Running>> {
    NOW.lock().unwrap_or_else(|e| e.into_inner())
}

pub fn state() -> State {
    let now = running();
    State {
        url: now.as_ref().map(|r| r.url.clone()),
        connected: now.as_ref().and_then(|r| r.seen).is_some_and(|t| t.elapsed() < Duration::from_secs(7)),
    }
}

/// Adres komputera w sieci domowej. Połączenie UDP tylko wybiera kartę sieciową i niczego nie wysyła.
fn home_address() -> Option<Ipv4Addr> {
    #[cfg(debug_assertions)]
    if let Ok(ip) = std::env::var("KONF_TELEFON") {
        return ip.parse().ok();
    }
    let s = UdpSocket::bind("0.0.0.0:0").ok()?;
    s.connect("192.0.2.1:9").ok()?;
    match s.local_addr().ok()?.ip() {
        IpAddr::V4(ip) if ip.is_private() => Some(ip),
        _ => None,
    }
}

fn valid_key(key: &str) -> bool {
    key.len() == 32 && key.chars().all(|c| c.is_ascii_hexdigit())
}

fn saved(data: &Path) -> Option<Saved> {
    fs::read(data.join(FILE)).ok().and_then(|t| serde_json::from_slice::<Saved>(&t).ok()).filter(|s| valid_key(&s.key))
}

fn save(data: &Path, s: &Saved) -> Res<()> {
    fs::create_dir_all(data).map_err(|e| e.to_string())?;
    store::write(&data.join(FILE), &serde_json::to_vec(s).map_err(|e| e.to_string())?)
}

fn new_key() -> Res<String> {
    let mut b = [0u8; 16];
    getrandom::fill(&mut b).map_err(|_| "Windows nie dał losowego klucza.")?;
    Ok(b.iter().map(|x| format!("{x:02x}")).collect())
}

pub fn resume(app: AppHandle, data: PathBuf) {
    if saved(&data).is_some_and(|s| s.on) {
        std::thread::spawn(move || start(app, data));
    }
}

pub fn start(app: AppHandle, data: PathBuf) -> Res<State> {
    let mut now = running();
    if now.is_none() {
        let ip = home_address().ok_or("Nie widzę sieci domowej. Połącz komputer z tym samym Wi-Fi lub routerem co telefon.")?;
        let key = match saved(&data) {
            Some(s) => s.key,
            None => new_key()?,
        };
        // Zajęty port zwykle znaczy drugą kopię aplikacji, wtedy bierzemy dowolny wolny.
        let server = Server::http((ip, PORT)).or_else(|_| Server::http((ip, 0))).map_err(|_| "Nie mogę włączyć połączenia z telefonem.")?;
        let host = server.server_addr().to_ip().ok_or("Nie mogę włączyć połączenia z telefonem.")?.to_string();
        save(&data, &Saved { key: key.clone(), on: true })?;
        let server = Arc::new(server);
        for _ in 0..WORKERS {
            let (server, app, data, host, key) = (server.clone(), app.clone(), data.clone(), host.clone(), key.clone());
            std::thread::spawn(move || {
                for req in server.incoming_requests() {
                    answer(req, &app, &data, &host, &key);
                }
            });
        }
        *now = Some(Running { server, url: format!("http://{host}/#{key}"), seen: None });
    }
    drop(now);
    Ok(state())
}

/// Wyłączenie zmienia też klucz, więc stary kod QR przestaje działać.
pub fn stop(data: &Path) -> Res<State> {
    if let Some(r) = running().take() {
        for _ in 0..WORKERS {
            r.server.unblock();
        }
    }
    save(data, &Saved { key: new_key()?, on: false })?;
    Ok(state())
}

fn header(req: &Request, name: &'static str) -> Option<String> {
    req.headers().iter().find(|h| h.field.equiv(name)).map(|h| h.value.to_string())
}

/// Nazwa mapy trafia do ścieżek w plikach gry.
fn map_name(name: &str) -> Option<&str> {
    (name.starts_with("de_") && name.len() < 40 && name.chars().all(|c| c.is_ascii_lowercase() || c.is_ascii_digit() || c == '_')).then_some(name)
}

/// Pliki, które telefon może pobrać bez klucza: sama strona i zdjęcia z aplikacji.
fn public_file(path: &str) -> Option<String> {
    if path == "/" {
        return Some("telefon.html".into());
    }
    let safe = path.len() < 200 && !path.contains("..") && path.chars().all(|c| c.is_ascii_alphanumeric() || "/-_.".contains(c));
    (safe && (path.starts_with("/assets/") || path.starts_with("/zdjecia/"))).then(|| path[1..].to_owned())
}

struct Answer {
    code: u16,
    kind: String,
    body: Vec<u8>,
    cache: bool,
}
impl Answer {
    fn error(code: u16) -> Self {
        Self { code, kind: "text/plain".into(), body: Vec::new(), cache: false }
    }
    fn json(v: &impl Serialize) -> Self {
        Self { code: 200, kind: "application/json".into(), body: serde_json::to_vec(v).unwrap_or_default(), cache: false }
    }
}

fn data_for(path: &str, data: &Path) -> Res<Option<Answer>> {
    if path == "/api/stan" {
        if let Some(r) = running().as_mut() {
            r.seen = Some(Instant::now());
        }
        let live = gsi::LIVE.lock().unwrap_or_else(|e| e.into_inner()).clone();
        return Ok(Some(Answer::json(&json!({ "match": live, "stars": smokes::training(data)?.stars }))));
    }
    if path == "/api/start" {
        // Z klawiszy telefon dostaje tylko te trzy, które pokazuje przy rzucie.
        let binds = steam::find(None).map(|c| c.binds).unwrap_or_default();
        let shown: std::collections::BTreeMap<_, _> = binds.into_iter().filter(|(_, c)| ["+duck", "+forward", "+jump"].contains(&c.as_str())).collect();
        return Ok(Some(Answer::json(&json!({ "binds": shown, "mine": smokes::list(data)? }))));
    }
    let Some((what, map)) = path.strip_prefix("/api/").and_then(|p| p.split_once('/')) else { return Ok(None) };
    let Some(map) = map_name(map) else { return Ok(None) };
    let game = csgo_dir(None)?;
    Ok(match what {
        "rzuty" => Some(Answer::json(&guides::read(&game, map))),
        "mapa" => maps::overview(&game, map).map(|o| Answer::json(&o)),
        "radar" => maps::radar(&game, map).map(|body| Answer { code: 200, kind: "image/png".into(), body, cache: false }),
        _ => None,
    })
}

fn answer(req: Request, app: &AppHandle, data: &Path, host: &str, key: &str) {
    let path = req.url().split(['?', '#']).next().unwrap_or("").to_owned();
    let out = if *req.method() != Method::Get {
        Answer::error(405)
    } else if header(&req, "Host").as_deref() != Some(host) {
        // Obca strona z podmienionym adresem DNS nie dostanie się do środka.
        Answer::error(403)
    } else if path.starts_with("/api/") {
        if header(&req, "X-Klucz").as_deref() == Some(key) {
            match data_for(&path, data) {
                Ok(Some(a)) => a,
                Ok(None) => Answer::error(404),
                Err(_) => Answer::error(500),
            }
        } else {
            Answer::error(401)
        }
    } else {
        public_file(&path)
            .and_then(|f| app.asset_resolver().get(f))
            .map_or_else(|| Answer::error(404), |a| Answer { code: 200, kind: a.mime_type, body: a.bytes, cache: path != "/" })
    };
    // Odpowiedź piszemy sami, bo biblioteka nie pozwala zamknąć połączenia,
    // a telefon pytałby po starym nawet po wyłączeniu i zmianie klucza.
    let head = format!(
        "HTTP/1.1 {} OK\r\nConnection: close\r\nContent-Length: {}\r\nContent-Type: {}\r\nCache-Control: {}\r\n{SAFETY}\r\n",
        out.code,
        out.body.len(),
        out.kind,
        if out.cache { "max-age=86400" } else { "no-store" },
    );
    let mut to = req.into_writer();
    let _ = to.write_all(head.as_bytes()).and_then(|()| to.write_all(&out.body)).and_then(|()| to.flush());
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn serves_only_the_page_and_photos() {
        assert_eq!(public_file("/").as_deref(), Some("telefon.html"));
        assert_eq!(public_file("/zdjecia/ab-1_cel.webp").as_deref(), Some("zdjecia/ab-1_cel.webp"));
        for bad in ["/index.html", "/zdjecia/../index.html", "/assets/%2e%2e/x", "/telefon.json", "//assets/x", "/api/stan"] {
            assert_eq!(public_file(bad), None, "{bad}");
        }
    }

    #[test]
    fn accepts_only_map_names() {
        assert_eq!(map_name("de_mirage"), Some("de_mirage"));
        for bad in ["", "de_../x", "cs_office", "de_A", "de_x/y"] {
            assert_eq!(map_name(bad), None, "{bad}");
        }
    }

    #[test]
    fn key_is_long_and_new_each_time() {
        let (a, b) = (new_key().unwrap(), new_key().unwrap());
        assert!(valid_key(&a) && valid_key(&b) && a != b);
        assert!(!valid_key("") && !valid_key(&"z".repeat(32)));
    }
}
