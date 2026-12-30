import { useEffect, useRef, useState } from "react";
import { motion } from "motion/react";
import Board, { FLIGHT, type Flight } from "../Board";
import { api, type Editor, type Kind, type Overview, type Side, type Smoke, type Tactic } from "../config";
import { fromCode, toCode } from "../code";
import { maps } from "../data";
import Photos from "../Photos";
import tacticsJson from "../tactics.json";
import Throw from "../Throw";
import { fullName, kindOf, kinds, reach, sideOf, useSmokes } from "../training";

/** Co ile sekund na planszy leci kolejny granat. */
const GAP = 0.45;
const ready = tacticsJson as Tactic[];
const players = [1, 2, 3, 4, 5];
const colours = ["", "#7fb2ff", "#5fd08a", "#ffe14d", "#ff9a3c", "#c08bff"];

function useRadar(map: string, notify: Editor["notify"]) {
  const [radar, setRadar] = useState<{ url: string; o: Overview }>();
  useEffect(() => {
    let current = true, url = "";
    setRadar(undefined);
    Promise.all([api.radar(map), api.overview(map)])
      .then(([png, o]) => { if (current) setRadar({ url: (url = URL.createObjectURL(new Blob([png], { type: "image/png" }))), o }); })
      .catch((e) => current && notify(String(e), true));
    return () => { current = false; URL.revokeObjectURL(url); };
  }, [map, notify]);
  return radar;
}

export default function Tactics({ config, setConfig, notify, match }: Editor) {
  const [map, setMap] = useState(maps.some(([m]) => m === match?.map) ? match!.map : "de_mirage");
  const [side, setSide] = useState<Side>(match?.side ?? "T");
  const [own, setOwn] = useState<Tactic[]>();
  const [picked, setPicked] = useState<string>();
  const [step, setStep] = useState<string>();
  const [who, setWho] = useState(1);
  const [added, setAdded] = useState(0);
  const radar = useRadar(map, notify);
  const smokes = useSmokes(map, notify, added);
  const saving = useRef<Promise<unknown>>(Promise.resolve());
  useEffect(() => { api.tactics().then(setOwn).catch((e) => notify(String(e), true)); }, [notify]);

  const list = [...(own ?? []), ...ready].filter((t) => t.map === map && t.side === side);
  const tactic = list.find((t) => t.id === picked);
  const mine = !!own?.some((t) => t.id === picked);
  const find = (id: string) => smokes.find((s) => s.id === id);
  const toMap = ([x, y]: number[]) => (radar ? [(x - radar.o.x) / radar.o.scale, (radar.o.y - y) / radar.o.scale] : [0, 0]);
  const usable = smokes.filter((s) => (sideOf(s) ?? side) === side && !tactic?.steps.some((x) => x.throw === s.id));

  const flights = (tactic && radar ? tactic.steps : []).flatMap((x, i): Flight[] => {
    const s = find(x.throw);
    return s?.land ? [{ id: `${picked}${s.id}`, from: toMap(s.pos), to: toMap(s.land), r: reach[kindOf(s)] / radar!.o.scale, kind: kindOf(s), color: colours[x.who], delay: i * GAP, dim: !!step && step !== s.id }] : [];
  });

  function store(next: Tactic[]) {
    if (!own) return notify("Nie mogę odczytać Twoich taktyk, więc ich nie nadpisuję.", true);
    setOwn(next);
    saving.current = saving.current.then(() => api.saveTactics(next)).catch((e) => notify(String(e), true));
  }
  const change = (t: Tactic) => store((own ?? []).map((o) => (o.id === t.id ? t : o)));
  function create(from?: Tactic) {
    const t: Tactic = { id: crypto.randomUUID(), map, side, name: from ? `${from.name} (moja)` : "Nowa taktyka", steps: from ? [...from.steps] : [] };
    store([t, ...(own ?? [])]);
    setPicked(t.id); setStep(undefined);
  }
  const [code, setCode] = useState("");
  /** Gdy schowek odmówi, kod zostaje na ekranie do skopiowania ręcznie. */
  const [shown, setShown] = useState("");
  async function copy(t: Tactic) {
    try {
      const text = await toCode(t, await api.smokes());
      try { await navigator.clipboard.writeText(text); notify("Skopiowane. Wklej kod znajomym, np. na Discordzie."); } catch { setShown(text); }
    } catch (e) { notify(String(e), true); }
  }
  async function paste() {
    if (!own) return notify("Nie mogę odczytać Twoich taktyk, więc ich nie nadpisuję.", true);
    try {
      const got = await fromCode(code), saved = await api.smokes();
      const fresh = got.smokes.filter((s) => !saved.some((o) => o.id === s.id));
      if (fresh.length) { await api.saveSmokes([...saved, ...fresh]); setAdded((n) => n + 1); }
      const t = got.tactic, twin = [...own, ...ready].find((o) => o.id === t.id);
      const same = twin && twin.name === t.name && JSON.stringify(twin.steps.map((x) => [x.throw, x.who])) === JSON.stringify(t.steps.map((x) => [x.throw, x.who]));
      // Znajomy mógł zmienić tę samą taktykę, a Twojej wersji nie nadpisujemy.
      const id = twin && !same ? crypto.randomUUID() : t.id;
      if (!same) store([{ ...t, id }, ...own]);
      setCode(""); setMap(t.map); setSide(t.side); setPicked(id); setStep(undefined);
      notify(same ? "Masz już tę taktykę." : fresh.length ? "Dodane razem z granatami." : "Dodane.");
    } catch (e) { notify(String(e), true); }
  }
  const open = (id?: string) => { setPicked(id); setStep(undefined); setShown(""); };

  async function go(s: Smoke) {
    try {
      const had = config.smokeKey, fresh = await api.loadSmoke(config.account.id, s);
      setConfig(fresh);
      notify(had ? `${fullName(s)}: wciśnij ${had} na swoim serwerze.` : fresh.smokeKey ? `Gotowe. Dodałem klawisz ${fresh.smokeKey}. Zadziała po ponownym uruchomieniu CS2.` : "Gotowe. Wpisz w konsoli: exec konf_smok");
    } catch (e) { notify(String(e), true); }
  }

  return (
    <>
      <header>
        <h2>Taktyki</h2>
        <div className="row">
          <div className="sides">{(["T", "CT"] as Side[]).map((s) => <button key={s} aria-pressed={side === s} onClick={() => { setSide(s); open(); }}>{s}</button>)}</div>
          <select aria-label="Mapa" value={map} onChange={(e) => { setMap(e.target.value); open(); }}>
            {maps.map(([id, name]) => <option key={id} value={id}>{name}</option>)}
          </select>
        </div>
      </header>
      <div className="smokes tactics">
        <div className="map">
          {!radar ? <p>Wczytuję mapkę z gry…</p> : (
            <Board image={radar.url} alt={`Mapa ${maps.find(([m]) => m === map)?.[1]}`} close={!!tactic} flights={flights}
              onPick={(id) => setStep(id === step ? undefined : id)} label={(id) => { const s = find(id); return [s?.name ?? "", s?.throw]; }}>
                {tactic?.steps.map((x, i) => {
                  const s = find(x.throw);
                  if (!s) return null;
                  const [ax, ay] = toMap(s.pos), end = s.land && toMap(s.land);
                  return (
                    <g key={x.throw} data-who={x.who} data-dim={(step && step !== x.throw) || undefined}>
                      {end && <motion.line x1={ax} y1={ay} x2={end[0]} y2={end[1]} initial={{ pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ duration: FLIGHT, delay: i * GAP }} />}
                      {end && <motion.circle className="cloud" data-kind={kindOf(s)} cx={end[0]} cy={end[1]} initial={{ r: 0 }} animate={{ r: reach[kindOf(s)] / radar.o.scale }} transition={{ delay: i * GAP + FLIGHT - 0.05, type: "spring", bounce: 0.25 }} />}
                      <circle className="who" data-spot={x.throw} cx={ax} cy={ay} r="17" />
                      <text x={ax} y={ay + 8}>{x.who}</text>
                    </g>
                  );
                })}
            </Board>
          )}
        </div>
        <div className="smoke-list">
          {!tactic ? (
            <>
              <ul className="picks">
                {list.map((t) => (
                  <li key={t.id}><button className="pick" onClick={() => open(t.id)}><b>{t.name}</b><small>{t.steps.length ? t.steps.map((x) => find(x.throw)).filter((s) => !!s).map((s) => s.name).join(", ") : "Pusta"}</small></button></li>
                ))}
                {!list.length && <li className="hint">Na tę mapę i stronę nie ma jeszcze taktyki. Ułóż własną z granatów w aplikacji.</li>}
              </ul>
              <button className="quiet" onClick={() => create()}>Nowa taktyka</button>
              <form className="paste" onSubmit={(e) => { e.preventDefault(); paste(); }}>
                <input aria-label="Kod taktyki od znajomego" placeholder="Kod od znajomego" value={code} onChange={(e) => setCode(e.target.value)} />
                <button className="quiet" disabled={!code.trim()}>Dodaj</button>
              </form>
            </>
          ) : (
            <>
              <div className="row">
                <button className="quiet" onClick={() => open()}>Wróć</button>
                <button className="quiet" disabled={!tactic.steps.length} onClick={() => copy(tactic)}>Kopiuj kod</button>
                {!mine && <button className="quiet" onClick={() => create(tactic)}>Zmień po swojemu</button>}
                {mine && <button className="quiet" onClick={() => { store(own!.filter((o) => o.id !== tactic.id)); open(); }}>Usuń</button>}
              </div>
              {shown && <textarea aria-label="Kod taktyki" readOnly rows={4} value={shown} onFocus={(e) => e.currentTarget.select()} />}
              {mine ? <input aria-label="Nazwa taktyki" value={tactic.name} maxLength={80} onChange={(e) => change({ ...tactic, name: e.target.value })} /> : <h3>{tactic.name}</h3>}
              <ul className="picks steps">
                {[...tactic.steps].sort((a, b) => a.who - b.who).map((x) => {
                  const s = find(x.throw), here = step === x.throw;
                  return (
                    <li key={x.throw} data-here={here || undefined}>
                      <button className="pick" aria-pressed={here} onClick={() => setStep(here ? undefined : x.throw)}>
                        <i className="badge" data-who={x.who}>{x.who}</i>
                        <span><b>{s ? fullName(s) : "Nie ma już tego granatu"}</b><small>Gracz {x.who}{s && `, ${s.throw.toLowerCase()}`}</small></span>
                      </button>
                      {mine && here && (
                        <div className="row players">
                          {players.map((p) => <button key={p} className="badge" data-who={p} aria-pressed={p === x.who} aria-label={`Gracz ${p}`} onClick={() => change({ ...tactic, steps: tactic.steps.map((o) => (o.throw === x.throw ? { ...o, who: p } : o)) })}>{p}</button>)}
                          <button className="link" onClick={() => change({ ...tactic, steps: tactic.steps.filter((o) => o.throw !== x.throw) })}>Usuń</button>
                        </div>
                      )}
                      {here && s && <><Throw smoke={s} binds={config.binds} /><Photos key={s.id} smoke={s} />{s.note && <p>{s.note}</p>}<button className="main" onClick={() => go(s)}>Przenieś</button></>}
                    </li>
                  );
                })}
              </ul>
              {mine && tactic.steps.length < 20 && (
                <div className="add-step">
                  <div className="row players">{players.map((p) => <button key={p} className="badge" data-who={p} aria-pressed={p === who} aria-label={`Dodaj dla gracza ${p}`} onClick={() => setWho(p)}>{p}</button>)}</div>
                  <select aria-label="Dodaj granat" value="" onChange={(e) => change({ ...tactic, steps: [...tactic.steps, { throw: e.target.value, who }] })}>
                    <option value="">Dodaj granat dla gracza {who}</option>
                    {(Object.keys(kinds) as Kind[]).map((k) => (
                      <optgroup key={k} label={kinds[k]}>{usable.filter((s) => kindOf(s) === k).map((s) => <option key={s.id} value={s.id}>{s.name}, {s.throw.toLowerCase()}</option>)}</optgroup>
                    ))}
                  </select>
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </>
  );
}
