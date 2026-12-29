# Źródła

- `src/smokes.json`: na podstawie [CS2-annotations](https://github.com/ReneRebsdorf/CS2-annotations), licencja poniżej. Usunięte powtórki, przetłumaczone sposoby rzutu.
- Przewodniki „Od Valve” aplikacja czyta z zainstalowanej gry. Nie są częścią tego repozytorium.
- Celowniki zawodników: [crosshair-forge.com](https://crosshair-forge.com/cs2-crosshairs/), stan na 16 grudnia 2026.
- Tła celownika aplikacja czyta z zainstalowanej gry.
- `public/zdjecia`: własne zrzuty ekranu z CS2. Mapy i grafika gry należą do Valve.
- Rzuty z respu rozpoznane także dzięki [cs2-spawns](https://github.com/setposgg/cs2-spawns) z setpos.gg (CC BY 4.0).

MIT License

Copyright (c) 2025 Rene Rebsdorf

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
- Lista komend, których CS2 nie pozwala łączyć w jednym bindzie: Valve, Release Notes for 8/19/2024 (kanał wiadomości Steam, aplikacja 730).
- Ceny w zakładce Ekwipunek: [CSGO Trader](https://csgotrader.app) (`prices.csgotrader.app`, ceny z rynku Steam, raz dziennie) i kurs dolara z API Narodowego Banku Polskiego. Aplikacja pobiera cały cennik, więc nie wysyła tam żadnych danych gracza.
- Obrazy skinów ładują się z serwera Steama (`community.akamai.steamstatic.com`) i nie są częścią aplikacji.
- Kod QR: [uqr](https://github.com/unjs/uqr), MIT.

## Ikona i baner

`public/ikona.webp`, `docs/baner.webp` i `src-tauri/icons`: jaskółka dymówka w dymie, obraz wygenerowany 29.12.2026 w ElevenLabs (model gpt-image-2.5-sunburst) na potrzeby tej aplikacji.

## Grafika startowa

`public/start.webp`: obraz wygenerowany 29.12.2026 w ElevenLabs (model gpt-image-2.5-sunburst) na potrzeby tej aplikacji. Nie pochodzi z gry.
