import { useEffect, useRef, useState } from "react";
import { api, type Editor, type Pack, type Smoke, type Tactic, type Values } from "../config";
import { Toggle } from "../controls";
import { useTraining } from "../training";

const isCross = (k: string) => k.startsWith("cl_crosshair");
const isHud = (k: string) => /^(cl_hud_|cl_radar_|viewmodel_)/.test(k) || ["hud_scaling", "safezonex", "safezoney", "cl_showloadout", "cl_teamcounter_playercount_instead_of_avatars", "cl_prefer_lefthanded"].includes(k);
const parts = { cross: "Celownik", hud: "HUD i broń w ręce", smokes: "Własne granaty", stars: "Gwiazdki", tactics: "Własne taktyki" };
type Part = keyof typeof parts;

const pickValues = (v: Values, test: (k: string) => boolean) => Object.fromEntries(Object.entries(v).filter(([k]) => test(k)));

export default function Share({ config, get, set, notify }: Editor) {
  const [mine, setMine] = useState<Smoke[]>();
  const [tactics, setTactics] = useState<Tactic[]>();
  const { training, update } = useTraining(notify);
  const [skip, setSkip] = useState<Part[]>([]);
  const [name, setName] = useState(config.account.name ? `Paczka ${config.account.name}` : "Moja paczka");
  const [saved, setSaved] = useState("");
  const [pack, setPack] = useState<Pack>();
  const [omit, setOmit] = useState<Part[]>([]);
  const file = useRef<HTMLInputElement>(null);
  useEffect(() => {
    api.smokes().then(setMine).catch((e) => notify(String(e), true));
    api.tactics().then(setTactics).catch((e) => notify(String(e), true));
  }, [notify]);

  const now = Object.fromEntries(Object.keys(config.convars).map((k) => [k, get("convars", k) ?? ""]));
  const own: Pack = { name, convars: now, smokes: mine ?? [], stars: training?.stars ?? [], tactics: tactics ?? [] };
  const size = (p: Pack, part: Part) =>
    ({ cross: Object.keys(p.convars).filter(isCross), hud: Object.keys(p.convars).filter(isHud), smokes: p.smokes, stars: p.stars, tactics: p.tactics })[part].length;
  const label = (p: Pack, part: Part) => (part === "cross" || part === "hud" ? parts[part] : `${parts[part]} (${size(p, part)})`);
  const list = (p: Pack, off: Part[], change: (p: Part[]) => void) => (
    <div className="toggles">
      {(Object.keys(parts) as Part[]).filter((x) => size(p, x)).map((x) => (
        <Toggle key={x} label={label(p, x)} checked={!off.includes(x)} onChange={(v) => change(v ? off.filter((o) => o !== x) : [...off, x])} />
      ))}
    </div>
  );
  const only = (p: Pack, off: Part[]): Pack => ({
    name: p.name,
    convars: pickValues(p.convars, (k) => (isCross(k) && !off.includes("cross")) || (isHud(k) && !off.includes("hud"))),
    smokes: off.includes("smokes") ? [] : p.smokes,
    stars: off.includes("stars") ? [] : p.stars,
    tactics: off.includes("tactics") ? [] : p.tactics,
  });
  const empty = (p: Pack, off: Part[]) => (Object.keys(parts) as Part[]).every((x) => off.includes(x) || !size(p, x));

  async function make() {
    try { setSaved(await api.writePack(only(own, skip))); } catch (e) { notify(String(e), true); }
  }
  async function open(f?: File) {
    if (!f) return;
    setPack(undefined); setOmit([]);
    try { setPack(await api.readPack(await f.text())); } catch (e) { notify(String(e), true); }
    if (file.current) file.current.value = "";
  }
  async function take() {
    if (!pack || !mine || !tactics || !training) return notify("Nie mogę wczytać Twoich plików, więc nic nie dodaję.", true);
    const p = only(pack, omit);
    const fresh = <T extends { id: string }>(old: T[], add: T[]) => add.filter((a) => !old.some((o) => o.id === a.id));
    const smokes = [...mine, ...fresh(mine, p.smokes)], plans = [...tactics, ...fresh(tactics, p.tactics)];
    try {
      if (smokes.length > mine.length) { await api.saveSmokes(smokes); setMine(smokes); }
      if (plans.length > tactics.length) { await api.saveTactics(plans); setTactics(plans); }
      if (p.stars.length) update((t) => ({ ...t, stars: [...new Set([...t.stars, ...p.stars])] }));
      setPack(undefined);
      if (Object.keys(p.convars).length) { set("convars", p.convars); notify("Dodane. Celownik i HUD zadziałają, gdy klikniesz „Zapisz”."); }
      else notify("Dodane.");
    } catch (e) { notify(String(e), true); }
  }

  return (
    <>
      <header><h2>Paczka</h2></header>
      <div className="share">
        <section className="intro">
          <h3>Dla znajomego</h3>
          <label>Nazwa<input value={name} maxLength={60} onChange={(e) => { setName(e.target.value); setSaved(""); }} /></label>
          {list(own, skip, (s) => { setSkip(s); setSaved(""); })}
          <button className="main" disabled={!mine || !tactics || !training || empty(own, skip)} onClick={make}>Zrób paczkę</button>
          {saved && <p role="status">Gotowe. Wyślij ten plik:<br /><code>{saved}</code></p>}
        </section>
        <section className="intro">
          <h3>Od znajomego</h3>
          {pack ? (
            <>
              <p>{pack.name || "Paczka bez nazwy"}</p>
              {list(pack, omit, setOmit)}
              <div className="row"><button className="main" disabled={empty(pack, omit)} onClick={take}>Dodaj do mojego</button><button className="quiet" onClick={() => setPack(undefined)}>Anuluj</button></div>
              <p className="hint">Twoje granaty, gwiazdki i taktyki zostają. Celownik i HUD zobaczysz przed zapisem.</p>
            </>
          ) : (
            <>
              <p>Wybierz plik z końcówką .cs2paczka. Paczka nie zmienia klawiszy, czułości ani grafiki.</p>
              <button className="main" onClick={() => file.current?.click()}>Wybierz plik</button>
            </>
          )}
          <input ref={file} type="file" accept=".cs2paczka" hidden aria-label="Plik paczki" onChange={(e) => open(e.target.files?.[0])} />
        </section>
      </div>
    </>
  );
}
