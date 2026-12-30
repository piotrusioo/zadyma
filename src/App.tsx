import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { listen } from "@tauri-apps/api/event";
import { AnimatePresence, MotionConfig, motion } from "motion/react";
import { api, noChanges, type Changes, type Editor, type FoundConfig, type Match as LiveMatch, type Values } from "./config";
import Update from "./Update";
import Smoke, { blow } from "./Smoke";
import Keys from "./views/Keys";
import Fps from "./views/Fps";
import Crosshair from "./views/Crosshair";
import Hud from "./views/Hud";
import Smokes from "./views/Smokes";
import Tactics from "./views/Tactics";
import Buys from "./views/Buys";
import Share from "./views/Share";
import Match from "./views/Match";
import Practice from "./views/Practice";
import Review from "./views/Review";
import Journal from "./views/Journal";
import Worth from "./views/Worth";
import Friends from "./views/Friends";
import Backups from "./views/Backups";
import "@fontsource-variable/sofia-sans";
import "@fontsource-variable/sofia-sans-extra-condensed";
import "./app.css";

const views = { Rzuty: Smokes, Taktyki: Tactics, Trening: Practice, "Na żywo": Match, Dziennik: Journal, Celownik: Crosshair, HUD: Hud, Klawisze: Keys, Zakupy: Buys, FPS: Fps, Ekwipunek: Worth, Znajomi: Friends, Kopie: Backups, Przegląd: Review, Paczka: Share };
type View = keyof typeof views;
/** Menu od najważniejszego. Zakładka z kilkoma ekranami pokazuje je u góry. */
const menu: [string, View[]][] = [
  ["Granaty", ["Rzuty", "Taktyki", "Trening"]],
  ["Mecz", ["Na żywo", "Dziennik"]],
  ["Celownik", ["Celownik"]],
  ["HUD", ["HUD"]],
  ["Klawisze", ["Klawisze", "Zakupy"]],
  ["FPS", ["FPS"]],
  ["Ekwipunek", ["Ekwipunek", "Znajomi"]],
  ["Konfig", ["Kopie", "Przegląd", "Paczka"]],
];
/** Kolor światła w tle zmienia się razem z zakładką. */
const light: Partial<Record<View, string>> = { FPS: "#4fc7a0", HUD: "#7f9cf0", "Na żywo": "#ef6f45", Trening: "#4fc7a0", Dziennik: "#7f9cf0", Taktyki: "#e0604a", Przegląd: "#7cc4b8" };
type Note = { text: string; bad?: boolean };

const plural = (n: number) =>
  n === 1 ? "1 zmiana" : n % 10 > 1 && n % 10 < 5 && (n % 100 < 10 || n % 100 > 20) ? `${n} zmiany` : `${n} zmian`;

export default function App() {
  const [config, setConfig] = useState<FoundConfig>();
  const [phase, setPhase] = useState<"start" | "searching" | "clearing" | "ready">("start");
  const [error, setError] = useState("");
  const [view, setView] = useState<View>("Rzuty");
  const [changes, setChanges] = useState<Changes>(noChanges);
  const [saving, setSaving] = useState(false);
  const [note, setNote] = useState<Note>();
  const [match, setMatch] = useState<LiveMatch>();
  const [practiceMap, setPracticeMap] = useState<string>();
  const live = useRef<LiveMatch>(undefined);

  const shell = useRef<HTMLDivElement>(null), page = useRef<HTMLElement>(null);
  useLayoutEffect(() => { page.current?.scrollTo(0, 0); }, [view]);
  /** Skąd ma się rozejść dym przy zmianie ekranu. */
  const from = (x: number, y: number) => { shell.current?.style.setProperty("--x", `${x}px`); shell.current?.style.setProperty("--y", `${y}px`); };
  function show(v: View, el: Element) {
    const b = el.getBoundingClientRect();
    from(0, b.top + b.height / 2);
    if (v !== view) blow(b.right, b.top + b.height / 2, 1.5);
    setView(v);
  }

  const notify = useCallback((text: string, bad?: boolean) => setNote({ text, bad }), []);
  useEffect(() => {
    if (!note || note.bad) return;
    const t = setTimeout(() => setNote(undefined), 7000);
    return () => clearTimeout(t);
  }, [note]);

  // Nowy mecz sam otwiera zakładkę Mecz, ale nie przerywa treningu.
  useEffect(() => {
    const stop = listen<LiveMatch | null>("match", ({ payload }) => {
      const before = live.current;
      const same = !!payload && before?.map === payload.map && before.mode === payload.mode;
      const now = payload ? { ...payload, side: payload.side ?? (same ? before.side : null) } : undefined;
      if (same && before.side === now?.side && JSON.stringify(before.now) === JSON.stringify(now?.now)) return;
      live.current = now;
      setMatch(now);
      if (now && !same) setView((v) => (v === "Trening" ? v : "Na żywo"));
    });
    return () => { stop.then((f) => f()); };
  }, []);

  async function search() {
    setPhase("searching");
    setError("");
    try {
      setConfig(await api.find());
      setPhase("clearing");
      blow(innerWidth * 0.3, innerHeight * 0.75, 3);
      setTimeout(() => setPhase("ready"), 1100);
    } catch (e) {
      setError(String(e));
      setPhase("start");
    }
  }

  async function switchAccount(id: string) {
    try {
      setConfig(await api.find(id));
      setChanges(noChanges);
    } catch (e) {
      notify(String(e), true);
    }
  }

  function set(kind: keyof Changes, values: Values) {
    if (!config) return;
    setChanges((old) => {
      const next = { ...old[kind], ...values };
      // Powrót do zapisanej wartości to nie zmiana.
      for (const k of Object.keys(next)) if (next[k] === (config[kind][k] ?? "")) delete next[k];
      return { ...old, [kind]: next };
    });
  }

  async function save() {
    if (!config) return;
    setSaving(true);
    try {
      const first = !config.reloadKey;
      const onlyVideo = !Object.keys(changes.convars).length && !Object.keys(changes.binds).length;
      const fresh = await api.save(config.account.id, changes);
      setConfig(fresh);
      setChanges(noChanges);
      blow(innerWidth - 90, innerHeight - 45, 2.5);
      notify(
        onlyVideo || !fresh.gameRunning
          ? "Zapisane. Zadziała po uruchomieniu CS2."
          : first || !fresh.reloadKey
            ? "Zapisane. Teraz uruchom CS2 ponownie albo wpisz w konsoli: exec konfigurator"
            : `Zapisane. Wciśnij ${fresh.reloadKey} w grze.`,
      );
    } catch (e) {
      notify(String(e), true);
    } finally {
      setSaving(false);
    }
  }

  const count = Object.values(changes).reduce((n, c) => n + Object.keys(c).length, 0);
  const editor: Editor | undefined = config && {
    config,
    match,
    get: (kind, key) => changes[kind][key] ?? config[kind][key],
    set,
    setConfig,
    notify,
    practiceMap,
    practice: (map) => { setPracticeMap(map); setView("Trening"); },
  };
  const Current = views[view];
  const [group, screens] = menu.find(([, list]) => list.includes(view))!;

  return (
    <MotionConfig reducedMotion="user">
      <Smoke inside={phase === "clearing" || phase === "ready"} tint={light[view] ?? "#f07a45"} />
      {editor && (
        <div className="shell" ref={shell} data-opening={phase !== "ready" || undefined} inert={phase !== "ready"}>
          <nav aria-label="Ekrany">
            <strong className="brand"><img src="/ikona.webp" alt="" width={34} height={34} />Zadyma</strong>
            {menu.map(([name, list]) => (
              <button key={name} aria-current={name === group ? "page" : undefined} onClick={(e) => show(list[0], e.currentTarget)}>
                {name === group && <motion.span layoutId="here" className="here" transition={{ type: "spring", bounce: 0.18, duration: 0.45 }} />}
                <span>{name}</span>
              </button>
            ))}
            <div className="account">
              {editor.config.accounts.length ? (
                <select aria-label="Konto Steam" value={editor.config.account.id} onChange={(e) => switchAccount(e.target.value)}>
                  {[editor.config.account, ...editor.config.accounts].map((a) => (
                    <option key={a.id} value={a.id}>{a.name ?? `Konto ${a.id}`}</option>
                  ))}
                </select>
              ) : (
                editor.config.account.name
              )}
            </div>
            <Update dirty={count > 0} />
          </nav>
          <main ref={page}>
            {screens.length > 1 && (
              <div key={`w górze: ${group}`} className="sides screens" role="group" aria-label={group}>
                {screens.map((v) => <button key={v} aria-pressed={v === view} onClick={() => setView(v)}>{v}</button>)}
              </div>
            )}
            <div className="page" key={view}><Current key={`${view}-${editor.config.account.id}`} {...editor} /></div>
          </main>
          <AnimatePresence>
            {(count > 0 || note) && (
              <motion.div className="bar" initial={{ y: 90 }} animate={{ y: 0 }} exit={{ y: 90 }} transition={{ type: "spring", bounce: 0.2, duration: 0.5 }}>
                <p role="status" className={note?.bad ? "bad" : ""}>{note?.text ?? `${plural(count)} do zapisania`}</p>
                {count > 0 ? (
                  <>
                    <button className="quiet" onClick={() => { setChanges(noChanges); setNote(undefined); }}>Cofnij</button>
                    <button className="main" disabled={saving} onClick={save}>{saving ? "Zapisuję…" : "Zapisz"}</button>
                  </>
                ) : (
                  <button className="quiet" onClick={() => setNote(undefined)}>Zamknij</button>
                )}
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      )}
      <AnimatePresence>
        {phase !== "ready" && (
          <motion.div className="start" exit={{ opacity: 0 }} transition={{ duration: 0.5 }}>
            <motion.div className="start-text" animate={phase === "clearing" ? { opacity: 0, scale: 1.12, filter: "blur(14px)" } : { opacity: 1 }} transition={{ duration: 0.6 }}>
              <h1><span><i>Twój CS2,</i></span> <span><i>po Twojemu</i></span></h1>
              <p>Klawisze, celownik, HUD, FPS i smoki w jednym miejscu. Rozgarnij dym myszką.</p>
              <button className="main" onClick={search} disabled={phase !== "start"}>
                {phase === "start" ? "Szukaj konfigu" : "Szukam…"}
              </button>
              {error && <p role="alert">{error}</p>}
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </MotionConfig>
  );
}
