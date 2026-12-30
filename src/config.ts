import { invoke } from "@tauri-apps/api/core";

export type Values = Record<string, string>;
export type Account = { id: string; name: string | null; lastUsed: number };
export type FoundConfig = {
  gameCfgDir: string;
  userCfgDir: string;
  hasAutoexec: boolean;
  gameRunning: boolean;
  mapDetection: boolean;
  journal: boolean;
  hints: boolean;
  reloadKey: string | null;
  smokeKey: string | null;
  nextKey: string | null;
  account: Account;
  accounts: Account[];
  convars: Values;
  binds: Values;
  video: Values;
};
export type Changes = { convars: Values; binds: Values; video: Values };
export type Backup = { id: string; time: number };
export type Overview = { x: number; y: number; scale: number };
export type Side = "T" | "CT";
export type Match = { map: string; mode: string; side: Side | null; now?: Now | null };
/** Runda oczami gracza. Bez `carry` gra nie podaje jeszcze broni. */
export type Now = { round: number; phase: "freezetime" | "live" | "over"; money: number; armor: number; helmet: boolean; carry: { rifle: boolean; smoke: number; flash: number; molotov: number } | null };
export type Kind = "smoke" | "flash" | "molotov";
export type Smoke = {
  id: string;
  map: string;
  name: string;
  throw: string;
  pos: [number, number, number];
  ang: [number, number, number];
  land: [number, number] | null;
  note?: string;
  /** Rzut prosto z respu. */
  instant?: boolean;
  /** Bez strony: pasuje do obu. */
  side?: Side | null;
  official?: boolean;
  /** Bez rodzaju to smoke. */
  kind?: Kind | null;
};

export type Training = { stars: string[]; progress: Record<string, { level: number; last: number }> };
export type Step = { throw: string; who: number };
export type Tactic = { id: string; map: string; name: string; side: Side; steps: Step[] };
export type Pack = { name: string; convars: Values; smokes: Smoke[]; stars: string[]; tactics: Tactic[] };
export type Line = { n: number; text: string };
export type Issue = {
  kind: "dead" | "repeat" | "multi" | "noFile";
  name: string;
  key: string | null;
  command: string | null;
  lines: Line[];
  removable: boolean;
  keeps: string | null;
};
export type Game = {
  id: number;
  end: number;
  map: string;
  mode: string;
  score: [number, number];
  totals: { kills: number; assists: number; deaths: number; mvps: number };
  rounds: { n: number; side: "CT" | "T"; won: boolean; kills: number; deaths: number; headshots: number }[];
  done: boolean;
};

export const noChanges: Changes = { convars: {}, binds: {}, video: {} };

/** Wspólne dla ekranów: konfig z naniesionymi, jeszcze niezapisanymi zmianami. */
export type Editor = {
  config: FoundConfig;
  /** Trwający mecz, jeśli gra go zgłasza. */
  match?: Match;
  get: (kind: keyof Changes, key: string) => string | undefined;
  set: (kind: keyof Changes, values: Values) => void;
  setConfig: (c: FoundConfig) => void;
  notify: (text: string, bad?: boolean) => void;
  /** Mapa, z którą otwiera się Trening. */
  practiceMap?: string;
  practice: (map: string) => void;
};

export type Worth = {
  /** Miejsce bez nazwy to rzeczy widoczne na Steamie, reszta to schowki. */
  places: { name: string | null; date: string | null; items: { name: string; count: number; price: number | null; past: [number, number, number] | null; icon: string | null; color: string | null }[] }[];
  pricesFrom: number;
  problem: string | null;
  oldItems: number | null;
  /** Zapisana wartość: numer dnia od 1970 roku i złotówki. */
  days: [number, number][];
};
type Priced = Worth["places"][number]["items"][number];
export type Friend = { id: string; name: string; avatar: string | null; when: number | null; private: boolean; value: number; count: number; best: Priced | null };
export type Ranking = { friends: Friend[]; work: { left: number; seconds: number; resting: boolean } | null };
export type UpdateStatus = { current: string; newer: { version: string; notes: string } | null };
/** Każda sieć komputera ma swój adres. Telefon widzi tylko tę, w której sam jest. */
export type Phone = { on: boolean; links: { url: string; wifi: boolean }[]; connected: boolean };

export const api = {
  find: (accountId?: string) => invoke<FoundConfig>("find_config", { accountId }),
  save: (accountId: string, changes: Changes) => invoke<FoundConfig>("save_changes", { accountId, changes }),
  backups: () => invoke<Backup[]>("list_backups"),
  restore: (accountId: string, id: string) => invoke<FoundConfig>("restore_backup", { accountId, id }),
  radar: (map: string) => invoke<ArrayBuffer>("map_radar", { map }),
  mapView: (name: string) => invoke<ArrayBuffer>("map_view", { name }),
  overview: (map: string) => invoke<Overview>("map_overview", { map }),
  officialSmokes: (map: string) => invoke<Smoke[]>("official_smokes", { map }),
  smokes: () => invoke<Smoke[]>("list_smokes"),
  saveSmokes: (smokes: Smoke[]) => invoke<void>("save_smokes", { smokes }),
  loadSmoke: (accountId: string, smoke: Smoke) => invoke<FoundConfig>("load_smoke", { accountId, smoke }),
  enableMapDetection: () => invoke<void>("enable_map_detection"),
  roundHints: (accountId: string, on: boolean) => invoke<FoundConfig>("round_hints", { accountId, on }),
  train: (accountId: string, current: Smoke | undefined, next: Smoke, step: number) => invoke<FoundConfig>("train", { accountId, current, next, step }),
  endTraining: () => invoke<void>("end_training"),
  training: () => invoke<Training>("load_training"),
  saveTraining: (training: Training) => invoke<void>("save_training", { training }),
  review: (accountId: string) => invoke<Issue[]>("review_config", { accountId }),
  disableLines: (accountId: string, lines: Line[]) => invoke<FoundConfig>("disable_lines", { accountId, lines }),
  games: () => invoke<Game[]>("list_games"),
  tactics: () => invoke<Tactic[]>("list_tactics"),
  saveTactics: (tactics: Tactic[]) => invoke<void>("save_tactics", { tactics }),
  writePack: (pack: Pack) => invoke<string>("write_pack", { pack }),
  readPack: (text: string) => invoke<Pack>("read_pack", { text }),
  worth: (accountId: string, force: boolean) => invoke<Worth>("inventory_worth", { accountId, force }),
  friends: (accountId: string, start: boolean) => invoke<Ranking>("friends_ranking", { accountId, start }),
  friendItems: (accountId: string, id: string) => invoke<Priced[]>("friend_items", { accountId, id }),
  checkUpdate: () => invoke<UpdateStatus>("check_update"),
  installUpdate: () => invoke<void>("install_update"),
  phone: () => invoke<Phone>("phone_state"),
  switchPhone: (on: boolean) => invoke<Phone>("phone_switch", { on }),
  deleteGame: (id: number) => invoke<Game[]>("delete_game", { id }),
};
