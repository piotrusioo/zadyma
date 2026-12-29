# Czy Zadyma może dać VAC?

Stan na 29 grudnia 2026. Kod sprawdzony linia po linii, zasady w oficjalnych źródłach Valve.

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
| 9 | Czy podgląda grę w niedozwolony sposób? | Nie. Mapę i wynik wysyła sama gra przez [Game State Integration](https://developer.valvesoftware.com/wiki/Counter-Strike:_Global_Offensive_Game_State_Integration), funkcję Valve. Aplikacja nie dostaje pozycji przeciwników. |
| 10 | Czy cudza paczka może przemycić komendę? | Nie. Przyjmowane są tylko ustawienia wyglądu z listy i same liczby. |

Punktu 2 i 4 pilnuje automatyczny test `never_touches_other_processes`.

W gotowym `zadyma.exe` nie ma nazw `OpenProcess`, `ReadProcessMemory`, `WriteProcessMemory`, `CreateRemoteThread` ani `SetWindowsHookEx`. Są trzy inne nazwy, które mogą dziwić. Wszystkie pochodzą z biblioteki okien `tao`, nie z naszego kodu:

- `SendInput`: biblioteka może nim wysunąć okno na wierzch, stukając w Alt. Dzieje się to tylko przy starcie na pełnym ekranie albo na wyraźne polecenie programu. Zadyma nie robi ani jednego, ani drugiego.
- `GetAsyncKeyState`: sprawdza Shift, Ctrl i Alt, gdy piszesz w oknie aplikacji.
- `RegisterRawInputDevices`: odbiera mysz i klawiaturę tylko wtedy, gdy okno aplikacji jest aktywne.

Samo okno wyświetla Microsoft Edge WebView2, osobny program wbudowany w Windows.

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

[FACEIT](https://support.faceit.com/hc/en-us/articles/360015788779-What-is-deemed-to-be-a-cheat) wymienia jako bezpieczne zmiany w plikach `.cfg`. Samej Zadymy FACEIT nie oceniał. Jeśli chcesz mieć spokój, zamknij aplikację przed meczem na FACEIT. Ustawienia zostają w grze.

## Dla siebie

- Pobieraj Zadymę tylko z tego repozytorium.
- Nie podawaj aplikacji hasła do Steama. Nigdy o nie nie zapyta.
- Jeśli grasz o duże pieniądze w skinach, najbezpieczniej jest nie mieć podczas gry włączonych żadnych dodatkowych programów. Zadyma też nie musi wtedy działać.
