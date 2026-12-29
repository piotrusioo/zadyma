import { useEffect, useState } from "react";
import { motion } from "motion/react";
import { api, type Editor, type Side } from "../config";
import { maps } from "../data";
import PhonePanel from "../PhonePanel";
import Photos from "../Photos";
import { fullName, sideOf, useSmokes, useTraining } from "../training";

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
  const smokes = starred.filter((s) => (sideOf(s) ?? side) === side);
  const mapName = maps.find(([m]) => m === map)?.[1];

  async function detect() {
    try { await api.enableMapDetection(); setConfig({ ...config, mapDetection: true, journal: true }); notify("Włączone. Zadziała po ponownym uruchomieniu CS2."); }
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
      {training && smokes.length === 0 && (
        <p className="lead-text">
          {starred.length ? `Masz gwiazdki na mapie ${mapName}, ale tylko po drugiej stronie.` : `Nie masz jeszcze gwiazdek na mapie ${mapName}.`} Dodasz je w zakładce Granaty.
        </p>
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
