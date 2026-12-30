import { useState, type PointerEvent } from "react";
import HudScreen, { type Focus } from "../HudScreen";
import type { Editor, Values } from "../config";
import { Slider, Toggle, on } from "../controls";
import { hudColors, hudPresets } from "../data";

const percent = (v: number) => `${Math.round(v * 100)}%`;
export default function Hud({ get, set, notify }: Editor) {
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
  const [focus, setFocus] = useState<Focus>("all");
  const at = (f: Focus) => ({ onInputCapture: () => setFocus(f), onClickCapture: () => setFocus(f) });
  const near = (f: Focus) => ({ onInput: () => setFocus(f), onClick: () => setFocus(f) });
  // Suwak można ciągnąć poza panel, więc kamera czeka, aż puścisz mysz.
  const leave = (e: PointerEvent) => (e.buttons ? addEventListener("pointerup", () => setFocus("all"), { once: true }) : setFocus("all"));
  const color = n("cl_hud_color", 0);
  const look = {
    color, scale: n("hud_scaling", 1), safeX: n("safezonex", 1), safeY: n("safezoney", 1),
    radar: {
      scale: n("cl_hud_radar_scale", 1), zoom: n("cl_radar_scale", 0.7), alpha: n("cl_hud_radar_background_alpha", 0.6), blur: is("cl_hud_radar_blur_background", true),
      rotate: is("cl_radar_rotate", true), centered: is("cl_radar_always_centered", true), square: is("cl_radar_square_always", false),
    },
    loadout: is("cl_showloadout", true), numbers: is("cl_teamcounter_playercount_instead_of_avatars", false), fps: n("cl_hud_telemetry_frametime_show", 0) === 2,
    gun: { fov: n("viewmodel_fov", 60), x: n("viewmodel_offset_x", 1), y: n("viewmodel_offset_y", 1), z: n("viewmodel_offset_z", -1), left: is("cl_prefer_lefthanded", false) },
  };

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
          <HudScreen look={look} focus={focus} onFail={() => notify("Nie mogę wczytać podglądu HUD-u.", true)} />
          <p className="hint">Kliknij obraz, żeby go powiększyć.</p>
        </div>
        <div className="controls" onPointerLeave={leave} onBlur={(e) => { if (e.relatedTarget && !e.currentTarget.contains(e.relatedTarget)) setFocus("all"); }}>
          <section {...at("radar")}>
          <h3>Radar</h3>
          {slide("cl_hud_radar_scale", "Wielkość", 0.8, 1.3, 0.05, 1, percent)}
          {slide("cl_radar_scale", "Zbliżenie", 0.25, 1, 0.05, 0.7, percent)}
          {slide("cl_hud_radar_background_alpha", "Tło", 0, 1, 0.05, 0.6, percent)}
          <div className="toggles">
            {toggle("cl_radar_rotate", "Obraca się razem z Tobą", true)}
            {toggle("cl_radar_always_centered", "Ty zawsze na środku", true)}
            {toggle("cl_radar_square_always", "Kwadrat z całą mapą", false)}
          </div>
          </section>
          <section {...at("all")}>
          <h3>Ekran</h3>
          <div className="colors" role="group" aria-label="Kolor HUD-u">
            {hudColors.map(([name, css], i) => <button key={name} aria-label={name} title={name} style={{ background: css }} aria-pressed={color === i} onClick={() => set("convars", { cl_hud_color: `${i}` })} />)}
          </div>
          <p className="hint">{hudColors[color]?.[0]}</p>
          {slide("hud_scaling", "Wielkość", 0.9, 1.1, 0.01, 1, percent)}
          {slide("safezonex", "Szerokość", 0.5, 1, 0.01, 1, percent)}
          {slide("safezoney", "Wysokość", 0.8, 1, 0.01, 1, percent)}
          <div className="toggles">
            <div {...near("list")}>{toggle("cl_showloadout", "Lista broni zawsze widoczna", true)}</div>
            <div {...near("top")}>{toggle("cl_teamcounter_playercount_instead_of_avatars", "Liczba żywych zamiast awatarów", false)}</div>
            <div {...near("corner")}><Toggle label="FPS i ping zawsze widoczne" checked={n("cl_hud_telemetry_frametime_show", 0) === 2}
              onChange={(v) => set("convars", { cl_hud_telemetry_frametime_show: v ? "2" : "0", cl_hud_telemetry_ping_show: v ? "2" : "0" })} /></div>
          </div>
          </section>
          <section {...at("gun")}>
          <h3>Broń w ręce</h3>
          {slide("viewmodel_fov", "Oddalenie", 54, 68, 1, 60)}
          {slide("viewmodel_offset_x", "W bok", -2.5, 2.5, 0.5, 1)}
          {slide("viewmodel_offset_y", "W przód", -2, 2, 0.5, 1)}
          {slide("viewmodel_offset_z", "W górę", -2, 2, 0.5, -1)}
          <div className="toggles">{toggle("cl_prefer_lefthanded", "Broń w lewej ręce", false)}</div>
          </section>
        </div>
      </div>
    </>
  );
}
