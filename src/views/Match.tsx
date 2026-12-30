import { useEffect, useState } from "react";
import { motion } from "motion/react";
import { api, type Editor, type Side } from "../config";
import { maps } from "../data";
import PhonePanel from "../PhonePanel";
import Photos from "../Photos";
import RoundNow from "../RoundNow";
import Sweep from "../Sweep";
import { adviceFor, fitting } from "../round";
import { Toggle } from "../controls";
import { fullName, isHard, sideOf, useSmokes, useTraining } from "../training";

/** Na drugi monitor: tylko smoki z gwiazdką dla tej mapy i strony, od razu ze zdjęciami. */
export default function Match({ config, setConfig, notify, match }: Editor) {
  const [map, setMap] = useState(match?.map ?? "de_mirage");
  const [side, setSide] = useState<Side>(match?.side ?? "T");
  const [phone, setPhone] = useState(false);
  const { training } = useTraining(notify);
  const all = useSmokes(map, notify);

  // Gra podaje mapę i stronę. Ręczny wybór obowiązuje do następnej zmiany w grze.
  useEffect(() => { if (match && maps.some(([m]) => m === match.map)) setMap(match.map); }, [match?.map]);
  useEffect(() => { if (match?.side) setSide(match.side); }, [match?.side]);

  const starred = all.filter((s) => training?.stars.includes(s.id));
  const here = (s: (typeof all)[number]) => (sideOf(s) ?? side) === side;
  const advice = config.hints ? adviceFor(match, map, side) : undefined;
  const mine = fitting(starred.filter(here), advice, match?.now?.phase);
  // Bez gwiazdek na te granaty lepiej pokazać kilka łatwych niż pusty ekran w środku rundy.
  const easy = advice?.kinds.length && !mine.length ? fitting(all.filter((s) => here(s) && !isHard(s)), advice, match?.now?.phase).slice(0, 6) : [];
  const smokes = mine.length ? mine : easy;
  const mapName = maps.find(([m]) => m === map)?.[1];

  async function detect() {
    try { await api.enableMapDetection(); setConfig({ ...config, mapDetection: true, journal: true }); notify("Włączone. Zadziała po ponownym uruchomieniu CS2."); }
    catch (e) { notify(String(e), true); }
  }

  async function hints(on: boolean) {
    try { setConfig(await api.roundHints(config.account.id, on)); notify(on ? "Włączone. Zadziała po ponownym uruchomieniu CS2." : "Wyłączone od razu."); }
    catch (e) { notify(String(e), true); }
  }

  return (
    <>
      <header>
        <h2>Mecz</h2>
        <div className="row">
          <button className="quiet" aria-expanded={phone} onClick={() => setPhone(!phone)}>Pokaż na telefonie</button>
          {!config.journal && <button className="quiet" onClick={detect}>Wykrywaj mapę i stronę</button>}
          <div className="sides">
            {(["T", "CT"] as Side[]).map((s) => <button key={s} aria-pressed={side === s} onClick={() => setSide(s)}>{s}</button>)}
          </div>
          <select aria-label="Mapa" value={map} onChange={(e) => setMap(e.target.value)}>
            {maps.map(([id, name]) => <option key={id} value={id}>{name}</option>)}
          </select>
        </div>
      </header>
      {phone && <PhonePanel notify={notify} />}
      <div className="hints">
        <Toggle label="Podpowiedzi na rundę" checked={config.hints} onChange={hints} />
        <p className="hint">{config.hints ? "Czyta tylko Twoją kasę i Twoje granaty, z funkcji Valve. Przed grą na FACEIT zamknij Zadymę, bo mają ostrzejsze zasady." : "Powie, na co Cię stać i co rzucić z tego, co masz."}</p>
      </div>
      <RoundNow advice={advice} />
      {easy.length > 0 && <p className="hint">Nie masz gwiazdek na te granaty, więc pokazuję łatwe rzuty.</p>}
      {training && smokes.length === 0 && (
        <div className="waiting">
        <Sweep map={map} smokes={all.filter(here)} />
        <p className="lead-text">
          {starred.some(here) ? "Na te granaty nie mam tu łatwych rzutów." : starred.length ? `Masz gwiazdki na mapie ${mapName}, ale tylko po drugiej stronie.` : `Nie masz jeszcze gwiazdek na mapie ${mapName}.`}{!starred.some(here) && " Dodasz je w zakładce Granaty."}
        </p>
        </div>
      )}
      <ul className="match" data-few={smokes.length < 3 || undefined}>
        {smokes.map((s) => (
          <motion.li key={s.id} initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.25 }}>
            <h3>{fullName(s)}</h3>
            <p>{s.throw}</p>
            <Photos smoke={s} />
          </motion.li>
        ))}
      </ul>
    </>
  );
}
