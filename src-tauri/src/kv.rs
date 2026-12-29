//! Minimalny parser formatu KeyValues Valve (.vcfg, .vdf, cs2_video.txt).

#[derive(Debug, PartialEq)]
enum Token {
    Text(String),
    Open,
    Close,
}

fn tokenize(src: &str) -> Vec<Token> {
    let mut out = Vec::new();
    let mut it = src.chars().peekable();
    while let Some(c) = it.next() {
        match c {
            '{' => out.push(Token::Open),
            '}' => out.push(Token::Close),
            '/' if it.peek() == Some(&'/') => {
                for c in it.by_ref() {
                    if c == '\n' {
                        break;
                    }
                }
            }
            '"' => {
                let mut s = String::new();
                while let Some(c) = it.next() {
                    match c {
                        '"' => break,
                        // Tylko \\ i \" to sekwencje specjalne; inne ukośniki zostają.
                        '\\' if matches!(it.peek(), Some('\\' | '"')) => {
                            s.push(it.next().unwrap())
                        }
                        _ => s.push(c),
                    }
                }
                out.push(Token::Text(s));
            }
            _ => {}
        }
    }
    out
}

/// Jeden wpis `"klucz" "wartość"` wraz ze ścieżką bloków, w których leży.
#[derive(Debug, PartialEq)]
pub struct Entry {
    pub path: Vec<String>,
    pub key: String,
    pub value: String,
}

pub fn entries(src: &str) -> Vec<Entry> {
    let mut out = Vec::new();
    let mut path = Vec::new();
    let mut pending: Option<String> = None;
    for token in tokenize(src) {
        match token {
            Token::Text(t) => match pending.take() {
                Some(key) => out.push(Entry { path: path.clone(), key, value: t }),
                None => pending = Some(t),
            },
            Token::Open => path.push(pending.take().unwrap_or_default()),
            Token::Close => {
                pending = None;
                path.pop();
            }
        }
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn reads_nested_entries_with_paths() {
        let e = entries("\"config\"\n{\n\t\"bindings\"\n\t{\n\t\t\"MOUSE1\"\t\t\"+attack\"\n\t}\n\t\"x\" \"1\"\n}");
        assert_eq!(e[0].path, ["config", "bindings"]);
        assert_eq!((e[0].key.as_str(), e[0].value.as_str()), ("MOUSE1", "+attack"));
        assert_eq!(e[1].path, ["config"]);
    }

    #[test]
    fn keeps_semicolons_slashes_and_escapes() {
        let e = entries(r#""a" { "KP_ENTER" "buy ak47; buy vest" "p" "C:\\steam" "u" "http://x" } // koniec"#);
        assert_eq!(e[0].value, "buy ak47; buy vest");
        assert_eq!(e[1].value, r"C:\steam");
        assert_eq!(e[2].value, "http://x");
        assert_eq!(e.len(), 3);
    }

    #[test]
    fn empty_block_has_no_entries() {
        assert!(entries("\"config\"\n{\n}").is_empty());
    }
}
