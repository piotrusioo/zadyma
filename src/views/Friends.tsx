import { useCallback, useEffect, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import Rolling from "../Rolling";
import { Cases, Chart, Showcase, Skin, type Row } from "../Vault";
import { api, type Editor, type Friend, type Ranking } from "../config";

const whole = new Intl.NumberFormat("pl", { style: "currency", currency: "PLN", maximumFractionDigits: 0 });
const hour = new Intl.DateTimeFormat("pl", { day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" });
const FEW = 24;
/** Progi w kolorach rzadkości z CS2. */
const tiers: [from: number, name: string, colour: string][] = [
  [10000, "Ponad 10 000 zł", "#ffd700"],
  [3000, "Od 3000 do 10 000 zł", "#eb4b4b"],
  [1000, "Od 1000 do 3000 zł", "#d32ce6"],
  [200, "Od 200 do 1000 zł", "#8847ff"],
  [1, "Do 200 zł", "#4b69ff"],
  [0, "Bez skinów", "#b0c3d9"],
];
const tierOf = (v: number) => tiers.find(([from]) => v >= from) ?? tiers[tiers.length - 1];
const total = (rows: Row[]) => rows.reduce((n, r) => n + (r.price ?? 0) * r.count, 0);
const time = (seconds: number) => { const m = Math.ceil(seconds / 60); return m <= 1 ? "około minuty" : `około ${m} min`; };

function Face({ friend }: { friend: Pick<Friend, "name" | "avatar"> }) {
  const [gone, setGone] = useState(false);
  if (!friend.avatar || gone) return <span className="face" aria-hidden="true">{[...friend.name][0]}</span>;
  return <img className="face" src={`https://avatars.akamai.steamstatic.com/${friend.avatar}_medium.jpg`} alt="" loading="lazy" referrerPolicy="no-referrer" onError={() => setGone(true)} />;
}

function Person({ friend, place, mine, account, onBack, notify }: { friend: Friend; place: number; mine?: number; account: string; onBack: () => void; notify: Editor["notify"] }) {
  const [rows, setRows] = useState<Row[]>();
  const [chosen, setChosen] = useState<string>();
  const [all, setAll] = useState(false);
  useEffect(() => {
    api.friendItems(account, friend.id).then((l) => setRows(l.sort((a, b) => (b.price ?? 0) * b.count - (a.price ?? 0) * a.count))).catch((e) => { notify(String(e), true); onBack(); });
  }, [account, friend.id]);
  const shown = rows?.find((r) => r.name === chosen) ?? rows?.find((r) => r.icon) ?? rows?.[0];
  const mean = (i: number) => (rows ?? []).reduce((n, r) => n + (r.past?.[i] ?? 0) * r.count, 0);
  const gap = mine === undefined ? undefined : friend.value - mine;
  return (
    <>
      <header>
        <div className="row who"><Face friend={friend} /><h2>{friend.name}</h2></div>
        <button className="quiet" onClick={onBack}>Wróć do rankingu</button>
      </header>
      {rows && (
        <>
          <div className="vault">
            <div className="sum">
              <div className="worth">
                <strong><Rolling text={whole.format(total(rows))} /></strong>
                <p>Miejsce {place}.{gap !== undefined && Math.abs(gap) >= 1 && ` To o ${whole.format(Math.abs(gap))} ${gap > 0 ? "więcej" : "mniej"} niż u Ciebie, bez schowków.`} Odczytane {hour.format(friend.when! * 1000)}.</p>
              </div>
              {total(rows) > 0 && <Chart points={[...[["z 90 dni", 0], ["z 30 dni", 1], ["z 7 dni", 2]].map(([l, i]) => ({ label: `śr. ${l}`, value: mean(i as number) })), { label: "teraz", value: total(rows) }]} caption="Wartość dzisiejszych rzeczy po średnich cenach" />}
            </div>
            {shown && <Showcase row={shown} />}
          </div>
          {!rows.length && <p className="lead-text">Nie ma tu żadnych rzeczy z CS2.</p>}
          <Cases rows={all ? rows : rows.slice(0, FEW)} chosen={shown?.name} onPick={(n) => { setChosen(n); document.querySelector(".showcase")?.scrollIntoView({ block: "nearest", behavior: "smooth" }); }} />
          {!all && rows.length > FEW && <button className="quiet" onClick={() => setAll(true)}>Pokaż wszystkie ({rows.length})</button>}
        </>
      )}
    </>
  );
}

export default function Friends({ config, notify }: Editor) {
  const account = config.account.id;
  const [data, setData] = useState<Ranking>();
  const [error, setError] = useState("");
  const [mine, setMine] = useState<{ value: number; best?: Row }>();
  const [open, setOpen] = useState<string>();
  const [query, setQuery] = useState("");
  const load = useCallback((start: boolean) => api.friends(account, start).then((d) => { setData(d); setError(""); }).catch((e) => setError(String(e))), [account]);

  useEffect(() => {
    // Najpierw własny ekwipunek, żeby kolejka znajomych nie zabrała mu pytań do Steama.
    api.worth(account, false).then((w) => {
      const rows = w.places.find((p) => !p.name)?.items;
      if (rows) setMine({ value: total(rows), best: rows.filter((r) => r.icon).sort((a, b) => (b.price ?? 0) - (a.price ?? 0))[0] });
    }).catch(() => {}).finally(() => load(true));
  }, [account, load]);
  const busy = !!data?.work;
  useEffect(() => {
    if (!busy) return;
    const t = setInterval(() => load(false), 5000);
    return () => clearInterval(t);
  }, [busy, load]);

  const known = (data?.friends ?? []).filter((f) => f.when !== null && !f.private);
  const hidden = (data?.friends ?? []).filter((f) => f.private);
  const me: Friend | undefined = mine && { id: account, name: config.account.name ?? "Ty", avatar: null, when: 0, private: false, value: mine.value, count: 0, best: mine.best ?? null };
  const list = [...known, ...(me ? [me] : [])].sort((a, b) => b.value - a.value);
  const top = Math.max(1, list[0]?.value ?? 1);
  const place = (f: Friend) => list.indexOf(f) + 1;
  const found = query.trim() ? list.filter((f) => f.name.toLowerCase().includes(query.trim().toLowerCase())) : list;
  const person = known.find((f) => f.id === open);

  if (person) return <Person key={person.id} friend={person} place={place(person)} mine={mine?.value} account={account} notify={notify} onBack={() => setOpen(undefined)} />;
  return (
    <>
      <header>
        <h2>Znajomi</h2>
        {known.length > 8 && <input aria-label="Szukaj znajomego" placeholder="Szukaj" value={query} onChange={(e) => setQuery(e.target.value)} />}
      </header>
      {error && <p role="alert" className="lead-text">{error}</p>}
      <AnimatePresence>
        {data?.work && (
          <motion.section className="round-now" role="status" exit={{ opacity: 0, height: 0 }}>
            <h3>{data.work.resting ? "Steam prosi o przerwę" : `Zostało ${data.work.left} z ${data.friends.length} znajomych`}</h3>
            <p>{data.work.resting ? "Za chwilę liczę dalej sam." : `Steam pozwala pytać powoli, więc to potrwa ${time(data.work.seconds)}.`} Możesz robić coś innego w aplikacji.</p>
            <progress max={data.friends.length} value={data.friends.length - data.work.left} />
          </motion.section>
        )}
      </AnimatePresence>
      {tiers.map(([from, name, colour]) => {
        const here = found.filter((f) => tierOf(f.value)[0] === from);
        return here.length > 0 && (
          <section key={from} className="tier" style={{ ["--c" as string]: colour }}>
            <h3>{name}</h3>
            <ol>
              {here.map((f) => (
                <motion.li key={f.id} layout="position" transition={{ type: "spring", bounce: 0.15, duration: 0.5 }}>
                  <button disabled={f === me} data-me={f === me || undefined} onClick={() => setOpen(f.id)}>
                    <i className="spot-no">{place(f)}</i>
                    <Face friend={f} />
                    <span className="named"><b>{f.name}</b><small>{f === me ? "To Ty, bez schowków" : f.best ? f.best.name.replace(/ \([^()]*\)$/, "") : `${f.count} szt.`}</small><i className="bar-of" style={{ width: `${Math.max(1, (f.value / top) * 100)}%` }} /></span>
                    <span className="best">{f.best?.icon && <Skin row={f.best} size={128} />}</span>
                    <strong>{whole.format(f.value)}</strong>
                  </button>
                </motion.li>
              ))}
            </ol>
          </section>
        );
      })}
      {query && !found.length && <p className="lead-text">Nie ma takiej osoby w rankingu.</p>}
      {hidden.length > 0 && (
        <details className="hidden-ones"><summary>Prywatny ekwipunek: {hidden.length}</summary><p>{hidden.map((f) => f.name).join(", ")}</p></details>
      )}
      {data && <p className="hint worth-notes">Lista pochodzi ze Steama na tym komputerze, a skiny z publicznych ekwipunków. Schowków Steam nie pokazuje, więc ktoś może mieć więcej. Odświeża się raz dziennie i zostaje tylko u Ciebie.</p>}
    </>
  );
}
