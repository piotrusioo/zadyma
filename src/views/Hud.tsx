import { api, type Editor, type Values } from "../config";
import { Slider, Toggle, on, useGameImage } from "../controls";
import { hudColors, hudPresets } from "../data";

const percent = (v: number) => `${Math.round(v * 100)}%`;
const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));

/** Gracz na bombsajcie A Mirage: ułamek szerokości i wysokości mapki. */
const ME = { x: 0.57, y: 0.745, turn: 60 };

type Read = { n: (k: string, d: number) => number; is: (k: string, d: boolean) => boolean };
type View = Read & { view: string; radar: string };
const radarSize = (n: Read["n"]) => 231 * n("cl_hud_radar_scale", 1);
const tint = (n: Read["n"]) => (hudColors[n("cl_hud_color", 0)] ?? hudColors[0])[1];

/** Radar w pikselach ekranu 1080p, wymiary zmierzone na zrzucie z gry. */
function Radar({ n, is, radar, id }: Read & { radar: string; id: string }) {
  const d = radarSize(n), square = is("cl_radar_square_always", false);
  const size = square ? d : d * 2.2 * n("cl_radar_scale", 0.7);
  const free = is("cl_radar_always_centered", true) && !square;
  // Bez śledzenia gracza radar przesuwa się tylko do krawędzi mapki.
  const center = (p: number) => (free ? p : size <= d ? 0.5 : clamp(p, d / 2 / size, 1 - d / 2 / size));
  const x = center(ME.x), y = center(ME.y), me = `${(ME.x - x) * size} ${(ME.y - y) * size}`;
  const shape = square ? <rect x={-d / 2} y={-d / 2} width={d} height={d} rx="6" /> : <circle r={d / 2} />;
  return (
    <g transform={`translate(${d / 2} ${d / 2})`}>
      <clipPath id={id}>{shape}</clipPath>
      <g clipPath={`url(#${id})`}>
        <rect x={-d / 2} y={-d / 2} width={d} height={d} fill="#000" opacity={n("cl_hud_radar_background_alpha", 0.6)} />
        <g transform={is("cl_radar_rotate", true) && !square ? `rotate(${-ME.turn})` : undefined}>
          {radar && <image href={radar} x={-x * size} y={-y * size} width={size} height={size} />}
          <path d="M0-11 8 9 0 4-8 9Z" fill={tint(n)} stroke="#000" strokeWidth="2" transform={`translate(${me}) rotate(${ME.turn})`} />
        </g>
      </g>
      <g className="ring">{shape}</g>
    </g>
  );
}

const Health = ({ n }: Pick<Read, "n">) => (
  <g fill={tint(n)}>
    <text fontSize="50">100</text><rect y="10" width="86" height="6" />
    <text x="120" fontSize="50">87</text><rect x="120" y="10" width="56" height="6" />
  </g>
);

/** Trzy ujęcia AK z gry. Broń z boku i z góry wygląda inaczej, więc jedno zdjęcie nie wystarczy. */
const guns = [
  { src: "/bron/zwykla.webp", fov: 68, x: 1, y: 1, z: -1 },
  { src: "/bron/lewo.webp", fov: 60, x: -2.5, y: 1, z: -1 },
  { src: "/bron/gora.webp", fov: 60, x: 1, y: 1, z: 2 },
];

/** Broń w ręce. Liczby zmierzone na zrzutach z CS2 przy skrajnych ustawieniach. */
function Gun({ n, left }: Pick<Read, "n"> & { left: boolean }) {
  const x = n("viewmodel_offset_x", 1), y = n("viewmodel_offset_y", 1), z = n("viewmodel_offset_z", -1);
  // Gra nie schodzi poniżej 60, choć przyjmuje mniejsze liczby.
  const wide = (fov: number) => Math.tan((Math.max(60, fov) * Math.PI) / 360);
  const g = guns[z > 0.5 ? 2 : x < 0 ? 1 : 0];
  const dx = x - g.x, dz = z - g.z, s = (wide(g.fov) / wide(n("viewmodel_fov", 60))) * (1 - (y - g.y) * 0.05);
  // Ujęcie kończy się na krawędzi ekranu, więc nie może się od niej odsunąć.
  const low = (px: number) => 540 + s * (540 - 0.1 * dz * px + 82 * dz);
  const down = Math.max(0, 1080 - Math.min(low(900), low(1920)));
  const side = g === guns[1] ? 0 : Math.max(0, 960 - s * (960 + dx * (0.232 * 800 - 102)));
  return (
    <g transform={`${left ? "translate(1920 0) scale(-1 1) " : ""}translate(${960 + side} ${540 + down}) scale(${s}) translate(-960 -540) matrix(1 ${-0.1 * dz} ${0.232 * dx} 1 ${-102 * dx} ${82 * dz})`}>
      {guns.map((o) => <image key={o.src} href={o.src} x="640" y="400" width="1280" height="680" visibility={o === g ? undefined : "hidden"} />)}
    </g>
  );
}

/** Cały ekran 1920x1080 w pomniejszeniu. */
function Screen({ n, is, view, radar }: View) {
  const hud = n("hud_scaling", 1), color = tint(n), numbers = is("cl_teamcounter_playercount_instead_of_avatars", false);
  // Gra nie pozwala zwęzić HUD-u bardziej niż do kwadratu.
  const w = Math.max(1080, 1920 * clamp(n("safezonex", 1), 0, 1)), h = 1080 * clamp(n("safezoney", 1), 0, 1);
  const left = (1920 - w) / 2, right = 1920 - left, top = (1080 - h) / 2, bottom = 1080 - top;
  const at = (x: number, y: number) => `translate(${x} ${y}) scale(${hud})`;

  return (
    <svg className="screen" viewBox="0 0 1920 1080" role="img" aria-label="Podgląd ekranu gry z radarem, HUD-em i bronią">
      {view && <image href={view} width="1920" height="1080" />}
      <Gun n={n} left={is("cl_prefer_lefthanded", false)} />
      <g transform={at(left + 30, top + 36)}><Radar n={n} is={is} radar={radar} id="radar-small" /></g>
      <g transform={at(960, top + 20)} textAnchor="middle">
        <path d="M-60 0H60V52H-60Z" fill="#0009" />
        <text y="39" fill="#fff" fontSize="36">1:32</text>
        <text x="-94" y="37" fill="#9db4f0" fontSize="32">{numbers ? 5 : "●●●●●"}</text>
        <text x="94" y="37" fill="#e6c25c" fontSize="32">{numbers ? 4 : "●●●●"}</text>
      </g>
      {n("cl_hud_telemetry_frametime_show", 0) === 2 && <text transform={at(right - 24, top + 34)} textAnchor="end" fontSize="24" fill="#7fe07f">240 FPS, 18 ms</text>}
      <text transform={at(left + 60, bottom - 36)} fontSize="38" fill={color}>800$</text>
      <g transform={at(960, bottom - 36)}>
        <g transform="translate(-420 0)"><Health n={n} /></g>
        <text x="420" textAnchor="end" fontSize="50" fill={color}>30 / 90</text>
      </g>
      {is("cl_showloadout", true) && (
        <g transform={at(right - 40, bottom - 110)} fill={color} fontSize="28" textAnchor="end">
          <text y="-114">AK-47 1</text><text y="-76" opacity="0.7">Pistolet 2</text><text y="-38" opacity="0.7">Nóż 3</text><text opacity="0.7">Granaty 4</text>
        </g>
      )}
    </svg>
  );
}

/** Radar i zdrowie w takiej wielkości, jaką mają na monitorze 1080p. */
function RealSize({ n, is, radar }: Omit<View, "view">) {
  const hud = n("hud_scaling", 1), d = radarSize(n) * hud;
  return (
    <div className="real">
      <svg className="screen" width={d + 2} height={d + 2} viewBox={`-1 -1 ${d + 2} ${d + 2}`} aria-hidden="true"><g transform={`scale(${hud})`}><Radar n={n} is={is} radar={radar} id="radar-real" /></g></svg>
      <div>
        <svg className="screen" width={180 * hud} height={66 * hud} viewBox="0 -46 180 66" aria-hidden="true"><Health n={n} /></svg>
        <p className="hint">Prawdziwa wielkość na monitorze 1080p.</p>
      </div>
    </div>
  );
}

export default function Hud({ get, set, notify }: Editor) {
  const view = useGameImage(api.mapView, "de_mirage_1", notify);
  const radar = useGameImage(api.radar, "de_mirage", notify);
  const n = (k: string, fallback: number) => {
    const x = Number(get("convars", k) ?? fallback);
    return Number.isFinite(x) ? x : fallback;
  };
  const is = (k: string, fallback: boolean) => { const v = get("convars", k); return v === undefined ? fallback : on(v); };
  const same = (values: Values) => Object.entries(values).every(([k, v]) => {
    const now = get("convars", k);
    return now !== undefined && (v === "true" || v === "false" ? on(now) === on(v) : Math.abs(Number(now) - Number(v)) < 0.001);
  });
  const slide = (key: string, label: string, min: number, max: number, step: number, fallback: number, show?: (v: number) => string) =>
    <Slider label={label} value={n(key, fallback)} min={min} max={max} step={step} show={show} onChange={(v) => set("convars", { [key]: v })} />;
  const toggle = (key: string, label: string, fallback: boolean) =>
    <Toggle label={label} checked={is(key, fallback)} onChange={(v) => set("convars", { [key]: String(v) })} />;
  const color = n("cl_hud_color", 0);

  return (
    <>
      <header>
        <h2>HUD</h2>
        <div className="choice" role="group" aria-label="Gotowe zestawy">
          {hudPresets.map(([name, values]) => <button key={name} aria-pressed={same(values)} onClick={() => set("convars", values)}>{name}</button>)}
        </div>
      </header>
      <div className="hud">
        <div>
          <Screen n={n} is={is} view={view} radar={radar} />
          <RealSize n={n} is={is} radar={radar} />
        </div>
        <div className="controls">
          <h3>Radar</h3>
          {slide("cl_hud_radar_scale", "Wielkość", 0.8, 1.3, 0.05, 1, percent)}
          {slide("cl_radar_scale", "Zbliżenie", 0.25, 1, 0.05, 0.7, percent)}
          {slide("cl_hud_radar_background_alpha", "Tło", 0, 1, 0.05, 0.6, percent)}
          <div className="toggles">
            {toggle("cl_radar_rotate", "Obraca się razem z Tobą", true)}
            {toggle("cl_radar_always_centered", "Ty zawsze na środku", true)}
            {toggle("cl_radar_square_always", "Kwadrat z całą mapą", false)}
          </div>
          <h3>Ekran</h3>
          <div className="colors" role="group" aria-label="Kolor HUD-u">
            {hudColors.map(([name, css], i) => <button key={name} aria-label={name} title={name} style={{ background: css }} aria-pressed={color === i} onClick={() => set("convars", { cl_hud_color: `${i}` })} />)}
          </div>
          <p className="hint">{hudColors[color]?.[0]}</p>
          {slide("hud_scaling", "Wielkość", 0.9, 1.1, 0.01, 1, percent)}
          {slide("safezonex", "Szerokość", 0.5, 1, 0.01, 1, percent)}
          {slide("safezoney", "Wysokość", 0.8, 1, 0.01, 1, percent)}
          <div className="toggles">
            {toggle("cl_showloadout", "Lista broni zawsze widoczna", true)}
            {toggle("cl_teamcounter_playercount_instead_of_avatars", "Liczba żywych zamiast awatarów", false)}
            <Toggle label="FPS i ping zawsze widoczne" checked={n("cl_hud_telemetry_frametime_show", 0) === 2}
              onChange={(v) => set("convars", { cl_hud_telemetry_frametime_show: v ? "2" : "0", cl_hud_telemetry_ping_show: v ? "2" : "0" })} />
          </div>
          <h3>Broń w ręce</h3>
          {slide("viewmodel_fov", "Oddalenie", 54, 68, 1, 60)}
          {slide("viewmodel_offset_x", "W bok", -2.5, 2.5, 0.5, 1)}
          {slide("viewmodel_offset_y", "W przód", -2, 2, 0.5, 1)}
          {slide("viewmodel_offset_z", "W górę", -2, 2, 0.5, -1)}
          <div className="toggles">{toggle("cl_prefer_lefthanded", "Broń w lewej ręce", false)}</div>
        </div>
      </div>
    </>
  );
}
