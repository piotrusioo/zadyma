import { useEffect, useState } from "react";
import { listen } from "@tauri-apps/api/event";
import { api, type Editor, type Game } from "../config";
import { maps } from "../data";

const mapName = (id: string) => maps.find(([m]) => m === id)?.[1] ?? id.replace(/^\w+?_/, "");
const modes: Record<string, string> = { competitive: "Turniejowy lub Premier", premier: "Premier", scrimcomp2v2: "Skrzydłowy", casual: "Uproszczony" };
const when = new Intl.DateTimeFormat("pl", { day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" });
const result = (g: Game) => (!g.done ? "Przerwany" : g.score[0] > g.score[1] ? "Wygrana" : g.score[0] < g.score[1] ? "Przegrana" : "Remis");
/** Tyle rund na jednej stronie, żeby wynik nie był przypadkiem jednego meczu. */
const ENOUGH = 24;
/** Najsłabsza mapa i strona, jeśli jest z czego wnioskować. */
function weakest(games: Game[]) {
  const sides = new Map<string, { map: string; side: "CT" | "T"; won: number; all: number }>();
  for (const g of games) for (const r of g.rounds) {
    const key = g.map + r.side, s = sides.get(key) ?? { map: g.map, side: r.side, won: 0, all: 0 };
    s.all++; s.won += Number(r.won);
    sides.set(key, s);
  }
  const worst = [...sides.values()].filter((s) => s.all >= ENOUGH).sort((a, b) => a.won / a.all - b.won / b.all)[0];
  return worst && worst.won / worst.all < 0.5 ? worst : undefined;
}
const percent = (part: number, all: number) => (all ? `${Math.round((part / all) * 100)}%` : "–");

function Rounds({ game }: { game: Game }) {
  return (
    <ol className="rounds">
      {game.rounds.map((r, i) => (
        <li
          key={r.n}
          data-won={r.won || undefined}
          data-swap={(i > 0 && game.rounds[i - 1].side !== r.side) || undefined}
          aria-label={`Runda ${r.n}, ${r.side}: ${r.won ? "wygrana" : "przegrana"}, zabójstwa ${r.kills}${r.deaths ? ", śmierć" : ""}`}
          title={`Runda ${r.n}, ${r.side}`}
        >
          <b>{r.kills || ""}</b>
          <span>{r.deaths ? "×" : ""}</span>
        </li>
      ))}
    </ol>
  );
}

export default function Journal({ config, setConfig, notify, practice }: Editor) {
  const [games, setGames] = useState<Game[]>();
  const [asking, setAsking] = useState<number>();

  useEffect(() => {
    const load = () => api.games().then(setGames).catch((e) => notify(String(e), true));
    load();
    const stops = [listen("games", load), listen<string>("games_error", (e) => notify(e.payload, true))];
    return () => stops.forEach((s) => s.then((f) => f()));
  }, [notify]);

  async function enable() {
    try { await api.enableMapDetection(); setConfig({ ...config, mapDetection: true, journal: true }); notify(config.gameRunning ? "Włączone. Zadziała po ponownym uruchomieniu CS2." : "Włączone. Zagraj mecz z otwartą aplikacją."); }
    catch (e) { notify(String(e), true); }
  }
  async function remove(id: number) {
    try { setGames(await api.deleteGame(id)); setAsking(undefined); } catch (e) { notify(String(e), true); }
  }

  const perMap = [...new Set((games ?? []).map((g) => g.map))].map((map) => {
    const played = games!.filter((g) => g.map === map), done = played.filter((g) => g.done);
    const side = (s: string) => played.flatMap((g) => g.rounds).filter((r) => r.side === s);
    const [ct, t] = [side("CT"), side("T")];
    return {
      map, count: played.length, wins: done.filter((g) => g.score[0] > g.score[1]).length, done: done.length,
      ct: percent(ct.filter((r) => r.won).length, ct.length), t: percent(t.filter((r) => r.won).length, t.length),
      kills: played.reduce((n, g) => n + g.totals.kills, 0), deaths: played.reduce((n, g) => n + g.totals.deaths, 0),
    };
  }).sort((a, b) => b.count - a.count);

  const weak = weakest(games ?? []);

  return (
    <>
      <header>
        <h2>Dziennik</h2>
        {!config.journal && <button className="main" onClick={enable}>Włącz dziennik</button>}
      </header>
      {!config.journal && <p className="lead-text">CS2 samo wysyła wynik i Twoje statystyki do aplikacji. Dane zostają na tym komputerze.</p>}
      {config.journal && games?.length === 0 && <p className="lead-text">Jeszcze pusto. Mecz zapisze się sam, jeśli aplikacja jest otwarta w trakcie gry.</p>}
      {weak && (
        <section className="round-now weak">
          <h3>Najtrudniej masz na {mapName(weak.map)} w {weak.side}</h3>
          <p>Wygrane rundy: {weak.won} z {weak.all}, czyli {percent(weak.won, weak.all)}.</p>
          {maps.some(([m]) => m === weak.map) && <button className="main" onClick={() => practice(weak.map)}>Poćwicz granaty</button>}
        </section>
      )}
      {perMap.length > 0 && (
        <table>
          <thead><tr><th>Mapa</th><th>Wygrane mecze</th><th>Rundy w CT</th><th>Rundy w T</th><th>Zabójstwa / śmierci</th></tr></thead>
          <tbody>
            {perMap.map((m) => (
              <tr key={m.map}><th>{mapName(m.map)}</th><td>{m.wins} z {m.done}</td><td>{m.ct}</td><td>{m.t}</td><td>{m.kills} / {m.deaths}</td></tr>
            ))}
          </tbody>
        </table>
      )}
      <ul className="games">
        {games?.map((g) => (
          <li key={g.id}>
            <div className="game-head">
              <strong className="score" data-won={(g.done && g.score[0] > g.score[1]) || undefined}>{g.score[0]}:{g.score[1]}</strong>
              <div><h3>{mapName(g.map)}</h3><p>{result(g)}, {when.format(g.id * 1000)}, {modes[g.mode] ?? g.mode}</p></div>
              <p className="kda"><b>{g.totals.kills}</b> zabójstw <b>{g.totals.deaths}</b> śmierci <b>{g.totals.assists}</b> asyst</p>
              {asking === g.id
                ? <span className="row">Usunąć? <button className="quiet" onClick={() => remove(g.id)}>Tak</button><button className="quiet" onClick={() => setAsking(undefined)}>Nie</button></span>
                : <button className="link" aria-label={`Usuń mecz: ${mapName(g.map)}, ${when.format(g.id * 1000)}`} onClick={() => setAsking(g.id)}>Usuń</button>}
            </div>
            <Rounds game={g} />
          </li>
        ))}
      </ul>
      {!!games?.length && <p className="hint">Jasna runda to wygrana. Liczba to Twoje zabójstwa, × to śmierć. Przerwa oznacza zmianę stron.</p>}
    </>
  );
}
