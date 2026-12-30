# Zadyma: plan

## Decyzje

- **Tauri 2 (Rust) + React + Motion.** Mały instalator, a Rust i Build Tools są już na komputerze.
- **Aplikacja nie dotyka procesu gry.** Bez wstrzykiwania, czytania pamięci i symulowania klawiszy. Tylko pliki `.cfg` i oficjalne Game State Integration (GSI).
- **Własny plik zamiast grzebania w cudzych.** Zmiany trafiają do `konfigurator.cfg`, a na koniec `autoexec.cfg` dochodzi jedna linia `exec konfigurator`. Istniejący autoexec zostaje. Wykonuje się po plikach gry, więc aplikacja musi pokazywać wartość, która naprawdę wygrywa.
- **Kopia przed każdym zapisem** i przycisk „Przywróć”.
- **Grafikę (`cs2_video.txt`) zapisujemy tylko przy zamkniętej grze**, bo CS2 może nadpisać plik przy wyjściu.

## Co działa w trakcie gry

| Funkcja | W trakcie gry |
|---|---|
| Podgląd konfigu i klawiszy | tak, drugi monitor lub alt-tab |
| Celownik, czułość, klawisze | tak, po zapisie jeden klawisz w grze (`exec konfigurator`) |
| Grafika | nie, wymaga restartu CS2 |
| Teleport do smoka | tylko własny serwer z `sv_cheats 1` |

Na meczu teleport nie zadziała, bo `setpos` wymaga cheatów na serwerze.

## Smoki

1. GSI podaje aplikacji nazwę mapy, więc sama otwiera właściwą mapkę.
2. Klikasz smoka. Aplikacja zapisuje `konf_smok.cfg` z `setpos`, `setang` i wyborem smoke'a.
3. W grze wciskasz jeden klawisz (`exec konf_smok`) i stoisz w miejscu rzutu, patrząc w punkt celowania.
4. Mapka pokazuje, skąd rzucasz i gdzie spada, oraz typ rzutu (zwykły, z wyskoku, z biegu).

Kliknięcie w aplikacji samo nie przeniesie gracza: w plikach CS2 nie ma `netconport`, czyli zdalnej konsoli. Stąd ten jeden klawisz.

W aplikacji jest 255 smoków z otwartej bazy (zobacz `ZRODLA.md`) i 54 z przewodników Valve, czytane z plików gry. Własne dodaje się, wklejając wynik `getpos`.

## Porady FPS

Każda porada mówi: co masz, co polecamy, wpływ (duży / średni / mały) i co tracisz. Bez wymyślonych „+37 FPS”, bo wynik zależy od sprzętu, a poradniki się nie zgadzają. Pierwsze reguły: MSAA, cienie, cząsteczki, AO, FSR, V-Sync, limit FPS. Do sprawdzenia na tym komputerze: ten sam przebieg z każdą opcją osobno.

## Kolejność

- [x] 0. Szkielet, wyszukiwanie i odczyt konfigu, workflow wydań
- [x] 1. Styl, animowany dym (rysowany w aplikacji), ikona
- [x] 2. Klawisze: klawiatura i mysz, edycja
- [x] 3. Bezpieczny zapis: kopia, `konfigurator.cfg`, przywracanie
- [x] 4. Porady FPS i edycja grafiki
- [x] 5. Celownik na nowych ustawieniach CS2 z września 2026 (piksele)
- [x] 6. Smoki: mapki z plików gry, wykrywanie mapy, dodawanie własnych
- [x] 6b. Baza smoków, instanty z respu, filtry i szukanie
- [x] 6c. Przy smoku: pozycja i kierunek gracza oraz klawisze rzutu
- [x] 6d. Dwa zdjęcia z gry przy każdym z 309 smoków (gracz i celowanie), dołączone do aplikacji w `public/zdjecia`
- [x] 6e. Sprawdzone w CS2: teleport działa. `annotation_load` i `jpeg_screenshot` nie działają w zwykłej grze, więc aplikacja ich nie używa
- [x] 6f. Celownik na widokach map z gry, 12 celowników zawodników, podpisana myszka w Klawiszach
- [x] 7. HUD: radar, kolor, wielkość, położenie i broń w ręce, z podglądem

## Co dalej

- [x] 8. **Tryb meczowy.** Zakładka Mecz otwiera się sama po wejściu na serwer. W meczu aplikacja pokazuje tylko smoki z gwiazdką dla tej mapy i strony, z dużymi zdjęciami. Mapę i stronę podaje GSI.
- [x] 9. **Trening.** F5 (lub inny wolny klawisz) znaczy „umiem, następny”, F7 „jeszcze raz”. Smoki z gwiazdką, słabsze wracają szybciej. Klawisz ustawia na własnym serwerze `mp_teamname_1`, a GSI odsyła tę nazwę do aplikacji, więc zdjęcia zmieniają się same. Sprawdzone w CS2.
- [x] 10. **Pewne smoki.** Mapy rzucone w CS2 (29.12.2026). Instanty na Mirage zmierzyłem, ale wyniku nie wpisałem do aplikacji, więc przez jakiś czas pokazywała rzuty, które trafiały w ścianę. Naprawione w kroku 22. Sprawdzone rzuty są w `src/checked.json`, a chybione przewodniki Valve w `src/missed.json` i mają ostrzeżenie. Poprawki do rzutów Valve są w `src/valve-throws.json`. Doszło 8 instantów: Dust II 2, Anubis 3, Nuke 3.
- [x] 11. **Flashe i mołotowy** w tym samym układzie co smoki: mapka, teleport i zdjęcia dla wszystkich 129.
- [x] 12. **Taktyki.** 13 gotowych i własne: kilka granatów razem, z podziałem, kto co rzuca.
- [x] 13. **Zakupy pod klawiszem.** Wybierasz klawisz, broń i granaty, aplikacja robi bind.
- [x] 14. **Przegląd konfigu.** Nazwy komend sprawdzane w bibliotekach zainstalowanej gry. Lista komend, których nie wolno łączyć w bindzie, z informacji Valve z 19.08.2024. Zbędne linie zamieniamy w komentarz, po zrobieniu kopii.
- [x] 15. **Dziennik gier.** Mapa, wynik, zabójstwa i śmierci, z podziałem na rundy, zapisywane po każdej rundzie. Aplikacja musi być otwarta w trakcie meczu. Sprawdzone na krótkim meczu z botami, jeszcze nie na prawdziwym.
- [x] 16. **Paczka dla znajomych.** Jeden plik `.cs2paczka` z granatami, gwiazdkami, taktykami, celownikiem i HUD-em. Z cudzego pliku bierzemy tylko wygląd i sprawdzone liczby, nigdy klawisze ani komendy.
- [x] 18. **Ekwipunek.** Wartość wszystkiego w złotówkach: publiczny ekwipunek ze Steama, dzienny cennik i kurs NBP. Schowków Steam nie pokazuje, więc ich zawartość jest w `schowki.json` w danych aplikacji, tylko dla konta, z którego je odczytano (29.12.2026, ekran gry). Zmiany w schowkach trzeba odczytać ponownie.
- [x] 19. **Wygląd i ruch.** Dym w tle to symulacja płynu na karcie graficznej (`src/Smoke.tsx`), mapa granatów jest makietą 3D z lotem rzutu (`src/Board.tsx`), a klawiatura świeci też od prawdziwych klawiszy. Dym staje, gdy okno nie jest aktywne albo nic się nie dzieje, żeby nie zabierać FPS w grze. Ustawienie Windows „mniej animacji” go wyłącza.
- [x] 20. **Skarbiec.** Ekwipunek pokazuje obrazy skinów w gablotach (`src/Vault.tsx`) i wykres wartości: średnie z 90, 30 i 7 dni od razu, a dzień po dniu z `wartosc.json`, zapisywanego przy każdym otwarciu zakładki. Obrazy rzeczy ze schowków są w `schowki.json` w polu `wyglad`.
- [x] 21. **Telefon jako drugi ekran.** Zakładka Mecz, „Pokaż na telefonie”. Serwer (`src-tauri/src/phone.rs`) działa tylko po włączeniu, tylko do odczytu i tylko z kluczem z kodu QR. Strona telefonu to `telefon.html` i `src/telefon.tsx`. Jeszcze niesprawdzone na prawdziwym telefonie.
- [x] 22. **Pewne i trudne rzuty, bezpieczeństwo.** Wszystkie rzuty w ruchu zmierzone drugi raz w CS2, a trafienie liczone także w pionie. Chybione i niepewne usunięte: zostało 214 smoków, 54 od Valve oraz 112 flashy i mołotowów własnych plus 2 od Valve. Trudne mają znaczek, miejsce 1 (celowanie), miejsce 2 (rzut) z `src/trudne.json` i trzecie zdjęcie. Analiza VAC jest w `BEZPIECZENSTWO.md`.
- [x] 23. **Mniej zakładek.** Z 14 zrobiło się 8, od najważniejszej: Granaty (Rzuty, Taktyki, Trening), Mecz (Na żywo, Dziennik), Celownik, HUD, Klawisze (Klawisze, Zakupy), FPS, Ekwipunek, Konfig (Kopie, Przegląd, Paczka).
- [x] 24. **Do 1.0.1.** Instanty do okna na Mirage z respów 1, 2, 4 i 5: W i jumpthrow w tej samej chwili, 40 z 40 trafień w grze, także z celownikiem przesuniętym o pół stopnia. Prawdziwy AK w podglądzie HUD. Płynność 232–240 klatek na monitorze 240 Hz. Telefon działa też, gdy komputer jest na kablu i w Wi-Fi.
- [ ] 25. **Do 1.1.** Gotowe: podpowiedzi na rundę (kasa i własne granaty z GSI, domyślnie wyłączone), telefon sam reagujący na zmianę sieci, najsłabsza mapa w Dzienniku, taktyka jako kod na Discorda. Podpowiedzi sprawdzone w CS2 z botami: zakupy, ceny, rzut, śmierć i zamiana stron. Zostało: więcej granatów na Dust II.
- [x] 17. **GitHub.** Publiczne repozytorium `piotrusioo/zadyma`, instalator w wydaniach i aktualizacje z aplikacji.
- [x] 26. **Znajomi.** Ranking w Ekwipunku. Lista osób pochodzi z `localconfig.vdf` Steama na tym komputerze (tylko odczyt), a rzeczy z publicznych ekwipunków, pobieranych powoli w tle (`src-tauri/src/friends.rs`). Wyniki leżą w `znajomi/` w danych aplikacji i odświeżają się raz dziennie. Schowków znajomych Steam nie pokazuje.
- [x] 27. **Prawdziwy zrzut w podglądzie HUD.** Obraz z gry na Mirage zamiast rysunku, a suwaki dalej działają. Porównany z grą przy tych samych ustawieniach: różnica koloru radaru i dołu ekranu średnio 2 do 4 na 255.
- [x] 28. **Mocniejszy wygląd.** Kamera w podglądzie HUD-u podjeżdża do zmienianej rzeczy, strzelnica w Celowniku z czułością z CS2 i rekordem, radar z wiązką w pustym Meczu, pasek postępu w FPS, podświetlenie przełączników przejeżdża między opcjami. Zmierzone: 237 do 240 klatek na sekundę.
- [x] 29. **Start i Klawisze od nowa.** Start to widok z gry: Mirage, dym do rozgarnięcia myszą i AK, które strzela po kliknięciu. Klawiatura ma ciemne nasadki podświetlone kolorem grupy i krótkie nazwy, z których żadna nie jest ucięta. Klawisz schodzi w dół, gdy wciskasz go u siebie.
- [x] 30. **Klik w kropkę na mapie.** Kliknięcie w kropkę lub obok niej otwiera ten granat. Po najechaniu widać nazwę, a gdy z jednego miejsca leci kilka granatów, pojawia się lista do wyboru. Działa też w Taktykach.
- [x] 31. **Ostra mapa po przybliżeniu.** Karta graficzna powiększa mapkę z gry i wyostrza krawędzie, a łuk rzutu jest gładki.
- [x] 32. **Lupa na zdjęciach celowania.** W rogu zdjęcia widać powiększony środek ekranu z dokładnym punktem celowania.

Kolejność: 10 przed 11, żeby nowe granaty od razu dodawać już sprawdzonym sposobem. 17 można zrobić w każdej chwili.

Nie robimy: nakładki na grę, automatycznych rzutów i czytania pamięci CS2.

## Do sprawdzenia w grze

- Czy `exec` w trakcie gry czyta świeżo zapisany plik.
- Czy podgląd celownika zgadza się z grą, zwłaszcza przerwa.
- Czy `konf_smok.cfg` przenosi dokładnie w miejsce rzutu.
- Czy `autoexec.cfg` uruchamia się sam, bez opcji startowych.

## Dla znajomych

Instalator bez płatnego podpisu pokaże ostrzeżenie SmartScreen. Repozytorium publiczne: wystarczy link. Prywatne: każdy znajomy potrzebuje konta GitHub i zaproszenia.
