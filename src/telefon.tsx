import { useEffect, useMemo, useState } from "react";
import { createRoot } from "react-dom/client";
import { AnimatePresence, MotionConfig, motion } from "motion/react";
import type { Match, Overview, Side, Smoke, Values } from "./config";
import { maps } from "./data";
import Board from "./Board";
import Photos from "./Photos";
import RoundNow from "./RoundNow";
import { adviceFor, fitting } from "./round";
import Throw from "./Throw";
import { community, fullName, kindOf, reach, sideOf, isHard, walk } from "./training";
import valveThrows from "./valve-throws.json";
import "@fontsource-variable/sofia-sans";
import "@fontsource-variable/sofia-sans-extra-condensed";
import "./app.css";
import "./telefon.css";

/** Klucz z kodu QR zostaje w telefonie, żeby strona działała też po odświeżeniu. */
const key = (() => {
  const fresh = location.hash.slice(1);
  try {
    if (/^[0-9a-f]{32}$/.test(fresh)) { localStorage.setItem("klucz", fresh); history.replaceState(null, "", "/"); return fresh; }
    return localStorage.getItem("klucz") ?? "";
  } catch { return fresh; }
})();
class Refused extends Error {}
async function ask(path: string, limit = 8000) {
  const r = await fetch(`/api/${path}`, { headers: { "X-Klucz": key }, signal: AbortSignal.timeout(limit) });
  if (r.status === 401 || r.status === 403) throw new Refused();
  if (!r.ok) throw new Error(String(r.status));
  return r;
}
const get = async <T,>(path: string) => (await ask(path)).json() as Promise<T>;

function useLive() {
  const [live, setLive] = useState<{ match: Match | null; stars: string[] }>();
  const [state, setState] = useState<"łączę" | "jest" | "brak" | "zły kod">("łączę");
  useEffect(() => {
    let on = true, timer = 0, misses = 0, before = "";
    const look = async () => {
      if (!document.hidden) {
        try {
          const text = await (await ask("stan", 2500)).text();
          if (!on) return;
          misses = 0;
          setState("jest");
          if (text !== before) { before = text; setLive(JSON.parse(text)); }
        } catch (e) {
          if (!on) return;
          if (e instanceof Refused) setState("zły kod");
          else if (++misses > 1) setState("brak");
        }
      }
      if (on) timer = window.setTimeout(look, 1500);
    };
    look();
    const back = () => { if (!document.hidden) { clearTimeout(timer); look(); } };
    document.addEventListener("visibilitychange", back);
    return () => { on = false; clearTimeout(timer); document.removeEventListener("visibilitychange", back); };
  }, []);
  return { live, state };
}

function useMap(map: string) {
  const [radar, setRadar] = useState<{ map: string; url: string; o: Overview }>();
  const [official, setOfficial] = useState<Smoke[]>([]);
  useEffect(() => {
    let on = true, url = "";
    setRadar(undefined); setOfficial([]);
    // Bez mapki zostają zdjęcia, więc błąd nie zatrzymuje reszty.
    get<Smoke[]>(`rzuty/${map}`).then((l) => on && setOfficial(l.map((s) => ({ ...s, throw: (valveThrows as Record<string, string>)[s.id] ?? s.throw })))).catch(() => {});
    Promise.all([ask(`radar/${map}`).then((r) => r.blob()), get<Overview>(`mapa/${map}`)]).then(([b, o]) => { if (on) setRadar({ map, url: (url = URL.createObjectURL(b)), o }); }).catch(() => {});
    return () => { on = false; URL.revokeObjectURL(url); };
  }, [map]);
  return { radar, official };
}

function Detail({ s, radar, binds, onBack }: { s: Smoke; radar?: { url: string; o: Overview }; binds: Values; onBack: () => void }) {
  const to = ([x, y]: number[]) => [(x - radar!.o.x) / radar!.o.scale, (radar!.o.y - y) / radar!.o.scale];
  const kind = kindOf(s), at = radar && to(s.pos), end = radar && s.land && to(s.land), way = walk(s), two = radar && way && to(way.to);
  return (
    <motion.section className="detail" initial={{ y: "100%" }} animate={{ y: 0 }} exit={{ y: "100%" }} transition={{ type: "spring", bounce: 0.12, duration: 0.55 }}>
      <header><button className="quiet" onClick={onBack}>Wróć</button><h2>{fullName(s)}</h2></header>
      <Photos smoke={s} />
      <Throw smoke={s} binds={binds} />
      {s.note && <p className="note">{s.note}</p>}
      {radar && at && end && (
        <div className="map">
          <Board image={radar.url} alt="Mapka rzutu" close flights={[{ id: s.id, from: at, to: end, r: reach[kind] / radar.o.scale, kind }]}>
            <line x1={at[0]} y1={at[1]} x2={end[0]} y2={end[1]} /><circle className="spot" cx={at[0]} cy={at[1]} r="13" />{two && <><circle className="spot two" cx={two[0]} cy={two[1]} r="13" /></>}
          </Board>
        </div>
      )}
    </motion.section>
  );
}

function App() {
  const { live, state } = useLive();
  const [start, setStart] = useState<{ binds: Values; mine: Smoke[] }>({ binds: {}, mine: [] });
  const [map, setMap] = useState("de_mirage");
  const [side, setSide] = useState<Side>("T");
  const [only, setOnly] = useState(true);
  const [open, setOpen] = useState<string>();
  const { radar, official } = useMap(map);
  const match = live?.match;

  useEffect(() => { if (state === "jest") get<typeof start>("start").then(setStart).catch(() => {}); }, [state]);
  // Gra podaje mapę i stronę. Wybór palcem obowiązuje do następnej zmiany w grze.
  useEffect(() => { if (match && maps.some(([m]) => m === match.map)) { setMap(match.map); setOpen(undefined); } }, [match?.map]);
  useEffect(() => { if (match?.side) { setSide(match.side); setOpen(undefined); } }, [match?.side]);

  const all = useMemo(() => [...start.mine, ...official, ...community].filter((s) => s.map === map), [start.mine, official, map]);
  const here = all.filter((s) => (sideOf(s) ?? side) === side), starred = here.filter((s) => live?.stars.includes(s.id));
  // Bez gwiazdek pokazujemy wszystko, żeby telefon nie był pusty.
  const advice = adviceFor(match, map, side), phase = match?.now?.phase;
  const mine = fitting(starred, advice, phase);
  const list = only && mine.length ? mine : fitting(here, advice, phase);
  const shown = all.find((s) => s.id === open);

  if (state === "zły kod" || !key) return <div className="lost"><h1>Zeskanuj kod jeszcze raz</h1><p>Ten kod już nie działa. Nowy znajdziesz na komputerze: zakładka Mecz, przycisk „Pokaż na telefonie”.</p></div>;
  return (
    <MotionConfig reducedMotion="user">
      <div className="phone" data-side={side} inert={!!shown}>
        <header>
          <select aria-label="Mapa" value={map} onChange={(e) => { setMap(e.target.value); setOpen(undefined); }}>{maps.map(([id, name]) => <option key={id} value={id}>{name}</option>)}</select>
          <div className="sides">{(["T", "CT"] as Side[]).map((s) => <button key={s} aria-pressed={side === s} onClick={() => setSide(s)}>{s}</button>)}</div>
        </header>
        <p className="linked" data-on={state === "jest" || undefined} role="status">{state === "brak" ? "Nie widzę komputera. Sprawdź, czy aplikacja jest otwarta." : state === "łączę" ? "Łączę…" : match ? "Mecz trwa" : "Czekam na mecz"}</p>
        <RoundNow advice={advice} />
        {starred.length > 0 ? (
          <div className="chips"><button aria-pressed={only} onClick={() => setOnly(true)}>Z gwiazdką {starred.length}</button><button aria-pressed={!only} onClick={() => setOnly(false)}>Wszystkie {here.length}</button></div>
        ) : live && <p className="hint">Daj gwiazdkę swoim granatom na komputerze, a zostaną tu tylko one.</p>}
        <AnimatePresence mode="wait">
          <motion.ul key={`${map}${side}${only}`} className="tiles" initial={{ opacity: 0, y: 24 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.25 }}>
            {list.map((s) => (
              <li key={s.id}>
                <button onClick={() => setOpen(s.id)}>
                  <img src={`/zdjecia/${s.id}_gracz.webp`} alt="" loading="lazy" width={960} height={768} onError={(e) => { e.currentTarget.hidden = true; }} />
                  <span><b>{fullName(s)}</b><small>{isHard(s) && <em className="hard">Trudny</em>}{s.throw}</small></span>
                </button>
              </li>
            ))}
          </motion.ul>
        </AnimatePresence>
      </div>
      <AnimatePresence>{shown && <Detail key={shown.id} s={shown} radar={radar} binds={start.binds} onBack={() => setOpen(undefined)} />}</AnimatePresence>
    </MotionConfig>
  );
}

createRoot(document.getElementById("root")!).render(<App />);
