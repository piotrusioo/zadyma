//! Czytanie i pisanie plików .cfg (komendy konsoli), np. autoexec.cfg.

use serde::Serialize;
use std::collections::BTreeMap;

pub const OUR_CFG: &str = "konfigurator.cfg";
pub const RELOAD: &str = "exec konfigurator";
pub const SMOKE: &str = "exec konf_smok";
pub const NEXT: &str = "exec konf_nast";

#[derive(Default, Debug, Clone, Serialize, PartialEq)]
pub struct Cfg {
    pub convars: BTreeMap<String, String>,
    pub binds: BTreeMap<String, String>,
}

/// Dzieli linię na komendy i słowa. Średnik i `//` w cudzysłowie to zwykły tekst.
pub fn commands(line: &str) -> Vec<Vec<String>> {
    let (mut all, mut words, mut word) = (vec![], vec![], None::<String>);
    let mut quoted = false;
    let mut it = line.chars().peekable();
    while let Some(c) = it.next() {
        match c {
            '"' => {
                quoted = !quoted;
                word.get_or_insert_default();
            }
            _ if quoted => word.get_or_insert_default().push(c),
            '/' if it.peek() == Some(&'/') => break,
            ';' => {
                words.extend(word.take());
                all.push(std::mem::take(&mut words));
            }
            c if c.is_whitespace() => words.extend(word.take()),
            c => word.get_or_insert_default().push(c),
        }
    }
    words.extend(word);
    all.push(words);
    all.retain(|w| !w.is_empty());
    all
}

pub fn parse(src: &str) -> Cfg {
    let mut out = Cfg::default();
    for w in src.lines().flat_map(commands) {
        match (w[0].to_lowercase().as_str(), &w[1..]) {
            ("bind", [key, cmd]) => {
                out.binds.insert(key.to_uppercase(), cmd.clone());
            }
            ("unbind", [key]) => {
                out.binds.insert(key.to_uppercase(), String::new());
            }
            ("alias" | "exec" | "echo" | "bind" | "say" | "toggle", _) => {}
            (name, [value]) => {
                out.convars.insert(name.to_string(), value.clone());
            }
            _ => {}
        }
    }
    out
}

pub fn has_command(src: &str, wanted: &str) -> bool {
    src.lines().flat_map(commands).any(|w| w.join(" ").eq_ignore_ascii_case(wanted))
}

/// Wartości trafiają do pliku komend, więc nic nie może wyjść poza cudzysłów.
pub fn check(name: &str, value: &str) -> Result<(), String> {
    let name_ok = !name.is_empty() && !name.contains(['"', ';']) && !name.chars().any(|c| c.is_whitespace() || c.is_control());
    let value_ok = !value.contains('"') && !value.chars().any(char::is_control);
    (name_ok && value_ok)
        .then_some(())
        .ok_or_else(|| format!("Niedozwolony znak w ustawieniu „{name}”."))
}

pub fn render(cfg: &Cfg) -> String {
    let mut s = String::from("// Plik tworzy Zadyma. Zmieniaj go w aplikacji.\r\n\r\n");
    for (k, v) in &cfg.convars {
        s += &format!("{k} \"{v}\"\r\n");
    }
    s += "\r\n";
    for (k, v) in &cfg.binds {
        s += &if v.is_empty() { format!("unbind \"{k}\"\r\n") } else { format!("bind \"{k}\" \"{v}\"\r\n") };
    }
    s
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_real_life_autoexec() {
        let c = parse("fps_max  \"400\" // limit; klatek\nbind \"q\" \"slot10\"\nbind F1 \"\"\nbind \"x\" \"say http://a; slot1\"\nalias \"s\" \"status\"\nsv_cheats 1; volume 0.5\nhost_writeconfig");
        assert_eq!(c.convars["fps_max"], "400");
        assert_eq!(c.convars["volume"], "0.5");
        assert_eq!(c.binds["Q"], "slot10");
        assert_eq!(c.binds["F1"], "");
        assert_eq!(c.binds["X"], "say http://a; slot1");
        assert!(!c.convars.contains_key("host_writeconfig"));
    }

    #[test]
    fn render_round_trips() {
        let c = parse("volume 0.5\nbind MOUSE4 \"buy ak47; buy vest\"\nunbind F3");
        assert_eq!(parse(&render(&c)), c);
    }

    #[test]
    fn rejects_injection() {
        assert!(check("volume", "1\"; quit; \"").is_err());
        assert!(check("volume; quit", "1").is_err());
        assert!(check("volume", "1\nquit").is_err());
        assert!(check("X", "buy ak47; buy vest").is_ok());
    }

    #[test]
    fn finds_exec_line_but_not_a_comment() {
        assert!(has_command("a 1\nexec konfigurator // x", RELOAD));
        assert!(!has_command("// exec konfigurator", RELOAD));
    }
}
