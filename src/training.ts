import { useCallback, useEffect, useRef, useState } from "react";
import { api, type Kind, type Side, type Smoke, type Training } from "./config";
import communityJson from "./smokes.json";
import grenadesJson from "./granaty.json";
import checkedJson from "./checked.json";
import missedJson from "./missed.json";
import hardJson from "./trudne.json";
import valveSides from "./valve-sides.json";
import valveThrows from "./valve-throws.json";

/** Baza CS2-annotations (MIT), zobacz ZRODLA.md. Przewodniki Valve dochodzą z plików gry. */
export const community = ([...communityJson, ...grenadesJson] as Smoke[]).sort((a, b) => a.name.localeCompare(b.name, "pl", { numeric: true }));

/** Rzucone w CS2 i sprawdzone, gdzie spadają. */
export const checked = new Set(checkedJson as string[]);
/** Promień działania granatu w jednostkach gry. */
export const reach: Record<Kind, number> = { smoke: 144, molotov: 110, flash: 40 };
/** Rzucone w CS2, ale w teście spadły obok celu. */
export const missed = new Set(missedJson as string[]);

/** Rzuty w ruchu: miejsce, w którym gracz puszcza granat, zmierzone w CS2. */
const hard = hardJson as unknown as Record<string, [number, number, number]>;
/** Rzut w ruchu trzeba wyczuć, więc jest trudny. */
export const isHard = (s: Smoke) => /bieg|krok|podejdź|razem z w/i.test(s.throw);
/** Druga pozycja rzutu w ruchu. Bez niej ruch jest tak krótki, że miejsce się nie zmienia. */
export function walk(s: Smoke) {
  const to = hard[s.id];
  // Jednostka gry to około 1,9 cm.
  return to && { to, meters: (Math.round(Math.hypot(to[0] - s.pos[0], to[1] - s.pos[1]) * 0.038) / 2).toLocaleString("pl") };
}

/** Stronę w bazie podał jej autor. Przewodniki Valve jej nie mają, więc przypisana jest po miejscu rzutu. */
export const sideOf = (s: Smoke) => s.side ?? (valveSides as Record<string, Side>)[s.id];

export const kinds: Record<Kind, string> = { smoke: "Smoki", flash: "Flashe", molotov: "Mołotowy" };
export const kindOf = (s: Smoke): Kind => s.kind ?? "smoke";
/** Nazwa z rodzajem, gdy na liście są różne granaty. */
export const fullName = (s: Smoke) => ({ smoke: "", flash: "Flash: ", molotov: "Mołotow: " })[kindOf(s)] + s.name;

/** Przewodniki Valve. Sposób rzutu zgadywany z opisu bywa zły, więc poprawiają go pomiary w grze. */
export const officialSmokes = async (map: string) =>
  (await api.officialSmokes(map)).map((s) => ({ ...s, throw: (valveThrows as Record<string, string>)[s.id] ?? s.throw }));

/** Wszystkie smoki z mapy: własne, od Valve i z bazy. */
export function useSmokes(map: string, notify: (text: string, bad?: boolean) => void, version = 0) {
  const [mine, setMine] = useState<Smoke[]>([]);
  const [official, setOfficial] = useState<Smoke[]>([]);
  useEffect(() => { api.smokes().then(setMine).catch((e) => notify(String(e), true)); }, [notify, version]);
  useEffect(() => {
    let current = true;
    setOfficial([]);
    officialSmokes(map).then((o) => current && setOfficial(o)).catch((e) => current && notify(String(e), true));
    return () => { current = false; };
  }, [map, notify]);
  return [...mine, ...official, ...community].filter((s) => s.map === map);
}

/** Od tego poziomu smok jest opanowany. */
export const KNOWN = 3;

/** Najsłabszy smok, a z równie słabych najpierw łatwe i ten, którego najdawniej nie było. */
export function pickNext(smokes: Smoke[], progress: Training["progress"], current?: string): Smoke | undefined {
  const of = (s: Smoke) => progress[s.id] ?? { level: 0, last: 0 };
  const others = smokes.filter((s) => s.id !== current);
  return [...(others.length ? others : smokes)].sort((a, b) => of(a).level - of(b).level || Number(isHard(a)) - Number(isHard(b)) || of(a).last - of(b).last)[0];
}

/** Za pierwszym razem: poziom w górę. Z powtórkami: poziom w dół, więc smok wróci szybciej. */
export function grade(progress: Training["progress"], id: string, repeats: number): Training["progress"] {
  const level = Math.max(0, (progress[id]?.level ?? 0) + (repeats ? -1 : 1));
  return { ...progress, [id]: { level, last: Date.now() } };
}

/** Zapisy i odczyty idą po kolei, żeby starszy zapis nie nadpisał nowszego. */
let queue: Promise<unknown> = Promise.resolve();
function inTurn<T>(job: () => Promise<T>): Promise<T> {
  const done = queue.then(job, job);
  queue = done.catch(() => {});
  return done;
}

export function useTraining(notify: (text: string, bad?: boolean) => void) {
  const [training, setTraining] = useState<Training>();
  const latest = useRef<Training>(undefined);
  useEffect(() => {
    inTurn(api.training).then((t) => { latest.current = t; setTraining(t); }).catch((e) => notify(String(e), true));
  }, [notify]);

  const update = useCallback((change: (t: Training) => Training) => {
    // Bez wczytanego pliku nie zapisujemy, żeby nie skasować gwiazdek.
    if (!latest.current) return;
    const next = change(latest.current);
    latest.current = next;
    setTraining(next);
    inTurn(() => api.saveTraining(next)).catch((e) => notify(String(e), true));
  }, [notify]);

  const toggleStar = (id: string) =>
    update((t) => ({ ...t, stars: t.stars.includes(id) ? t.stars.filter((s) => s !== id) : [...t.stars, id] }));
  return { training, latest, update, toggleStar };
}
