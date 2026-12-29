export const goods: [group: string, items: [command: string, name: string][]][] = [
  ["Karabiny", [["ak47", "AK-47"], ["m4a1", "M4A4"], ["m4a1_silencer", "M4A1-S"], ["awp", "AWP"], ["ssg08", "SSG 08"], ["galilar", "Galil AR"], ["famas", "FAMAS"], ["sg556", "SG 553"], ["aug", "AUG"]]],
  ["Lekkie", [["mac10", "MAC-10"], ["mp9", "MP9"], ["mp7", "MP7"], ["mp5sd", "MP5-SD"], ["ump45", "UMP-45"], ["p90", "P90"], ["xm1014", "XM1014"], ["mag7", "MAG-7"]]],
  ["Pistolety", [["deagle", "Desert Eagle"], ["p250", "P250"], ["tec9", "Tec-9"], ["fiveseven", "Five-SeveN"], ["cz75a", "CZ75-Auto"], ["elite", "Dual Berettas"]]],
  ["Sprzęt", [["vesthelm", "Kamizelka i hełm"], ["vest", "Kamizelka"], ["defuser", "Zestaw do rozbrajania"], ["taser", "Zeus"]]],
  ["Granaty", [["smokegrenade", "Smoke"], ["flashbang", "Flash"], ["molotov", "Mołotow"], ["hegrenade", "Odłamkowy"], ["decoy", "Wabik"]]],
];
const names = new Map(goods.flatMap(([, items]) => items));

/** Mołotow ma inną nazwę po każdej stronie, więc kupujemy oba, a gra bierze właściwy. */
export const toCommand = (items: string[]) =>
  items.flatMap((i) => (i === "molotov" ? ["buy molotov", "buy incgrenade"] : [`buy ${i}`])).join("; ");

/** Lista zakupów z komendy albo nic, jeśli robi ona coś jeszcze. */
export function fromCommand(command: string): string[] | undefined {
  const parts = command.split(";").map((p) => p.trim().toLowerCase()).filter(Boolean);
  if (!parts.length || !parts.every((p) => /^buy\s+[a-z0-9_]+$/.test(p))) return;
  const items = parts.map((p) => p.split(/\s+/)[1]);
  return items.filter((i) => i !== "incgrenade" || !items.includes("molotov")).map((i) => (i === "incgrenade" ? "molotov" : i));
}

export function describeBuy(items: string[]) {
  const count = new Map<string, number>();
  for (const i of items) count.set(i, (count.get(i) ?? 0) + 1);
  return [...count].map(([i, n]) => (n > 1 ? `${n}x ` : "") + (names.get(i) ?? i)).join(", ");
}

const codes: Record<string, string> = {
  Minus: "-", Equal: "=", BracketLeft: "[", BracketRight: "]", Backslash: "\\", Semicolon: "SEMICOLON", Quote: "'", Comma: ",", Period: ".", Slash: "/", Backquote: "`",
  ArrowUp: "UPARROW", ArrowDown: "DOWNARROW", ArrowLeft: "LEFTARROW", ArrowRight: "RIGHTARROW", Insert: "INS", Delete: "DEL", PageUp: "PGUP", PageDown: "PGDN", Home: "HOME", End: "END",
  NumpadAdd: "KP_PLUS", NumpadSubtract: "KP_MINUS", NumpadMultiply: "KP_MULTIPLY", NumpadDivide: "KP_DIVIDE", NumpadDecimal: "KP_DEL", NumpadEnter: "KP_ENTER",
};
/** Nazwa klawisza w CS2. Bez Esc, Tab i klawiszy, które gra trzyma dla siebie. */
export const gameKey = (code: string) =>
  code.match(/^Key([A-Z])$/)?.[1] ?? code.match(/^Digit(\d)$/)?.[1] ?? code.match(/^(F\d{1,2})$/)?.[1] ?? (/^Numpad\d$/.test(code) ? `KP_${code.slice(6)}` : codes[code]);
/** Wszystkie klawisze, które można tu wybrać. */
export const bindable = [
  ..."ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789", ...Array.from({ length: 12 }, (_, i) => `F${i + 1}`), ...Array.from({ length: 10 }, (_, i) => `KP_${i}`), ...Object.values(codes),
];
