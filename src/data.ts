import { describeBuy, fromCommand as buys } from "./buys";

export type Group = "ruch" | "bron" | "granaty" | "glos" | "inne";

export const groups: Record<Group, string> = {
  ruch: "Ruch",
  bron: "Broń",
  granaty: "Granaty",
  glos: "Rozmowa",
  inne: "Reszta",
};

export const actions: [command: string, name: string, group: Group][] = [
  ["+forward", "Do przodu", "ruch"],
  ["+back", "Do tyłu", "ruch"],
  ["+left", "W lewo", "ruch"],
  ["+right", "W prawo", "ruch"],
  ["+jump", "Skok", "ruch"],
  ["+duck", "Kucanie", "ruch"],
  ["+sprint", "Ciche chodzenie", "ruch"],
  ["+attack", "Strzał", "bron"],
  ["+attack2", "Drugi strzał lub luneta", "bron"],
  ["+reload", "Przeładowanie", "bron"],
  ["slot1", "Broń główna", "bron"],
  ["slot2", "Pistolet", "bron"],
  ["slot3", "Nóż", "bron"],
  ["lastinv", "Poprzednia broń", "bron"],
  ["invprev", "Poprzednia na liście", "bron"],
  ["invnext", "Następna na liście", "bron"],
  ["drop", "Wyrzuć broń", "bron"],
  ["+lookatweapon", "Obejrzyj broń", "bron"],
  ["slot4", "Granaty po kolei", "granaty"],
  ["slot6", "Granat odłamkowy", "granaty"],
  ["slot7", "Flash", "granaty"],
  ["slot8", "Smoke", "granaty"],
  ["slot9", "Wabik", "granaty"],
  ["slot10", "Mołotow", "granaty"],
  ["+voicerecord", "Mów do drużyny", "glos"],
  ["messagemode", "Czat do wszystkich", "glos"],
  ["messagemode2", "Czat do drużyny", "glos"],
  ["player_ping", "Oznacz miejsce", "glos"],
  ["+radialradio", "Koło radia", "glos"],
  ["radio", "Menu radia", "glos"],
  ["+use", "Użyj lub rozbrój", "inne"],
  ["slot5", "Bomba", "inne"],
  ["slot12", "Strzykawka", "inne"],
  ["buymenu", "Menu kupowania", "inne"],
  ["+showscores", "Tabela wyników", "inne"],
  ["+spray_menu", "Graffiti", "inne"],
  ["teammenu", "Wybór drużyny", "inne"],
  ["toggleconsole", "Konsola", "inne"],
  ["noclip", "Latanie na treningu", "inne"],
  ["exec konfigurator", "Wczytaj zmiany z aplikacji", "inne"],
  ["exec konf_smok", "Przenieś do rzutu", "inne"],
  ["exec konf_nast", "Następny rzut w treningu", "inne"],
];

const known = new Map(actions.map(([cmd, name, group]) => [cmd, { name, group }]));
export const describe = (command: string): { name: string; group: Group } =>
  known.get(command.trim()) ?? (buys(command) ? { name: `Kup: ${describeBuy(buys(command)!)}`, group: "inne" } : { name: command, group: "inne" });

/** Krótkie nazwy na klawisze, żeby żadna nie była ucięta. */
const short: Record<string, string> = {
  "+forward": "Przód", "+back": "Tył", "+left": "Lewo", "+right": "Prawo", "+duck": "Kucnij", "+sprint": "Cicho", "+attack2": "Luneta", "+reload": "Reload",
  slot1: "Główna", lastinv: "Ostatnia", invprev: "Poprzednia", invnext: "Następna", drop: "Wyrzuć", "+lookatweapon": "Obejrzyj", slot4: "Granaty", slot6: "HE",
  "+voicerecord": "Mów", messagemode: "Czat", messagemode2: "Drużyna", player_ping: "Oznacz", "+radialradio": "Radio", radio: "Radio", "+use": "Użyj", slot12: "Zastrzyk",
  buymenu: "Sklep", "+showscores": "Wyniki", teammenu: "Team", noclip: "Latanie", "exec konfigurator": "Zadyma", "exec konf_smok": "Rzut", "exec konf_nast": "Następny",
};
export const brief = (command: string) => short[command.trim()] ?? known.get(command.trim())?.name ?? (buys(command) ? "Zakup" : "Własna");

type Key = [key: string, label?: string, width?: number];
export const keyboard: Key[][] = [
  [["ESCAPE", "Esc", 1.5], ["F1"], ["F2"], ["F3"], ["F4"], ["F5"], ["F6"], ["F7"], ["F8"], ["F9"], ["F10"], ["F11"], ["F12", "F12", 1.5]],
  [["`"], ["1"], ["2"], ["3"], ["4"], ["5"], ["6"], ["7"], ["8"], ["9"], ["0"], ["-"], ["="], ["BACKSPACE", "Back", 2]],
  [["TAB", "Tab", 1.5], ["Q"], ["W"], ["E"], ["R"], ["T"], ["Y"], ["U"], ["I"], ["O"], ["P"], ["["], ["]"], ["\\", "\\", 1.5]],
  [["CAPSLOCK", "Caps", 1.75], ["A"], ["S"], ["D"], ["F"], ["G"], ["H"], ["J"], ["K"], ["L"], ["SEMICOLON", ";"], ["'"], ["ENTER", "Enter", 2.25]],
  [["SHIFT", "Shift", 2.25], ["Z"], ["X"], ["C"], ["V"], ["B"], ["N"], ["M"], [","], ["."], ["/"], ["RSHIFT", "Shift", 2.75]],
  [["CTRL", "Ctrl", 2], ["ALT", "Alt", 2], ["SPACE", "Spacja", 7], ["RALT", "Alt", 2], ["RCTRL", "Ctrl", 2]],
];
export const mouse: [string, string][] = [
  ["MOUSE1", "Lewy przycisk"],
  ["MOUSE3", "Wciśnięcie rolki"],
  ["MOUSE2", "Prawy przycisk"],
  ["MWHEELUP", "Rolka w górę"],
  ["MWHEELDOWN", "Rolka w dół"],
  ["MOUSE5", "Boczny przedni"],
  ["MOUSE4", "Boczny tylny"],
];
const labels = new Map<string, string>([
  ...keyboard.flat().map(([k, l]) => [k, l ?? k] as [string, string]),
  ...mouse.map(([k, l]) => [k, `Mysz: ${l.toLowerCase()}`] as [string, string]),
]);
const extra: Record<string, string> = {
  UPARROW: "Strzałka w górę", DOWNARROW: "Strzałka w dół", LEFTARROW: "Strzałka w lewo", RIGHTARROW: "Strzałka w prawo",
  INS: "Insert", DEL: "Delete", PGUP: "Page Up", PGDN: "Page Down", HOME: "Home", END: "End", KP_ENTER: "Num Enter", KP_PLUS: "Num +", KP_MINUS: "Num -", KP_MULTIPLY: "Num *", KP_DIVIDE: "Num /", KP_DEL: "Num ,",
};
export const keyLabel = (k: string) => labels.get(k) ?? extra[k] ?? (/^KP_\d$/.test(k) ? `Num ${k[3]}` : k);
export const isDrawn = (k: string) => labels.has(k);

export type Rule = {
  kind: "video" | "convars";
  key: string;
  name: string;
  options: [value: string, label: string][];
  best: string;
  /** Jak bardzo opcja obciąża komputer. `obraz` znaczy: tu chodzi o widoczność, nie o FPS. */
  impact: "duży" | "średni" | "mały" | "obraz";
  why: string;
};

const v = (k: string) => `setting.${k}`;
export const rules: Rule[] = [
  {
    kind: "video", key: v("videocfg_shadow_quality"), name: "Jakość cieni", best: "0", impact: "duży",
    options: [["0", "Niska"], ["1", "Średnia"], ["2", "Wysoka"], ["3", "Bardzo wysoka"]],
    why: "Cienie dużo kosztują. Na niskiej są mniej ostre, ale cienie graczy nadal widać.",
  },
  {
    kind: "video", key: v("msaa_samples"), name: "Wygładzanie krawędzi (MSAA)", best: "2", impact: "duży",
    options: [["0", "Wyłączone"], ["2", "2x"], ["4", "4x"], ["8", "8x"]],
    why: "2x to rozsądny środek. Bez wygładzania zyskasz więcej, ale krawędzie będą migotać.",
  },
  {
    kind: "video", key: v("videocfg_ao_detail"), name: "Okluzja otoczenia", best: "0", impact: "średni",
    options: [["0", "Wyłączona"], ["2", "Średnia"], ["3", "Wysoka"]],
    why: "Przyciemnia kąty i zakamarki. Ładne, ale w meczu niepotrzebne.",
  },
  {
    kind: "video", key: v("videocfg_hdr_detail"), name: "HDR", best: "3", impact: "mały",
    options: [["3", "Wydajność"], ["-1", "Jakość"]],
    why: "Tryb wydajności jest lżejszy. Możesz zobaczyć delikatne pasy na niebie.",
  },
  {
    kind: "video", key: v("shaderquality"), name: "Detale cieniowania", best: "0", impact: "średni",
    options: [["0", "Niskie"], ["1", "Wysokie"]],
    why: "Wysokie poprawiają połysk ścian i broni. W grze to nie pomaga.",
  },
  {
    kind: "video", key: v("videocfg_particle_detail"), name: "Cząsteczki", best: "0", impact: "mały",
    options: [["0", "Niskie"], ["1", "Średnie"], ["2", "Wysokie"], ["3", "Bardzo wysokie"]],
    why: "Dotyczy iskier i wybuchów. Liczy się najbardziej, gdy dużo się dzieje.",
  },
  {
    kind: "video", key: v("mat_vsync"), name: "V-Sync", best: "0", impact: "duży",
    options: [["0", "Wyłączony"], ["1", "Włączony"]],
    why: "Trzyma FPS na poziomie monitora i opóźnia ruch myszy.",
  },
  {
    kind: "video", key: v("videocfg_dynamic_shadows"), name: "Dynamiczne cienie", best: "1", impact: "obraz",
    options: [["0", "Tylko słońce"], ["1", "Wszystkie"]],
    why: "Kosztują trochę FPS, ale cień zdradza wroga za rogiem. Zostaw wszystkie.",
  },
  {
    kind: "video", key: v("videocfg_fsr_detail"), name: "FSR", best: "0", impact: "obraz",
    options: [["0", "Wyłączone"], ["1", "Ultra jakość"], ["2", "Jakość"], ["3", "Zrównoważone"], ["4", "Wydajność"]],
    why: "Podnosi FPS, ale rozmywa obraz. Włącz dopiero, gdy reszta nie wystarczy.",
  },
];

export const crosshairStyles: [string, string][] = [
  ["4", "Krzyżyk"],
  ["0", "Krzyżyk ruchomy"],
  ["5", "Rozchodzi się przy strzale"],
  ["3", "Okrąg"],
  ["6", "Kropka"],
];

export const colors: [name: string, rgb: [number, number, number]][] = [
  ["Zielony", [0, 255, 0]],
  ["Błękitny", [0, 255, 255]],
  ["Żółty", [255, 255, 0]],
  ["Różowy", [255, 60, 200]],
  ["Biały", [255, 255, 255]],
  ["Czerwony", [255, 50, 50]],
];

export const presets: [name: string, values: Record<string, string>][] = [
  ["Mały", { cl_crosshairstyle: "4", cl_crosshair_length: "4", cl_crosshair_thickness: "2", cl_crosshair_gap: "2", cl_crosshairdot: "0", cl_crosshair_t: "0", cl_crosshair_drawoutline: "0" }],
  ["Klasyczny", { cl_crosshairstyle: "4", cl_crosshair_length: "8", cl_crosshair_thickness: "2", cl_crosshair_gap: "4", cl_crosshairdot: "0", cl_crosshair_t: "0", cl_crosshair_drawoutline: "1" }],
  ["Bez góry", { cl_crosshairstyle: "4", cl_crosshair_length: "7", cl_crosshair_thickness: "2", cl_crosshair_gap: "3", cl_crosshairdot: "0", cl_crosshair_t: "1", cl_crosshair_drawoutline: "0" }],
  ["Kropka", { cl_crosshairstyle: "6", cl_crosshair_thickness: "4", cl_crosshairdot: "1", cl_crosshair_drawoutline: "1" }],
  ["Okrąg", { cl_crosshairstyle: "3", cl_crosshair_length: "8", cl_crosshair_thickness: "2", cl_crosshair_gap: "6", cl_crosshairdot: "1", cl_crosshair_t: "0", cl_crosshair_drawoutline: "0" }],
];

/** Rozmiary są w pikselach na ekranie o wysokości `height`, gra sama przelicza je na inne ekrany. */
const pro = (name: string, [length, thickness, gap]: number[], height: number, [r, g, b]: number[], alpha = 255, more: Record<string, string> = {}): [string, Record<string, string>] => [name, {
  cl_crosshairstyle: "4", cl_crosshair_length: `${length}`, cl_crosshair_thickness: `${thickness}`, cl_crosshair_gap: `${gap}`,
  cl_crosshairdot: "0", cl_crosshair_t: "0", cl_crosshair_drawoutline: "0", cl_crosshair_screen_height: `${height}`,
  cl_crosshaircolor_r: `${r}`, cl_crosshaircolor_g: `${g}`, cl_crosshaircolor_b: `${b}`, cl_crosshaircolor_a: `${alpha}`, ...more,
}];
/** Źródło: crosshair-forge.com, sprawdzone tam 16 grudnia 2026. */
export const pros = [
  pro("donk", [2, 2, 1], 960, [255, 255, 0]),
  pro("ZywOo", [2, 2, 2], 768, [218, 234, 123], 220),
  pro("m0NESY", [2, 1, 1], 960, [0, 255, 255]),
  pro("NiKo", [2, 3, 2], 960, [0, 255, 145]),
  pro("ropz", [4, 1, 2], 1080, [0, 255, 0]),
  pro("sh1ro", [2, 2, 1], 864, [0, 255, 0]),
  pro("Twistzz", [8, 3, 3], 1080, [0, 255, 135]),
  pro("XANTARES", [5, 1, 5], 768, [50, 250, 50]),
  pro("b1t", [2, 2, 1], 960, [0, 255, 0]),
  pro("w0nderful", [2, 2, 1], 1024, [0, 255, 57]),
  pro("KSCERATO", [4, 1, 2], 960, [0, 255, 57]),
  pro("flameZ", [3, 1, 2], 960, [0, 229, 255], 255, { cl_crosshairstyle: "5", cl_crosshairdot: "1", cl_crosshair_dynamic_splitdist: "6", cl_crosshair_dynamic_splitalpha_innermod: "1", cl_crosshair_dynamic_splitalpha_outermod: "0.45", cl_crosshair_dynamic_maxdist_splitratio: "0.3" }),
];

/** Kolejność i nazwy jak w CS2 (cl_hud_color). Odcienie są przybliżone. */
export const hudColors: [name: string, css: string][] = [
  ["Kolor drużyny", "#eac057"], ["Biały", "#e8e8e8"], ["Jasnobiały", "#ffffff"], ["Jasnoniebieski", "#98c9ff"], ["Niebieski", "#267bff"],
  ["Fioletowy", "#c967ff"], ["Czerwony", "#ff2b26"], ["Pomarańczowy", "#ff7426"], ["Żółty", "#fff726"], ["Zielony", "#41ff26"],
  ["Turkusowy", "#73ffdc"], ["Różowy", "#ff9ece"], ["Kolor sojusznika", "#1fa486"],
];

export const hudPresets: [name: string, values: Record<string, string>][] = [
  ["Cała mapa", { cl_hud_radar_scale: "1.15", cl_radar_scale: "0.4", cl_radar_always_centered: "false", cl_radar_square_always: "false" }],
  ["Duży radar", { cl_hud_radar_scale: "1.3", cl_radar_scale: "0.4", cl_radar_always_centered: "false", cl_radar_square_always: "false" }],
  ["Czysty ekran", { hud_scaling: "0.9", cl_hud_radar_scale: "1", cl_showloadout: "false", cl_hud_telemetry_frametime_show: "0", cl_hud_telemetry_ping_show: "0", viewmodel_fov: "68", viewmodel_offset_x: "2.5", viewmodel_offset_y: "0", viewmodel_offset_z: "-1.5" }],
];

/** Widoki map z ekranów ładowania gry. */
export const views: Record<string, string> = {
  de_mirage: "de_mirage_1", de_dust2: "de_dust2_2", de_inferno: "de_inferno", de_nuke: "de_nuke_1", de_ancient: "de_ancient_3",
  de_anubis: "de_anubis_3", de_overpass: "de_overpass_1", de_train: "de_train_2", de_cache: "de_cache_1",
};

export const maps: [string, string][] = [
  ["de_mirage", "Mirage"],
  ["de_dust2", "Dust II"],
  ["de_inferno", "Inferno"],
  ["de_nuke", "Nuke"],
  ["de_ancient", "Ancient"],
  ["de_anubis", "Anubis"],
  ["de_overpass", "Overpass"],
  ["de_train", "Train"],
  ["de_cache", "Cache"],
];
