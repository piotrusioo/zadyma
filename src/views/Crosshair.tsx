import { useState } from "react";
import { api, type Editor, type Values } from "../config";
import { colors, crosshairStyles, maps, presets, pros, views } from "../data";
import Range from "../Range";
import { Slider, Toggle, on, useGameImage } from "../controls";

/** Celownik jak na ekranie 1080p. `zoom` to ile pikseli aplikacji ma jeden piksel gry. */
function Cross({ get, size, zoom }: { get: (k: string) => string | undefined; size: number; zoom: number }) {
  const n = (k: string, fallback: number) => { const x = Number(get(k) ?? fallback); return Number.isFinite(x) ? x : fallback; };
  const px = (k: string, fallback: number) => Math.round((n(k, fallback) * 1080) / (n("cl_crosshair_screen_height", 1080) || 1080));
  const style = get("cl_crosshairstyle") ?? "4";
  const length = px("cl_crosshair_length", 8), thick = Math.max(1, px("cl_crosshair_thickness", 2)), gap = px("cl_crosshair_gap", 4), half = Math.floor(thick / 2);
  const color = `rgb(${["r", "g", "b"].map((x) => n(`cl_crosshaircolor_${x}`, x === "g" ? 255 : 0))})`;
  const bars = [[gap, -half, length, thick], [-gap - length, -half, length, thick], [-half, gap, thick, length]];
  if (!on(get("cl_crosshair_t"))) bars.push([-half, -gap - length, thick, length]);
  const rects = style === "3" || style === "6" ? [] : bars;
  if (style === "6" || on(get("cl_crosshairdot"))) rects.push([-half, -half, thick, thick]);
  const side = size / zoom;
  return (
    <svg width={size} height={size} viewBox={`${-side / 2} ${-side / 2} ${side} ${side}`} aria-hidden="true" shapeRendering="crispEdges" style={{ opacity: n("cl_crosshaircolor_a", 255) / 255 }}>
      {on(get("cl_crosshair_drawoutline")) && rects.map(([x, y, w, h], i) => <rect key={i} x={x - 1} y={y - 1} width={w + 2} height={h + 2} />)}
      {style === "3" && <circle r={gap + length / 2} fill="none" stroke={color} strokeWidth={thick} shapeRendering="auto" />}
      {rects.map(([x, y, w, h], i) => <rect key={i} x={x} y={y} width={w} height={h} fill={color} />)}
    </svg>
  );
}

export default function Crosshair({ config, get, set, notify }: Editor) {
  const [map, setMap] = useState("de_mirage");
  const view = useGameImage(api.mapView, views[map], notify);
  const c = (k: string, fallback = "0") => get("convars", k) ?? fallback;
  const n = (k: string, fallback: number) => {
    const x = Number(c(k, String(fallback)));
    return Number.isFinite(x) ? x : fallback;
  };
  // Rozmiary są w pikselach ekranu o tej wysokości. Bez niej gra nie wie, jak je przeliczyć.
  const own = config.video["setting.defaultresheight"];
  const height = get("convars", "cl_crosshair_screen_height") ?? own;
  const change = (v: Values) => set("convars", { ...(height && { cl_crosshair_screen_height: height }), ...v });

  const style = c("cl_crosshairstyle", "4");
  const rgb = ["r", "g", "b"].map((x) => n(`cl_crosshaircolor_${x}`, x === "g" ? 255 : 0));
  const listed = crosshairStyles.some(([v]) => v === style);
  const same = (values: Values) => Object.entries(values).every(([k, v]) => (/dot|_t$|outline/.test(k) ? on(c(k)) === on(v) : Number(c(k)) === Number(v)));

  const slider = (key: string, label: string, max: number, fallback: number, min = 0) =>
    <Slider label={label} value={n(key, fallback)} min={min} max={max} onChange={(v) => change({ [key]: v })} />;
  const toggle = (key: string, label: string) =>
    <Toggle label={label} checked={on(c(key))} onChange={(v) => change({ [key]: v ? "1" : "0" })} />;

  async function copy() {
    const keys = ["cl_crosshairstyle", "cl_crosshair_length", "cl_crosshair_thickness", "cl_crosshair_gap", "cl_crosshairdot", "cl_crosshair_t", "cl_crosshair_drawoutline", "cl_crosshaircolor_r", "cl_crosshaircolor_g", "cl_crosshaircolor_b", "cl_crosshaircolor_a", "cl_crosshair_screen_height"];
    await navigator.clipboard.writeText(keys.filter((k) => get("convars", k) !== undefined).map((k) => `${k} ${c(k)}`).join("; "));
    notify("Skopiowane. Znajomy wkleja to w konsoli CS2.");
  }

  return (
    <>
      <header>
        <h2>Celownik</h2>
        <button className="quiet" onClick={copy}>Kopiuj dla znajomego</button>
      </header>
      <Range view={view} label={`Podgląd celownika na mapie ${maps.find(([m]) => m === map)?.[1]}`} speed={n("sensitivity", 1.25) * n("m_yaw", 0.022)}
        lens={<Cross get={(k) => get("convars", k)} size={170} zoom={5} />}>
        <Cross get={(k) => get("convars", k)} size={200} zoom={1} />
      </Range>
      <div className="scene-bar">
        <div className="chips" role="group" aria-label="Mapa w tle">
          {maps.map(([m, name]) => <button key={m} aria-pressed={map === m} onClick={() => setMap(m)}>{name}</button>)}
        </div>
        <span className="hint">Rozmiar jak na ekranie 1080p. Strzelasz ze swoją czułością z CS2: {String(n("sensitivity", 1.25)).replace(".", ",")}.</span>
      </div>
      <div className="crosshair">
        <div>
          <h3>Celowniki zawodników</h3>
          <div className="pros">
            {pros.map(([name, values]) => (
              <button key={name} aria-pressed={same(values)} onClick={() => change(values)}>
                <Cross get={(k) => values[k]} size={64} zoom={2} />
                {name}
              </button>
            ))}
          </div>
          <p className="hint">Stan na 16 grudnia 2026. Zawodnicy często je zmieniają.</p>
        </div>
        <div className="controls">
          <div className="choice" role="group" aria-label="Gotowe wzory">
            {presets.map(([name, values]) => <button key={name} aria-pressed={same(values)} onClick={() => change({ ...values, ...(own && { cl_crosshair_screen_height: own }) })}>{name}</button>)}
          </div>
          <label>
            Styl
            <select value={style} onChange={(e) => change({ cl_crosshairstyle: e.target.value })}>
              {!listed && <option value={style}>Inny, ustawiony w grze</option>}
              {crosshairStyles.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
            </select>
          </label>
          {slider("cl_crosshair_length", "Długość", 25, 8)}
          {slider("cl_crosshair_thickness", "Grubość", 8, 2, 1)}
          {slider("cl_crosshair_gap", "Przerwa", 20, 4)}
          {slider("cl_crosshaircolor_a", "Widoczność", 255, 255, 40)}
          <div className="colors" role="group" aria-label="Kolor">
            {colors.map(([name, [r, g, b]]) => (
              <button key={name} aria-label={name} title={name} style={{ background: `rgb(${r},${g},${b})` }} aria-pressed={rgb.join() === [r, g, b].join()}
                onClick={() => change({ cl_crosshaircolor_r: `${r}`, cl_crosshaircolor_g: `${g}`, cl_crosshaircolor_b: `${b}` })} />
            ))}
            <input type="color" aria-label="Własny kolor" value={`#${rgb.map((x) => Math.min(255, Math.max(0, x)).toString(16).padStart(2, "0")).join("")}`}
              onChange={(e) => { const h = e.target.value; const [r, g, b] = [1, 3, 5].map((i) => String(parseInt(h.slice(i, i + 2), 16))); change({ cl_crosshaircolor_r: r, cl_crosshaircolor_g: g, cl_crosshaircolor_b: b }); }} />
          </div>
          <div className="toggles">
            {toggle("cl_crosshairdot", "Kropka w środku")}
            {toggle("cl_crosshair_t", "Bez górnej kreski")}
            {toggle("cl_crosshair_drawoutline", "Czarna obwódka")}
          </div>
        </div>
      </div>
    </>
  );
}
