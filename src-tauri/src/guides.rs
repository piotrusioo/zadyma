//! Oficjalne przewodniki Valve ze smokami, czytane z plików zainstalowanej gry.

use crate::maps;
use serde::Serialize;
use std::{collections::HashMap, path::Path};

/// Przewodnik zapisuje stopy gracza, a my trzymamy pozycje jak `getpos`, na wysokości oczu.
const EYES: f64 = 64.0;

#[derive(Default)]
struct Node {
    fields: HashMap<String, String>,
    texts: Vec<String>,
}

impl Node {
    fn get(&self, k: &str) -> &str {
        self.fields.get(k).map_or("", String::as_str)
    }
    fn vec(&self, k: &str) -> Option<[f64; 3]> {
        let v: Vec<f64> = self.get(k).trim_matches(['[', ']']).split(',').filter_map(|n| n.trim().parse().ok()).collect();
        v.try_into().ok()
    }
    fn text(&self, i: usize) -> &str {
        self.texts.get(i).map_or("", String::as_str)
    }
}

#[derive(Serialize, Debug)]
pub struct Guide {
    id: String,
    map: String,
    name: String,
    throw: String,
    note: String,
    pos: [f64; 3],
    ang: [f64; 3],
    land: Option<[f64; 2]>,
    official: bool,
    kind: Option<&'static str>,
}

fn nodes(src: &str) -> Vec<Node> {
    let mut out: Vec<Node> = vec![];
    for line in src.lines().map(str::trim) {
        if line.starts_with("MapAnnotationNode") {
            out.push(Node::default());
        }
        let (Some(node), Some((k, v))) = (out.last_mut(), line.split_once(" = ")) else { continue };
        let v = v.trim();
        let v = v.strip_prefix('"').and_then(|v| v.strip_suffix('"')).unwrap_or(v).replace("\\n", " ").replace("\\\"", "\"");
        if k == "Text" { node.texts.push(v) } else { node.fields.insert(k.into(), v); }
    }
    out
}

fn throw(jump: bool, aim: &str) -> String {
    let aim = aim.to_lowercase();
    let both = aim.contains("middle click") || aim.contains("middle-click");
    match (jump || aim.contains("jump throw"), both) {
        (true, true) => "Wyskocz, rzuć obydwoma przyciskami",
        (true, false) => "Wyskocz, rzuć lewym",
        (false, true) => "Rzuć obydwoma przyciskami",
        (false, false) => "Rzuć lewym",
    }
    .into()
}

pub fn parse(src: &str, map: &str, words: &HashMap<String, String>) -> Vec<Guide> {
    let nodes = nodes(src);
    let tr = |t: &str| t.strip_prefix('#').and_then(|k| words.get(k)).map_or_else(|| t.to_string(), |w| w.replace('\n', " "));
    let mut last_name = String::new();
    let mut out = vec![];
    for main in nodes.iter().filter(|n| n.get("SubType") == "main") {
        let kind = match main.get("GrenadeType") {
            "smoke" => None,
            "molotov" | "incendiary" => Some("molotov"),
            "flash" => Some("flash"),
            _ => continue,
        };
        let id = main.get("Id");
        let part = |sub: &str| nodes.iter().find(|n| n.get("MasterNodeId") == id && n.get("SubType") == sub);
        let title = tr(main.text(0));
        // Kolejne smoki z tego samego miejsca nie mają własnego tytułu.
        if !title.is_empty() {
            let plain = title.split_once("Dym na ").map_or(title.as_str(), |(_, rest)| rest);
            last_name = plain.trim_end_matches('.').to_string();
        }
        let (Some(aim), Some([x, y, z])) = (part("aim_target"), main.vec("Position")) else { continue };
        let Some([pitch, yaw, _]) = aim.vec("Angles") else { continue };
        let hint = tr(aim.text(1));
        out.push(Guide {
            id: format!("valve-{id}"),
            map: map.into(),
            name: last_name.trim_end_matches(" Smokes").trim_end_matches(" Smoke").into(),
            throw: throw(main.get("JumpThrow") == "true", aim.text(1)),
            note: [tr(main.text(1)), hint].into_iter().filter(|t| !t.is_empty()).collect::<Vec<_>>().join(" "),
            pos: [x, y, z + EYES],
            ang: [pitch, yaw, 0.0],
            land: part("destination").and_then(|d| d.vec("Position")).map(|p| [p[0], p[1]]),
            official: true,
            kind,
        });
    }
    out
}

pub fn read(csgo: &Path, map: &str) -> Vec<Guide> {
    let dir = format!("annotations/official/{map}");
    let text = |name: &str, ext: &str| maps::game_file(csgo, &dir, name, ext).map(|b| String::from_utf8_lossy(&b).into_owned());
    let Some(src) = text(map, "txt") else { return vec![] };
    let words = text(&format!("{map}_polish"), "json")
        .and_then(|j| serde_json::from_str(j.trim_start_matches('\u{feff}')).ok())
        .unwrap_or_default();
    parse(&src, map, &words)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    #[ignore]
    fn reads_official_guides_from_real_game() {
        let paths = crate::steam::paths(None).unwrap();
        let csgo = paths.game_cfg.parent().unwrap();
        for (map, at_least) in [("de_mirage", 6), ("de_train", 4), ("de_cache", 7)] {
            let g = read(csgo, map);
            println!("{map}: {:?}", g.iter().map(|g| (&g.name, &g.throw)).collect::<Vec<_>>());
            assert!(g.len() >= at_least);
            assert!(g.iter().all(|g| !g.name.is_empty() && !g.name.starts_with('#')));
        }
    }

    #[test]
    fn joins_stand_aim_and_landing() {
        let src = "MapAnnotationNode0 = \n{\n Id = \"a\"\n SubType = \"main\"\n Position = [ 1.0, 2.0, 3.0 ]\n Title = \n {\n Text = \"#t\"\n }\n Desc = \n {\n Text = \"Stand\"\n }\n JumpThrow = true\n GrenadeType = \"smoke\"\n}\nMapAnnotationNode1 = \n{\n SubType = \"aim_target\"\n Angles = [ -20.5, 90.0, 0.0 ]\n Text = \"\"\n Text = \"Aim\"\n MasterNodeId = \"a\"\n}\nMapAnnotationNode2 = \n{\n SubType = \"destination\"\n Position = [ 7.0, 8.0, 9.0 ]\n MasterNodeId = \"a\"\n}";
        let g = parse(src, "de_x", &HashMap::from([("t".to_string(), "Okno".to_string())]));
        assert_eq!(g.len(), 1);
        assert_eq!((g[0].name.as_str(), g[0].pos, g[0].ang, g[0].land), ("Okno", [1.0, 2.0, 67.0], [-20.5, 90.0, 0.0], Some([7.0, 8.0])));
        assert_eq!(g[0].note, "Stand Aim");
    }
}
