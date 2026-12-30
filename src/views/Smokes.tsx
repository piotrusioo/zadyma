import { useEffect, useRef, useState, type FormEvent, type MouseEvent } from "react";
import { listen } from "@tauri-apps/api/event";
import { motion } from "motion/react";
import Board, { FLIGHT } from "../Board";
import { api, type Editor, type Kind, type Overview, type Side, type Smoke } from "../config";
import { maps } from "../data";
import Photos from "../Photos";
import { Star } from "../controls";
import Throw, { readThrow } from "../Throw";
import { checked, community, missed, kindOf, kinds, officialSmokes, reach, sideOf, isHard, useTraining, walk } from "../training";

const filters = { wszystkie: "Wszystkie", gwiazdki: "Z gwiazdką", instant: "Instanty z respu", łatwe: "Bez trudnych", valve: "Od Valve", moje: "Moje" };
type Filter = keyof typeof filters;
const throws = ["Stój i rzuć lewym", "Rzuć z wyskoku", "Rzuć z biegu", "Kucnij i rzuć", "Rzuć prawym"];

function parsePosition(text: string): Pick<Smoke, "pos" | "ang"> | undefined {
  const num = "(-?\\d+(?:\\.\\d+)?)";
  const three = (cmd: string) => text.match(new RegExp(`${cmd}(?:_exact)?\\s+${num}\\s+${num}\\s+${num}`))?.slice(1, 4).map(Number) as [number, number, number] | undefined;
  const pos = three("setpos"), ang = three("setang");
  return pos && ang && { pos, ang };
}

export default function Smokes({ config, setConfig, notify }: Editor) {
  const [map, setMap] = useState("de_mirage");
  const [kind, setKind] = useState<Kind>("smoke");
  const [overview, setOverview] = useState<Overview>();
  const [image, setImage] = useState("");
  const [mapError, setMapError] = useState("");
  const [mine, setMine] = useState<Smoke[]>([]);
  const [official, setOfficial] = useState<Smoke[]>([]);
  const [filter, setFilter] = useState<Filter>("wszystkie");
  const [query, setQuery] = useState("");
  const row = useRef<HTMLLIElement>(null);
  const { training, toggleStar } = useTraining(notify);
  const starred = (s: Smoke) => !!training?.stars.includes(s.id);
  const [broken, setBroken] = useState(false);
  const [selected, setSelected] = useState<string>();
  const [adding, setAdding] = useState(false);
  const [placing, setPlacing] = useState(false);
  const url = useRef("");

  useEffect(() => {
    api.smokes().then(setMine).catch((e) => { setBroken(true); notify(String(e), true); });
    const stop = listen<string>("map", (e) => { if (maps.some(([m]) => m === e.payload)) setMap(e.payload); });
    return () => { stop.then((f) => f()); URL.revokeObjectURL(url.current); };
  }, [notify]);

  useEffect(() => {
    let current = true;
    setImage(""); setMapError(""); setOverview(undefined); setSelected(undefined); setPlacing(false); setQuery(""); setOfficial([]);
    officialSmokes(map).then((o) => current && setOfficial(o)).catch((e) => current && notify(String(e), true));
    Promise.all([api.radar(map), api.overview(map)])
      .then(([png, o]) => {
        if (!current) return;
        URL.revokeObjectURL(url.current);
        url.current = URL.createObjectURL(new Blob([png], { type: "image/png" }));
        setImage(url.current); setOverview(o);
      })
      .catch((e) => current && setMapError(String(e)));
    return () => { current = false; };
  }, [map, notify]);

  // Wybrany smok na górę listy, żeby kroki i zdjęcie zmieściły się pod nim.
  useEffect(() => {
    const li = row.current, ul = li?.parentElement;
    if (li && ul) ul.scrollTop += li.getBoundingClientRect().top - ul.getBoundingClientRect().top;
  }, [selected]);

  const isMine = (s: Smoke) => mine.some((m) => m.id === s.id);
  const all = [...mine, ...official, ...community].filter((s) => s.map === map && kindOf(s) === kind);
  const passes = (s: Smoke, f: Filter) => f === "wszystkie" || (f === "gwiazdki" ? starred(s) : f === "instant" ? !!s.instant : f === "łatwe" ? !isHard(s) : f === "valve" ? !!s.official : isMine(s));
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  const list = all.filter((s) => passes(s, filter) && words.every((w) => `${s.name} ${s.throw}`.toLowerCase().includes(w)));
  const active = list.find((s) => s.id === selected);
  const own = active && isMine(active);
  const toMap = ([x, y]: number[]) => (overview ? [(x - overview.x) / overview.scale, (overview.y - y) / overview.scale] : [0, 0]);

  // Po wyborze mapka przybliża się tak, żeby było widać gracza i miejsce lądowania.
  const view = (() => {
    if (!active || !overview || placing) return { z: 1, x: 0, y: 0 };
    const [ax, ay] = toMap(active.pos), [bx, by] = active.land ? toMap(active.land) : [ax, ay];
    const z = Math.min(3, Math.max(1, 1024 / (Math.max(Math.abs(ax - bx), Math.abs(ay - by)) + 240)));
    const fit = (mid: number) => (Math.min(0, Math.max(1024 - 1024 * z, 512 - mid * z)) / 1024) * 100;
    return { z, x: fit((ax + bx) / 2), y: fit((ay + by) / 2) };
  })();

  async function store(next: Smoke[]) {
    if (broken) return notify("Plik ze smokami jest uszkodzony, więc go nie nadpisuję.", true);
    try { await api.saveSmokes(next); setMine(next); } catch (e) { notify(String(e), true); }
  }

  /** Gdy klawisz już działa, samo kliknięcie smoka go przygotowuje. */
  function pick(s: Smoke) {
    if (config.smokeKey) go(s);
    else setSelected(s.id);
  }

  async function go(s: Smoke, second?: boolean) {
    setSelected(s.id);
    const hadKey = config.smokeKey;
    try {
      const fresh = await api.loadSmoke(config.account.id, second ? { ...s, pos: walk(s)!.to } : s);
      setConfig(fresh);
      notify(hadKey ? `${s.name}${walk(s) ? `, miejsce ${second ? 2 : 1}` : ""}: wciśnij ${hadKey} na swoim serwerze.`
        : fresh.smokeKey ? `Gotowe. Dodałem klawisz ${fresh.smokeKey}. Zadziała po ponownym uruchomieniu CS2.`
        : "Gotowe. Wpisz w konsoli: exec konf_smok");
    } catch (e) { notify(String(e), true); }
  }

  function add(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    const where = parsePosition(String(form.get("position")));
    if (!where) return notify("Nie widzę tu pozycji. Wklej cały wynik komendy getpos.", true);
    const smoke: Smoke = { id: crypto.randomUUID(), map, name: String(form.get("name")).trim(), throw: String(form.get("throw")), ...where, land: null, side: (form.get("side") as Side) || null, kind: kind === "smoke" ? null : kind };
    store([...mine, smoke]);
    setFilter("wszystkie"); setQuery(""); setSelected(smoke.id); setAdding(false); setPlacing(true);
  }

  function place(e: MouseEvent<SVGSVGElement>) {
    if (!placing || !active || !overview) return;
    const box = e.currentTarget.getBoundingClientRect();
    const px = ((e.clientX - box.left) / box.width) * 1024, py = ((e.clientY - box.top) / box.height) * 1024;
    store(mine.map((s) => (s.id === active.id ? { ...s, land: [overview.x + px * overview.scale, overview.y - py * overview.scale] } : s)));
    setPlacing(false);
  }

  async function detect() {
    try { await api.enableMapDetection(); setConfig({ ...config, mapDetection: true }); notify("Włączone. Zadziała po ponownym uruchomieniu CS2."); }
    catch (e) { notify(String(e), true); }
  }

  return (
    <>
      <header>
        <h2>Granaty</h2>
        <div className="row">
          <div className="sides">
            {(Object.keys(kinds) as Kind[]).map((k) => <button key={k} aria-pressed={kind === k} onClick={() => { setKind(k); setSelected(undefined); setPlacing(false); setAdding(false); setFilter("wszystkie"); }}>{kinds[k]}</button>)}
          </div>
          {!config.mapDetection && <button className="quiet" onClick={detect}>Wykrywaj mapę z gry</button>}
          <select aria-label="Mapa" value={map} onChange={(e) => setMap(e.target.value)}>
            {maps.map(([id, name]) => <option key={id} value={id}>{name}</option>)}
          </select>
        </div>
      </header>
      <div className="smokes">
        <div className="map" data-placing={placing || undefined}>
          {mapError ? <p role="alert">{mapError}</p> : !image ? <p>Wczytuję mapkę z gry…</p> : (
            <Board image={image} alt={`Mapa ${maps.find(([m]) => m === map)?.[1]}`} view={view} flat={placing} close={!!active} onClick={place}
              onPick={(id) => { const s = list.find((x) => x.id === id); if (!s) setSelected(undefined); else if (id !== selected) pick(s); }}
              label={(id) => { const s = list.find((x) => x.id === id); return [s?.name ?? "", s?.throw]; }}
              flights={active?.land && overview ? [{ id: active.id, from: toMap(active.pos), to: toMap(active.land), r: reach[kind] / overview.scale, kind }] : []}>
                {list.map((s) => {
                  const [x, y] = toMap(s.pos), yaw = (s.ang[1] * Math.PI) / 180, here = s.id === selected;
                  const end = s.land ? toMap(s.land) : [x + Math.cos(yaw) * 150, y - Math.sin(yaw) * 150];
                  return (
                    <g key={s.id} data-here={here || undefined}>
                      {here && <motion.line x1={x} y1={y} x2={end[0]} y2={end[1]} initial={{ pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ duration: 0.5 }} />}
                      {here && s.land && <motion.circle className="cloud" data-kind={kind} cx={end[0]} cy={end[1]} initial={{ r: 0 }} animate={{ r: reach[kind] / (overview?.scale ?? 5) }} transition={{ delay: FLIGHT - 0.05, type: "spring", bounce: 0.25 }} />}
                      {here ? (
                        <g className="player" transform={`translate(${x} ${y}) rotate(${-s.ang[1]}) scale(${1.5 / view.z})`}>
                          <path className="sight" d="M0 0 L95 -38 A102 102 0 0 1 95 38 Z" />
                          <circle className="spot" r="13" data-spot={s.id} />
                          <path className="nose" d="M8 -12 L27 0 L8 12 Z" />
                        </g>
                      ) : <circle className="spot" data-spot={s.id} cx={x} cy={y} r={10 / view.z ** 0.6} />}
                      {here && walk(s) && (() => {
                        const [tx, ty] = toMap(walk(s)!.to), r = 11 / view.z;
                        return <g className="two"><line x1={x} y1={y} x2={tx} y2={ty} /><circle cx={tx} cy={ty} r={r} /><text x={tx} y={ty + r * 0.45} fontSize={r * 1.4}>2</text></g>;
                      })()}
                    </g>
                  );
                })}
            </Board>
          )}
        </div>
        <div className="smoke-list">
          {placing && <p className="hint">Kliknij na mapce, gdzie granat spada. <button className="link" onClick={() => setPlacing(false)}>Pomiń</button></p>}
          <div className="chips">
            {(Object.keys(filters) as Filter[]).map((f) => (
              <button key={f} aria-pressed={filter === f} onClick={() => setFilter(f)}>{filters[f]} {all.filter((s) => passes(s, f)).length}</button>
            ))}
          </div>
          <input aria-label="Szukaj granatu" placeholder="Szukaj po nazwie" value={query} onChange={(e) => setQuery(e.target.value)} />
          {list.length === 0 && <p className="hint">{query ? "Nic nie pasuje. Spróbuj innego słowa." : filter === "instant" ? "Nie mam jeszcze instantów na tę mapę." : filter === "gwiazdki" ? "Kliknij gwiazdkę przy granacie, a trafi do treningu." : "Pusto. Dodaj własny rzut."}</p>}
          <ul className="picks">
            {list.map((s) => {
              const here = s.id === selected;
              return (
                <li key={s.id} ref={here ? row : undefined} data-here={here || undefined}>
                  <button className="pick" aria-pressed={here} onClick={() => pick(s)}>
                    <b>{s.name}{isHard(s) && <em className="hard">Trudny</em>}</b>
                    <small data-jump={readThrow(s).jump || undefined}>{[sideOf(s), here ? s.official && "Od Valve" : s.throw].filter(Boolean).join(", ")}</small>
                  </button>
                  <button className="star" aria-pressed={starred(s)} aria-label={`Gwiazdka: ${s.name}`} title="Do treningu" onClick={() => toggleStar(s.id)}>
                    <Star />
                  </button>
                  {here && <Throw smoke={s} binds={config.binds} />}
                  {here && <Photos key={s.id} smoke={s} />}
                  {here && checked.has(s.id) && <p>Sprawdzony w CS2, trafia.</p>}
                  {here && missed.has(s.id) && <p className="warn">W teście spadł obok celu. Wypróbuj go przed meczem.</p>}
                  {here && s.note && <p lang={/[ąćęłńóśźż]/i.test(s.note) ? "pl" : "en"}>{s.note}</p>}
                  {here && walk(s) && (
                    <div className="learn">
                      <b>Naucz się tego rzutu</b>
                      <p>Na swoim serwerze stań najpierw w miejscu 2 i zapamiętaj widok. Potem wróć na miejsce 1 i rzucaj, aż wejdzie. Gra rysuje lot granatu, a granaty się nie kończą.</p>
                      <div className="row"><button className="quiet" onClick={() => go(s)}>Miejsce 1</button><button className="quiet" onClick={() => go(s, true)}>Miejsce 2</button></div>
                    </div>
                  )}
                  {here && !config.smokeKey && !walk(s) && <button className="main" onClick={() => go(s)}>Przenieś</button>}
                </li>
              );
            })}
          </ul>
          {active && !active.land && !placing && <p className="hint">Linia pokazuje tylko kierunek rzutu.</p>}
          {own && !adding && (
            <div className="row">
              <button className="quiet" onClick={() => setPlacing(true)}>{active.land ? "Zmień miejsce" : "Zaznacz, gdzie spada"}</button>
              <button className="quiet" onClick={() => { store(mine.filter((s) => s.id !== active.id)); setSelected(undefined); }}>Usuń</button>
            </div>
          )}
          {adding ? (
            <form onSubmit={add}>
              <label>Nazwa<input name="name" required maxLength={40} autoFocus /></label>
              <label>Rzut<select name="throw">{throws.map((t) => <option key={t}>{t}</option>)}</select></label>
              <label>Strona<select name="side"><option value="">Obie</option><option>T</option><option>CT</option></select></label>
              <label>Pozycja<textarea name="position" required rows={3} placeholder="setpos … ;setang …" /></label>
              <p className="hint">Stań w miejscu rzutu, wyceluj i wpisz w konsoli getpos. Wklej tu wynik.</p>
              <div className="row"><button className="main">Dodaj</button><button type="button" className="quiet" onClick={() => setAdding(false)}>Anuluj</button></div>
            </form>
          ) : <button className="quiet" onClick={() => setAdding(true)}>Dodaj własny</button>}
          <p className="hint">Przenoszenie działa tylko na własnym serwerze. Na meczu CS2 to zablokuje. Nowo dodany klawisz działa po ponownym uruchomieniu gry.</p>
        </div>
      </div>
    </>
  );
}
