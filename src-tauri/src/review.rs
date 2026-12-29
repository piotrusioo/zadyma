//! Przegląd konfigu: martwe komendy, powtórzenia i bindy, które gra ignoruje.
//! Listę znanych komend daje sama gra: szukamy ich nazw w jej bibliotekach na dysku.

use crate::{cfg, kv, steam::Paths, store};
use serde::{Deserialize, Serialize};
use std::{
    collections::{BTreeMap, HashMap, HashSet},
    path::{Path, PathBuf},
    sync::Mutex,
};

#[derive(Serialize, Deserialize, Clone, PartialEq, Debug)]
pub struct Line {
    pub n: usize,
    pub text: String,
}

#[derive(Serialize, PartialEq, Debug)]
#[serde(rename_all = "camelCase")]
pub enum Kind {
    /// Gra nie zna tej komendy.
    Dead,
    /// Ustawione kilka razy, liczy się ostatnie.
    Repeat,
    /// Kilka ruchów pod jednym klawiszem.
    Multi,
    /// `exec` pliku, którego nie ma.
    NoFile,
}

#[derive(Serialize, Debug)]
#[serde(rename_all = "camelCase")]
pub struct Issue {
    pub kind: Kind,
    pub name: String,
    /// Klawisz, jeśli chodzi o bind.
    pub key: Option<String>,
    pub command: Option<String>,
    /// Linie autoexec.cfg, których dotyczy.
    pub lines: Vec<Line>,
    /// Te linie nic nie dają, więc można je bezpiecznie wyłączyć.
    pub removable: bool,
    /// Wartość, która zostaje, albo bind bez martwej części.
    pub keeps: Option<String>,
}

/// Lista Valve z 19 sierpnia 2024: bind z więcej niż jedną z tych komend jest ignorowany.
const INPUTS: [&str; 24] = [
    "sprint", "reload", "attack", "attack2", "turnleft", "turnright", "turnup", "turndown", "forward", "back", "left", "right",
    "moveup", "movedown", "klook", "use", "jump", "duck", "strafe", "zoom", "yaw", "pitch", "forwardback", "rightleft",
];

type Aliases = HashMap<String, String>;

/// Które z podanych nazw są w bibliotekach gry.
fn found_in_game(game: &Path, wanted: &HashSet<String>) -> Result<HashSet<String>, String> {
    let mut files: Vec<PathBuf> = vec![];
    for dir in ["csgo/bin/win64", "bin/win64"] {
        let list = std::fs::read_dir(game.join(dir)).map_err(|_| "Nie widzę bibliotek CS2, więc nie sprawdzę komend.")?;
        files.extend(list.flatten().map(|f| f.path()).filter(|p| p.extension().is_some_and(|e| e == "dll")));
    }
    // Największe najpierw, żeby wątki skończyły mniej więcej razem.
    files.sort_by_key(|p| std::fs::metadata(p).map_or(0, |m| m.len()));
    let (queue, found) = (Mutex::new(files), Mutex::new(HashSet::new()));
    let longest = wanted.iter().map(String::len).max().unwrap_or(0);
    std::thread::scope(|s| {
        for _ in 0..4 {
            s.spawn(|| {
                while let Some(path) = { queue.lock().unwrap().pop() } {
                    let Ok(bytes) = std::fs::read(&path) else { continue };
                    // Ruchy typu +back gra trzyma bez plusa. Szukamy ich tylko w głównych bibliotekach.
                    let main = path.file_stem().is_some_and(|n| n == "client" || n == "server" || n == "engine2");
                    let hits: Vec<String> = bytes
                        .split(|b| *b == 0)
                        .filter(|w| w.len() > 1 && w.len() <= longest)
                        .filter_map(|w| std::str::from_utf8(w).ok())
                        .map(str::to_ascii_lowercase)
                        .flat_map(|w| [main.then(|| format!("+{w}")), Some(w)])
                        .flatten()
                        .filter(|w| wanted.contains(w))
                        .collect();
                    found.lock().unwrap().extend(hits);
                }
            });
        }
    });
    let found = found.into_inner().map_err(|e| e.to_string())?;
    // Bez tych dwóch coś poszło źle i lepiej nie nazywać niczego martwym.
    if ["bind", "sensitivity"].iter().any(|w| !found.contains(*w)) {
        return Err("Nie umiem odczytać listy komend z tej wersji CS2.".into());
    }
    Ok(found)
}

/// Nazwy, pod jakimi gra może znać komendę: z plusem zamiast minusa oraz bez dopisku typu `_1016BB11` lub `$2`.
fn forms(name: &str) -> Vec<String> {
    let name = name.to_lowercase();
    let name = name.split('$').next().unwrap_or_default().to_string();
    let mut all = vec![name.clone()];
    if let Some(bare) = name.strip_prefix('-') {
        all.push(format!("+{bare}"));
    }
    if let Some((base, tail)) = name.rsplit_once('_')
        && (6..=8).contains(&tail.len())
        && tail.chars().all(|c| c.is_ascii_hexdigit())
        && tail.chars().any(|c| c.is_ascii_digit())
    {
        all.push(base.to_string());
    }
    all
}

/// Wszystkie nazwy komend w linii, też te schowane w bindach i aliasach.
fn names(command: &[String]) -> Vec<String> {
    let mut all = vec![command[0].to_lowercase()];
    if matches!(all[0].as_str(), "bind" | "alias") {
        for part in command.iter().skip(2) {
            all.extend(cfg::commands(part).iter().flat_map(|c| names(c)));
        }
    }
    all
}

fn moves(command: &str, aliases: &Aliases, depth: u8) -> HashSet<String> {
    let mut out = HashSet::new();
    for c in cfg::commands(command) {
        let name = c[0].to_lowercase();
        if let Some(body) = aliases.get(&name).filter(|_| depth < 8) {
            out.extend(moves(body, aliases, depth + 1));
        } else {
            let bare = name.strip_prefix(['+', '-']).unwrap_or(&name);
            if INPUTS.contains(&bare) {
                out.insert(bare.to_string());
            }
        }
    }
    out
}

pub fn review(paths: &Paths, binds: &BTreeMap<String, String>) -> Result<Vec<Issue>, String> {
    let auto = store::read_text(&paths.game_cfg.join("autoexec.cfg"));
    let ours = store::read_text(&paths.game_cfg.join(cfg::OUR_CFG));
    let lines: Vec<(Line, Vec<Vec<String>>)> =
        auto.lines().enumerate().map(|(i, l)| (Line { n: i + 1, text: l.trim().to_string() }, cfg::commands(l))).collect();
    let all = || lines.iter().flat_map(|(_, c)| c);
    let extra: Vec<_> = ours.lines().flat_map(cfg::commands).collect();
    let aliases: Aliases = all().chain(&extra).filter(|c| c[0].eq_ignore_ascii_case("alias") && c.len() > 1)
        .map(|c| (c[1].to_lowercase(), c[2..].join(" "))).collect();

    let from_binds = || binds.values().flat_map(|v| cfg::commands(v)).flat_map(|c| names(&c));
    let mut wanted: HashSet<String> = all().flat_map(|c| names(c)).chain(from_binds()).flat_map(|n| forms(&n)).collect();
    wanted.extend(["bind".into(), "sensitivity".into()]);
    let game = paths.game_cfg.ancestors().nth(2).ok_or("Nie widzę folderu gry.")?;
    let mut known = found_in_game(game, &wanted)?;
    // Ustawienia, które gra sama zapisała, na pewno zna.
    for file in ["cs2_machine_convars.vcfg", "cs2_user_convars_0_slot0.vcfg"] {
        known.extend(kv::entries(&store::read_text(&paths.user_cfg.join(file))).iter().flat_map(|e| forms(&e.key)));
    }
    let dead = |name: &str| !aliases.contains_key(name) && !forms(name).iter().any(|f| known.contains(f));

    let mut issues = vec![];
    let mut seen_dead: BTreeMap<String, (Vec<Line>, bool)> = BTreeMap::new();
    for (line, commands) in &lines {
        for c in commands.iter().filter(|c| !c[0].eq_ignore_ascii_case("bind")) {
            for name in names(c).into_iter().filter(|n| dead(n)) {
                let whole = commands.len() == 1 && name == c[0].to_lowercase();
                let entry = seen_dead.entry(name).or_insert((vec![], true));
                entry.1 &= whole;
                if entry.0.last() != Some(line) {
                    entry.0.push(line.clone());
                }
            }
        }
    }
    issues.extend(seen_dead.into_iter().map(|(name, (lines, removable))| Issue {
        kind: Kind::Dead, name, key: None, command: None, lines, removable, keeps: None,
    }));

    for (key, command) in binds {
        let parts = cfg::commands(command);
        let (gone, alive): (Vec<_>, Vec<_>) = parts.iter().partition(|c| dead(&c[0].to_lowercase()));
        if let Some(first) = gone.first() {
            issues.push(Issue {
                kind: Kind::Dead, name: first[0].clone(), key: Some(key.clone()), command: Some(command.clone()), lines: vec![], removable: false,
                keeps: Some(alive.iter().map(|c| c.join(" ")).collect::<Vec<_>>().join("; ")),
            });
        }
        if moves(command, &aliases, 0).len() > 1 {
            issues.push(Issue {
                kind: Kind::Multi, name: key.clone(), key: Some(key.clone()), command: Some(command.clone()), lines: vec![], removable: false, keeps: None,
            });
        }
    }

    // Powtórzenia: ta sama rzecz ustawiona w kilku liniach. Zostaje ostatnia.
    let mut places: BTreeMap<(bool, String), Vec<(Line, String, bool)>> = BTreeMap::new();
    for (line, commands) in &lines {
        for c in commands {
            let place = match (c[0].to_lowercase().as_str(), &c[1..]) {
                ("bind", [key, command]) => ((true, key.to_uppercase()), command.clone()),
                ("alias" | "exec" | "echo" | "bind" | "say" | "toggle" | "unbind", _) => continue,
                (name, [value]) => ((false, name.to_string()), value.clone()),
                _ => continue,
            };
            places.entry(place.0).or_default().push((line.clone(), place.1, commands.len() == 1));
        }
    }
    for ((is_bind, name), mut all) in places {
        let Some((_, keeps, _)) = all.pop().filter(|_| !all.is_empty()) else { continue };
        issues.push(Issue {
            kind: Kind::Repeat,
            key: is_bind.then(|| name.clone()),
            name,
            command: None,
            removable: all.iter().all(|a| a.2),
            lines: all.into_iter().map(|a| a.0).collect(),
            keeps: Some(keeps),
        });
    }

    for (line, commands) in &lines {
        for c in commands.iter().filter(|c| c[0].eq_ignore_ascii_case("exec") && c.len() == 2) {
            if !exec_exists(&paths.game_cfg, &c[1]) {
                issues.push(Issue { kind: Kind::NoFile, name: c[1].clone(), key: None, command: None, lines: vec![line.clone()], removable: commands.len() == 1, keeps: None });
            }
        }
    }
    for (key, command) in binds {
        for c in cfg::commands(command).iter().filter(|c| c[0].eq_ignore_ascii_case("exec") && c.len() == 2) {
            // Nasze pliki powstają dopiero przy pierwszym użyciu.
            if !c[1].starts_with("konf") && !exec_exists(&paths.game_cfg, &c[1]) {
                issues.push(Issue { kind: Kind::NoFile, name: c[1].clone(), key: Some(key.clone()), command: Some(command.clone()), lines: vec![], removable: false, keeps: None });
            }
        }
    }
    Ok(issues)
}

fn exec_exists(game_cfg: &Path, name: &str) -> bool {
    let file = if name.contains('.') { name.to_string() } else { format!("{name}.cfg") };
    game_cfg.join(file).is_file()
}

/// Wyłącza linie w autoexec.cfg, zamieniając je w komentarz. Reszta pliku zostaje bajt w bajt.
fn comment_out(src: &[u8], lines: &[Line]) -> Result<Vec<u8>, String> {
    let mut left = lines.len();
    let mut out = Vec::with_capacity(src.len() + lines.len() * 24);
    for (i, row) in src.split_inclusive(|b| *b == b'\n').enumerate() {
        if let Some(l) = lines.iter().find(|l| l.n == i + 1) {
            if String::from_utf8_lossy(row).trim() != l.text {
                return Err("autoexec.cfg zmienił się od sprawdzenia. Sprawdź jeszcze raz.".into());
            }
            out.extend_from_slice(b"// [Konfigurator] ");
            left -= 1;
        }
        out.extend_from_slice(row);
    }
    if left > 0 { Err("autoexec.cfg zmienił się od sprawdzenia. Sprawdź jeszcze raz.".into()) } else { Ok(out) }
}

pub fn disable(paths: &Paths, data: &Path, lines: &[Line]) -> Result<(), String> {
    let path = paths.game_cfg.join("autoexec.cfg");
    let new = comment_out(&std::fs::read(&path).map_err(|e| e.to_string())?, lines)?;
    store::backup(paths, data)?;
    store::write(&path, &new)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn setup(name: &str, auto: &str) -> Paths {
        let root = std::env::temp_dir().join(format!("konf-przeglad-{name}-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&root);
        let paths = Paths { game_cfg: root.join("game/csgo/cfg"), user_cfg: root.join("user") };
        for d in [&paths.game_cfg, &paths.user_cfg, &root.join("game/csgo/bin/win64"), &root.join("game/bin/win64")] {
            std::fs::create_dir_all(d).unwrap();
        }
        std::fs::write(root.join("game/csgo/bin/win64/client.dll"), b"x\0bind\0sensitivity\0alias\0exec\0+jump\0duck\0+attack\0say\0ui_movie\0slot3\0slot1\0toggle\0").unwrap();
        std::fs::write(paths.game_cfg.join("autoexec.cfg"), auto).unwrap();
        paths
    }

    #[test]
    fn finds_problems_and_nothing_else() {
        let p = setup("szuka", "sensitivity 1\r\nsensitivity 2 // moja\r\nui_movie_1016BB11 random\r\ncl_stare 1\r\nalias +hj \"+jump; +duck\"\r\nalias mix \"slot3; r_stare\"\r\nbind q slot3\r\nbind Q slot1\r\nexec brak\r\n// cl_stare 2\r\n");
        let binds = BTreeMap::from([("X", "+hj"), ("C", "+jump; +bang"), ("Q", "slot1"), ("V", "toggle a; +jump")].map(|(a, b)| (a.to_string(), b.to_string())));
        let r = review(&p, &binds).unwrap();
        let short: Vec<_> = r.iter().map(|i| (format!("{:?}", i.kind), i.name.as_str(), i.lines.iter().map(|l| l.n).collect::<Vec<_>>(), i.removable, i.keeps.as_deref())).collect();
        assert_eq!(short, vec![
            ("Dead".into(), "cl_stare", vec![4], true, None),
            ("Dead".into(), "r_stare", vec![6], false, None),
            ("Dead".into(), "+bang", vec![], false, Some("+jump")),
            ("Multi".into(), "X", vec![], false, None),
            ("Repeat".into(), "sensitivity", vec![1], true, Some("2")),
            ("Repeat".into(), "Q", vec![7], true, Some("slot1")),
            ("NoFile".into(), "brak", vec![9], true, None),
        ]);
    }

    #[test]
    fn refuses_when_game_list_is_unreadable() {
        let p = setup("puste", "cl_stare 1");
        std::fs::write(p.game_cfg.parent().unwrap().join("bin/win64/client.dll"), b"nic").unwrap();
        assert!(review(&p, &BTreeMap::new()).is_err());
    }

    #[test]
    fn comments_out_only_matching_lines() {
        let src = b"a 1 // g\xb3os\r\n  b 2\r\nc 3";
        let line = |n, text: &str| Line { n, text: text.into() };
        assert_eq!(comment_out(src, &[line(2, "b 2"), line(3, "c 3")]).unwrap(), b"a 1 // g\xb3os\r\n// [Konfigurator]   b 2\r\n// [Konfigurator] c 3");
        assert!(comment_out(src, &[line(2, "b 9")]).is_err());
        assert!(comment_out(src, &[line(9, "b 2")]).is_err());
    }

    /// Wymaga zainstalowanego CS2.
    #[test]
    #[ignore]
    fn reviews_real_config() {
        let start = std::time::Instant::now();
        let r = review(&crate::steam::paths(None).unwrap(), &crate::steam::find(None).unwrap().binds).unwrap();
        println!("{:?}", start.elapsed());
        for i in &r {
            println!("{:?} {} {:?} {:?} {:?} {}", i.kind, i.name, i.key, i.lines.iter().map(|l| l.n).collect::<Vec<_>>(), i.keeps, i.removable);
        }
    }
}
