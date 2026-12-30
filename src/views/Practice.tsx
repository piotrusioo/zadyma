import { useEffect, useRef, useState } from "react";
import { listen } from "@tauri-apps/api/event";
import { AnimatePresence, motion } from "motion/react";
import { api, type Editor, type Smoke } from "../config";
import { maps } from "../data";
import Photos from "../Photos";
import Throw from "../Throw";
import { fullName, grade, KNOWN, pickNext, useSmokes, useTraining } from "../training";

type Session = { current?: Smoke; next: Smoke; step: number; repeats: number };

export default function Practice({ config, setConfig, notify, practiceMap }: Editor) {
  const [map, setMap] = useState(practiceMap ?? "de_mirage");
  const [gameMap, setGameMap] = useState<string>();
  const { training, latest, update } = useTraining(notify);
  const [session, setSession] = useState<Session>();
  const live = useRef<Session>(undefined);

  const all = useSmokes(map, notify);
  const smokes = all.filter((s) => training?.stars.includes(s.id));
  const instants = all.filter((s) => s.instant);
  const level = (s: Smoke) => training?.progress[s.id]?.level ?? 0;
  const [again, next] = [config.smokeKey ?? "F7", config.nextKey ?? "następny"];

  async function prepare(s: Session) {
    live.current = s;
    setSession(s);
    try { return await api.train(config.account.id, s.current, s.next, s.step); } catch (e) { notify(String(e), true); }
  }

  async function start() {
    const first = pickNext(smokes, latest.current?.progress ?? {});
    if (!first) return;
    const ready = config.nextKey && config.smokeKey && config.mapDetection;
    const fresh = await prepare({ next: first, step: 1, repeats: 0 });
    if (!fresh) return stop();
    setConfig(fresh);
    if (!fresh.nextKey) notify("Nie mam wolnego klawisza F1–F8. Zwolnij jeden w Klawiszach.", true);
    else if (!ready) notify(config.mapDetection && config.reloadKey ? `Dodałem klawisze. Wciśnij raz ${config.reloadKey} w grze.` : "Dodałem klawisze. Zadziałają po ponownym uruchomieniu CS2.");
  }

  function stop() {
    live.current = undefined;
    setSession(undefined);
    api.endTraining().catch((e) => notify(String(e), true));
  }

  /** Przejście do przygotowanego smoka. Ocenę dostaje ten, z którego schodzimy. */
  function advance(rate: boolean) {
    const s = live.current;
    if (!s) return;
    if (rate && s.current) { const id = s.current.id; update((t) => ({ ...t, progress: grade(t.progress, id, s.repeats) })); }
    const after = pickNext(smokes, latest.current?.progress ?? {}, s.next.id);
    if (after) prepare({ current: s.next, next: after, step: s.step + 1, repeats: 0 });
  }

  const onKey = useRef<(step: number, letter: string) => void>(undefined);
  onKey.current = (step, letter) => {
    const s = live.current;
    // Gra powtarza ostatni sygnał, więc liczy się tylko bieżący krok.
    if (!s || step !== s.step) return;
    if (letter === "N") advance(true);
    else prepare({ ...s, step: s.step + 1, repeats: s.repeats + 1 });
  };
  useEffect(() => {
    const stops = [
      listen<[number, string]>("training", (e) => onKey.current?.(...e.payload)),
      listen<string>("map", (e) => {
        setGameMap(e.payload);
        if (!live.current && maps.some(([m]) => m === e.payload)) setMap(e.payload);
      }),
    ];
    return () => {
      stops.forEach((s) => s.then((f) => f()));
      if (live.current) api.endTraining().catch(() => {});
    };
  }, []);

  const mapName = maps.find(([m]) => m === map)?.[1];
  const now = session?.current;

  return (
    <>
      <header>
        <h2>Trening</h2>
        <div className="row">
          {session && <button className="quiet" onClick={stop}>Zakończ</button>}
          <select aria-label="Mapa" value={map} disabled={!!session} onChange={(e) => setMap(e.target.value)}>
            {maps.map(([id, name]) => <option key={id} value={id}>{name}</option>)}
          </select>
        </div>
      </header>
      <div className="practice">
        <section>
          {session && gameMap && gameMap !== map && <p role="alert">W CS2 masz inną mapę. Włącz {mapName}.</p>}
          {!session ? (
            <div className="intro">
              <ol>
                <li>W CS2 włącz własny serwer na mapie {mapName} i wybierz drużynę.</li>
                <li>Kliknij „Zacznij trening” i wróć do gry.</li>
                <li>{config.nextKey ? <><kbd>{next}</kbd> przenosi do następnego granatu, <kbd>{again}</kbd> powtarza rzut.</> : "Dostaniesz dwa klawisze: następny granat i powtórz rzut."}</li>
              </ol>
              {smokes.length ? <button className="main" onClick={start}>Zacznij trening</button> : (
                <>
                  <p>Trening bierze granaty z gwiazdką. Na mapie {mapName} nie masz jeszcze żadnego.</p>
                  {instants.length > 0
                    ? <button className="main" onClick={() => update((t) => ({ ...t, stars: [...new Set([...t.stars, ...instants.map((s) => s.id)])] }))}>Dodaj instanty ({instants.length})</button>
                    : <p className="hint">Gwiazdki dajesz w zakładce Granaty.</p>}
                </>
              )}
            </div>
          ) : (
            <AnimatePresence mode="wait" initial={false}>
              <motion.div key={now?.id ?? "start"} className="stage" initial={{ opacity: 0, x: 24 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -24 }} transition={{ duration: 0.18 }}>
                {now ? (
                  <>
                    <h3>{fullName(now)}</h3>
                    <Photos key={now.id} smoke={now} />
                    <div className="stage-foot">
                      <Throw smoke={now} binds={config.binds} />
                      <div className="verdict">
                        <p><kbd>{again}</kbd> Jeszcze raz{session.repeats > 0 && ` (${session.repeats})`}</p>
                        <p><kbd>{next}</kbd> Umiem, następny</p>
                        <button className="link" onClick={() => { advance(false); notify(`Pominięty. Wciśnij ${again}, żeby stanąć na nowym miejscu.`); }}>Pomiń</button>
                      </div>
                    </div>
                    {now.note && <p className="hint">{now.note}</p>}
                  </>
                ) : (
                  <div className="intro"><p className="call">Wciśnij <kbd>{next}</kbd> w grze</p><p className="hint">Pierwszy będzie: {fullName(session.next)}</p></div>
                )}
              </motion.div>
            </AnimatePresence>
          )}
        </section>
        <section>
          {smokes.length > 0 && <h3>{smokes.filter((s) => level(s) >= KNOWN).length} z {smokes.length} umiesz</h3>}
          <ul className="levels">
            {[...smokes].sort((a, b) => level(a) - level(b)).map((s) => (
              <motion.li layout key={s.id} data-here={s.id === now?.id || undefined} transition={{ type: "spring", bounce: 0.15, duration: 0.5 }}>
                <span>{fullName(s)}</span>
                <span className="level" role="img" aria-label={`Poziom ${Math.min(level(s), KNOWN)} z ${KNOWN}`}>
                  {Array.from({ length: KNOWN }, (_, i) => <i key={i} data-on={i < level(s) || undefined} />)}
                </span>
              </motion.li>
            ))}
          </ul>
          {smokes.length > 0 && <p className="hint">Trafiony za pierwszym razem idzie w górę. Powtarzany spada i wraca szybciej.</p>}
        </section>
      </div>
    </>
  );
}
