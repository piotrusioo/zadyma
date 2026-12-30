![Zadyma](docs/baner.webp)

# Zadyma

Granaty, celownik i ustawienia CS2 w jednym miejscu. Po polsku, bez konsoli.

## Pobierz

1. Wejdź w [najnowsze wydanie](https://github.com/piotrusioo/zadyma/releases/latest) i pobierz plik `-setup.exe`.
2. Uruchom go. Windows może pokazać „Nieznany wydawca”, bo instalator nie ma płatnego podpisu. Kliknij „Więcej informacji”, potem „Uruchom mimo to”.
3. Kolejne wersje aplikacja znajduje sama. Gdy jakaś wyjdzie, w lewym dolnym rogu zobaczysz „Pobierz aktualizację”.

Działa na Windows 10 i 11.

## Co umie

- **Granaty:** gdzie stanąć, w co celować i co wcisnąć, ze zdjęciami z gry. Wszystkie rzuty z bazy trafiły w teście w CS2. Jeden przewodnik Valve chybił i ma ostrzeżenie. Rzuty w ruchu są oznaczone jako trudne i pokazują dwa miejsca: gdzie celujesz i gdzie puszczasz granat.
- **Trening:** klawisz przenosi do kolejnych rzutów na własnym serwerze.
- **Mecz:** pokazuje Twoje granaty na mapę, którą grasz, także na telefonie w tej samej sieci. Może też podpowiadać, na co Cię stać i co rzucić z tego, co masz.
- **Ustawienia:** klawisze, zakupy, celownik, HUD i FPS. Przed zmianą robi kopię.
- **Ekwipunek:** wartość skinów w złotówkach i ranking znajomych ze Steama, od najbogatszego. Kliknij osobę, żeby obejrzeć jej skiny.

## Czy to bezpieczne?

Aplikacja nie dotyka uruchomionej gry i nie zmienia jej plików z kodem. Zapisuje zwykłe pliki `.cfg` i ustawienia grafiki. Cała analiza pod kątem VAC: [BEZPIECZENSTWO.md](BEZPIECZENSTWO.md).

## Dla programistów

- `npm run tauri dev`: uruchomienie
- `cargo test --manifest-path src-tauri/Cargo.toml`: testy (z `-- --ignored` także na prawdziwym CS2)
- `npm run tauri build`: instalator
- Nowe wydanie: podnieś wersję w `package.json`, `src-tauri/Cargo.toml` i `src-tauri/tauri.conf.json`, a potem wypchnij tag, np. `v1.0.1`.

Błąd `LNK1104` oznacza za długą ścieżkę projektu. Ustaw `CARGO_TARGET_DIR` na krótką ścieżkę.

Źródła i licencje: [ZRODLA.md](ZRODLA.md). Stan prac: [PLAN.md](PLAN.md). To projekt fanowski, niezwiązany z Valve.
