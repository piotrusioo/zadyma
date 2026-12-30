# Czy Zadyma może dać VAC?

Stan na 30 grudnia 2026. Kod sprawdzony linia po linii, zasady w oficjalnych źródłach Valve.

**Wniosek:** w aplikacji nie ma niczego, co Valve opisuje jako cheat. Nie dotyka uruchomionej gry i nie zmienia jej plików z kodem. Nikt poza Valve nie może jednak dać 100% gwarancji, bo Valve nie publikuje listy dozwolonych programów, a pomyłkowe bany się zdarzały (np. sterowniki AMD w 2023, poprawki z 8.12.2025 i 22.01.2026). Valve te bany cofało.

## Za co jest VAC

Według [Pomocy Steam](https://help.steampowered.com/en/faqs/view/571A-97DA-70E9-FF74) VAC banuje za modyfikacje gry, które dają przewagę, w tym za zmiany w jej plikach wykonywalnych i bibliotekach DLL. [Valve Developer Community](https://developer.valvesoftware.com/wiki/Valve_Anti-Cheat) pisze o obcym kodzie podpiętym do gry.

## Co sprawdziłem

| # | Pytanie | Wynik |
|---|---|---|
| 1 | Czy wstrzykuje kod do gry? | Nie. |
| 2 | Czy otwiera proces gry lub czyta jej pamięć? | Nie. Wcześniej biblioteka `sysinfo` otwierała wszystkie procesy z prawem odczytu pamięci, żeby sprawdzić, czy CS2 działa. Usunięta. Teraz aplikacja czyta tylko nazwy z listy programów Windows. |
| 3 | Czy zmienia `.exe`, `.dll` albo `.vpk`? | Nie. Zapisuje tylko pliki wymienione niżej. |
| 4 | Czy wysyła klawisze lub ruchy myszy? | Nie. |
| 5 | Czy podsłuchuje klawiaturę w tle? | Nie. Widzi klawisze tylko we własnym oknie. |
| 6 | Czy rysuje coś na ekranie gry? | Nie, nie ma nakładki. |
| 7 | Czy tworzy zakazane bindy? | Nie. Jeden klawisz nie robi kilku ruchów. Ekran Konfig → Przegląd ostrzega przed takimi bindami. Od wersji 1.0 nie ma też żadnych opóźnień (`sleep`, `exec_async`). |
| 8 | Czy teleport do smoka działa na meczu? | Nie. Wymaga `sv_cheats 1`, a serwery Valve na to nie pozwalają. |
| 9 | Czy podgląda grę w niedozwolony sposób? | Nie. Mapę, wynik i Twoje własne dane wysyła sama gra przez [Game State Integration](https://developer.valvesoftware.com/wiki/Counter-Strike:_Global_Offensive_Game_State_Integration), funkcję Valve. Aplikacja nie dostaje pozycji ani broni innych graczy. Więcej w „Podpowiedzi na rundę”. |
| 10 | Czy cudza paczka może przemycić komendę? | Nie. Przyjmowane są tylko ustawienia wyglądu z listy i same liczby. |

Punktu 2 i 4 pilnuje automatyczny test `never_touches_other_processes`.

W gotowym `zadyma.exe` nie ma nazw `OpenProcess`, `ReadProcessMemory`, `WriteProcessMemory`, `CreateRemoteThread` ani `SetWindowsHookEx`. Są trzy inne nazwy, które mogą dziwić. Wszystkie pochodzą z biblioteki okien `tao`, nie z naszego kodu:

- `SendInput`: biblioteka może nim wysunąć okno na wierzch, stukając w Alt. Dzieje się to tylko przy starcie na pełnym ekranie albo na wyraźne polecenie programu. Zadyma nie robi ani jednego, ani drugiego.
- `GetAsyncKeyState`: sprawdza Shift, Ctrl i Alt, gdy piszesz w oknie aplikacji.
- `RegisterRawInputDevices`: odbiera mysz i klawiaturę tylko wtedy, gdy okno aplikacji jest aktywne.

Samo okno wyświetla Microsoft Edge WebView2, osobny program wbudowany w Windows.

## Ranking znajomych

Nie ma nic wspólnego z grą. Aplikacja czyta z pliku Steama na tym komputerze tylko nazwy, numery i obrazki znajomych, niczego w nim nie zmienia. Potem pyta stronę Steam o ich publiczne ekwipunki, tak jak robi to przeglądarka, bez logowania i bez Twojego konta. Wyniki zostają na komputerze.

## Podpowiedzi na rundę

Od następnej wersji po 1.0.1 można włączyć podpowiedzi w zakładce Mecz. Na początku są wyłączone.

**Co czytają:** numer i fazę rundy, Twoją kasę, kamizelkę i hełm oraz to, czy masz karabin i jakie granaty. To samo widzisz na własnym ekranie. Po Twojej śmierci gra podaje dane kolegi, więc aplikacja je pomija.

**Czego nie proszą:** pozycji, broni i kasy innych graczy, lecących granatów ani czasu bomby. Pilnuje tego test `never_asks_for_other_players`. Według Valve pozycje wszystkich graczy i granaty dostają i tak tylko obserwatorzy i GOTV.

**Dlaczego to nie jest podglądanie gry:** aplikacja o nic gry nie pyta i jej nie otwiera. CS2 samo wysyła te dane pod adres na Twoim komputerze.

- Valve [opisuje GSI](https://developer.valvesoftware.com/wiki/Counter-Strike:_Global_Offensive_Game_State_Integration) jako sposób dla zewnętrznych programów i pokazuje przykład dla zwykłego gracza, z bronią włącznie.
- Valve dalej to rozwija. Aktualizacja CS2 z 18 listopada 2026 dodała do GSI nowe pole, a z 17 października 2023 naprawiła brakujące dane.
- Przejrzałem 400 ogłoszeń CS2 od 2017 do 17 grudnia 2026. W żadnym nie ma zakazu GSI ani banów za nie.
- Podobne aplikacje już są: [Economy Tool](https://www.overwolf.com/browse-by-game/counter-strike-2) podpowiada zakupy w trakcie meczu, a [MyCS](https://www.mycs.app/) czyta rundę przez GSI. Obie rysują po ekranie gry, czego Zadyma nie robi. Nie znalazłem zgłoszenia bana za samo GSI.

**Czego nie wiadomo:** Valve nigdzie nie napisało wprost „za GSI nie ma VAC-a”. To wniosek z tego, że samo je zrobiło i opisało.

## Jakie pliki zapisuje

- `game/csgo/cfg/konfigurator.cfg`, `konf_smok.cfg`, `konf_nast.cfg`: zwykłe komendy konsoli
- `game/csgo/cfg/autoexec.cfg`: dopisuje jedną linię `exec konfigurator`, a w Przeglądzie może wyłączyć martwe linie na Twoje kliknięcie
- `game/csgo/cfg/gamestate_integration_cs2konfigurator.cfg`: włącza Game State Integration
- `cs2_video.txt` w folderze Steam: tylko przy zamkniętej grze
- własny folder w AppData

Przed zmianą ustawień robi kopię (Konfig → Kopie). Pliki gry `.vpk` czyta, żeby pokazać mapy. Biblioteki gry czyta z dysku tylko w Przeglądzie i tylko przy zamkniętej grze.

## Zasady Valve dla bindów

[Od 19 sierpnia 2024](https://store.steampowered.com/news/app/730) na serwerach Valve automatyzowanie kilku akcji jednym klawiszem może skończyć się wyrzuceniem z meczu. Jumpthrow robi się ręcznie: skok i puszczenie myszy. Tak uczy go Zadyma.

## FACEIT

[FACEIT](https://support.faceit.com/hc/en-us/articles/360015788779-What-is-deemed-to-be-a-cheat) wymienia jako bezpieczne zmiany w plikach `.cfg`. Zakazuje też każdej zewnętrznej pomocy, która daje nieuczciwą przewagę, i sam decyduje, co nią jest. Podpowiedzi na rundę mogą tak zostać potraktowane, a samej Zadymy FACEIT nie oceniał. **Dlatego zamknij aplikację przed meczem na FACEIT.** Ustawienia zostają w grze.

## Dla siebie

- Pobieraj Zadymę tylko z tego repozytorium.
- Nie podawaj aplikacji hasła do Steama. Nigdy o nie nie zapyta.
- Jeśli grasz o duże pieniądze w skinach, najbezpieczniej jest nie mieć podczas gry włączonych żadnych dodatkowych programów. Zadyma też nie musi wtedy działać.
