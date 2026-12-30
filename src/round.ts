import type { Kind, Match, Now, Side, Smoke } from "./config";

/** Ceny z CS2. M4 i mołotow CT potaniały w 2024 i 2025, reszta bez zmian od lat. */
const RIFLE: Record<Side, number> = { T: 2700, CT: 2900 };
const FIRE: Record<Side, number> = { T: 400, CT: 500 };
const VEST = 650, HELMET = 350, SMOKE = 300, FLASH = 200;
/** Po ilu rundach jest zmiana stron, czyli druga pistoletówka. */
const half: Record<string, number> = { competitive: 12, premier: 12, scrimcomp2v2: 8 };

export type Advice = { title: string; text: string; kinds: Kind[] };
const join = (l: string[]) => (l.length > 1 ? `${l.slice(0, -1).join(", ")} i ${l[l.length - 1]}` : l.join(""));
const names = (c: Record<Kind, number>) => [c.smoke && "smoke", c.flash && (c.flash > 1 ? "2 flashe" : "flash"), c.molotov && "mołotow"].filter((x): x is string => !!x);
const kindsOf = (c: Record<Kind, number>) => (["smoke", "flash", "molotov"] as Kind[]).filter((k) => c[k]);

/** Dokupuje granaty po kolei, dopóki starcza pieniędzy. */
function grenades(money: number, side: Side, have: Record<Kind, number>) {
  const buy: Record<Kind, number> = { smoke: 0, flash: 0, molotov: 0 };
  for (const [kind, price, limit] of [["smoke", SMOKE, 1], ["flash", FLASH, 1], ["molotov", FIRE[side], 1], ["flash", FLASH, 2]] as [Kind, number, number][])
    if (have[kind] + buy[kind] < limit && money >= price) { buy[kind]++; money -= price; }
  return buy;
}

/** Podpowiedź na rundę. Liczy tylko to, co gracz sam widzi na swoim ekranie: kasę, kamizelkę i granaty. */
export function advise(now: Now, side: Side, mode: string): Advice {
  const have = now.carry ?? { rifle: false, smoke: 0, flash: 0, molotov: 0 }, held = kindsOf(have);
  if (!now.carry) return { title: "Uruchom CS2 ponownie", text: "Gra jeszcze nie podaje, jakie masz granaty.", kinds: [] };
  if (now.phase === "live")
    return held.length ? { title: `Masz: ${join(names(have))}`, text: "Niżej są rzuty na te granaty.", kinds: held } : { title: "Nie masz granatów", text: "W następnej rundzie podpowiem, na co Cię stać.", kinds: [] };

  const all = (buy: Record<Kind, number>) => kindsOf({ smoke: have.smoke + buy.smoke, flash: have.flash + buy.flash, molotov: have.molotov + buy.molotov });
  if (half[mode] && now.round % half[mode] === 0 && now.round <= half[mode] && now.money <= 800) {
    const buy = grenades(now.money, side, have), list = names(buy);
    const vest = now.armor === 0 && now.money >= VEST;
    return { title: "Pistoletówka", text: list.length ? `Za ${now.money} $ kupisz ${vest ? "kamizelkę albo " : ""}${join(list)}.` : held.length ? `Masz: ${join(names(have))}.` : "Kasa wydana.", kinds: all(buy) };
  }
  const need: [string, number][] = [];
  if (!have.rifle) need.push(["karabin", RIFLE[side]]);
  if (now.armor < 50) need.push(["kamizelkę", VEST]);
  const price = need.reduce((n, [, p]) => n + p, 0);
  if (price > now.money)
    return { title: `Do pełnego zakupu brakuje ${price - now.money} $`, text: "Oszczędzaj albo kup tyle, co reszta drużyny.", kinds: held };
  let left = now.money - price;
  // Hełm kosztuje tyle co jeden smoke, więc idzie przed granatami, ale po karabinie i kamizelce.
  if (!now.helmet && left >= HELMET) { need.push(["hełm", HELMET]); left -= HELMET; }
  const buy = grenades(left, side, have), list = [...need.map(([n]) => n), ...names(buy).map((n) => (n === "mołotow" ? "mołotowa" : n))];
  return list.length ? { title: "Stać Cię na pełny zakup", text: `Kup: ${join(list)}.`, kinds: all(buy) } : held.length
    ? { title: `Masz: ${join(names(have))}`, text: "Niżej są rzuty na te granaty.", kinds: held }
    : { title: "Broń masz, na granaty brakuje", text: "Poproś kolegę, żeby dorzucił.", kinds: [] };
}

/** Podpowiedź tylko dla mapy i strony, na której naprawdę trwa runda. */
export const adviceFor = (match: Match | null | undefined, map: string, side: Side) =>
  match?.now && match.map === map && match.side === side ? advise(match.now, side, match.mode) : undefined;

/** Rzuty na posiadane granaty. Przed startem rundy najpierw te prosto z respu. */
export function fitting<T extends Smoke>(list: T[], advice: Advice | undefined, phase?: string): T[] {
  if (!advice?.kinds.length) return list;
  const fit = list.filter((s) => advice.kinds.includes(s.kind ?? "smoke"));
  return phase === "live" ? fit : fit.sort((a, b) => Number(!!b.instant) - Number(!!a.instant));
}
