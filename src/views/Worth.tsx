import { useCallback, useEffect, useState } from "react";
import Rolling from "../Rolling";
import { Cases, Chart, Showcase, type Point, type Row } from "../Vault";
import { api, type Editor, type Worth as Value } from "../config";

const whole = new Intl.NumberFormat("pl", { style: "currency", currency: "PLN", maximumFractionDigits: 0 });
const day = new Intl.DateTimeFormat("pl", { day: "numeric", month: "long" });
const hour = new Intl.DateTimeFormat("pl", { day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" });
const date = new Intl.DateTimeFormat("pl", { day: "numeric", month: "short", timeZone: "UTC" });
const FEW = 24;

const total = (rows: Row[]) => rows.reduce((n, r) => n + (r.price ?? 0) * r.count, 0);
const pieces = (rows: Row[]) => rows.reduce((n, r) => n + r.count, 0);

export default function Worth({ config }: Editor) {
  const [value, setValue] = useState<Value>();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(true);
  const [here, setHere] = useState<number>();
  const [all, setAll] = useState(false);
  const [chosen, setChosen] = useState<string>();
  const [daily, setDaily] = useState(false);
  const account = config.account.id;

  const load = useCallback((force: boolean) => {
    setBusy(true);
    setError("");
    api.worth(account, force).then(setValue).catch((e) => setError(String(e))).finally(() => setBusy(false));
  }, [account]);
  useEffect(() => load(false), [load]);

  const places = value?.places ?? [];
  const units = places.filter((p) => p.name);
  const everything = places.flatMap((p) => p.items);
  const merged = new Map<string, Row>();
  for (const r of here === undefined ? everything : places[here].items) {
    const old = merged.get(r.name);
    merged.set(r.name, old ? { ...old, count: old.count + r.count } : r);
  }
  const rows = [...merged.values()].sort((a, b) => (b.price ?? 0) * b.count - (a.price ?? 0) * a.count);
  const shown = rows.find((r) => r.name === chosen) ?? rows.find((r) => r.icon) ?? rows[0];
  // Średnie liczone są dla tych samych rzeczy, które masz dziś, więc pokazują ruch cen, a nie zakupy.
  const mean = (i: number) => everything.reduce((n, r) => n + (r.past?.[i] ?? 0) * r.count, 0);
  const averages: Point[] = [["z 90 dni", 0], ["z 30 dni", 1], ["z 7 dni", 2]].map(([label, i]) => ({ label: `śr. ${label}`, value: mean(i as number) }));
  averages.push({ label: "teraz", value: total(everything) });
  const days: Point[] = (value?.days ?? []).map(([d, v]) => ({ label: date.format(d * 86400000), value: v, at: d }));
  const unpriced = pieces(rows.filter((r) => r.price === null));

  return (
    <>
      <header>
        <h2>Ekwipunek</h2>
        <button className="quiet" disabled={busy} onClick={() => load(true)}>{busy ? "Liczę…" : "Policz ponownie"}</button>
      </header>
      {error && <p role="alert">{error}</p>}
      {value?.problem && <p role="alert" className="lead-text">{value.problem}{value.oldItems ? ` Pokazuję ekwipunek z ${hour.format(value.oldItems * 1000)}.` : units.length > 0 && " Suma niżej to same schowki."}</p>}
      {places.length > 0 && (
        <>
          <div className="vault">
            <div className="sum">
              <div className="worth">
                <strong><Rolling text={whole.format(total(everything))} /></strong>
                <p>{units.length === places.length ? "Same schowki." : units.length ? "Wszystko razem, ze schowkami." : "Bez schowków, bo Steam ich nie pokazuje."} Ceny z rynku Steam, pobrane {hour.format(value!.pricesFrom * 1000)}.</p>
              </div>
              <Chart points={daily && days.length > 1 ? days : averages} caption={daily ? "Wartość dzień po dniu" : "Wartość dzisiejszych rzeczy po średnich cenach"} />
              {days.length > 1 ? (
                <div className="chips">
                  <button aria-pressed={!daily} onClick={() => setDaily(false)}>Średnie ceny</button>
                  <button aria-pressed={daily} onClick={() => setDaily(true)}>Dzień po dniu</button>
                </div>
              ) : <p className="hint">Tyle warte byłyby dzisiejsze rzeczy po średnich cenach. Od jutra zobaczysz też wykres dzień po dniu.</p>}
            </div>
            {shown && <Showcase row={shown} />}
          </div>
          {places.length > 1 && (
            <div className="places">
              {[undefined, ...places.keys()].map((i) => {
                const items = i === undefined ? everything : places[i].items;
                return (
                  <button key={i ?? "all"} aria-pressed={here === i} onClick={() => { setHere(i); setAll(false); setChosen(undefined); }}>
                    <span>{i === undefined ? "Wszystko" : places[i].name ?? "Na wierzchu"}</span>
                    <b>{whole.format(total(items))}</b>
                    <small>{pieces(items)} szt.</small>
                  </button>
                );
              })}
            </div>
          )}
          <Cases rows={all ? rows : rows.slice(0, FEW)} chosen={shown?.name} onPick={(n) => { setChosen(n); document.querySelector(".showcase")?.scrollIntoView({ block: "nearest", behavior: "smooth" }); }} />
          {!all && rows.length > FEW && <button className="quiet" onClick={() => setAll(true)}>Pokaż wszystkie ({rows.length})</button>}
          <p className="hint worth-notes">
            Przy sprzedaży Steam zabiera około 15%. Rzadki wzór skina może być wart więcej. Naklejki naklejone na broń nie są doliczone.
            {unpriced > 0 && ` Bez ceny: ${unpriced} szt., na przykład rzeczy, których nie da się sprzedać.`}
            {units[0]?.date && ` Schowki odczytane ${day.format(new Date(units[0].date))}; zużycie tanich skinów w nich jest przyjęte jako średnie.`}
          </p>
        </>
      )}
    </>
  );
}
