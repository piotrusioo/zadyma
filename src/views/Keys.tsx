import { useCallback, useEffect, useRef, useState } from "react";
import { gameKey } from "../buys";
import { blow } from "../Smoke";
import type { Editor } from "../config";
import { actions, brief, describe, groups, isDrawn, keyboard, keyLabel, mouse, type Group } from "../data";

/** Części myszki widzianej z góry. */
const parts: [key: string, path: string][] = [
  ["MOUSE1", "M80 88V66A70 60 0 0 1 148 6.1V88Z"],
  ["MOUSE2", "M152 88V6.1A70 60 0 0 1 220 66V88Z"],
  ["MWHEELUP", "M139 42v-4a11 11 0 0 1 22 0v4Z"],
  ["MOUSE3", "M139 42h22v20h-22Z"],
  ["MWHEELDOWN", "M139 62h22v4a11 11 0 0 1-22 0Z"],
  ["MOUSE5", "M74 96q0-3 3-3h8q3 0 3 3v28h-14Z"],
  ["MOUSE4", "M74 128h14v28q0 3-3 3h-5q-3 0-3-3Z"],
];
/** Od części myszki do jej podpisu, wysokości zgadzają się z przyciskami obok. */
const leads = [[108, 40, 0, 26], [81, 110, 0, 111.5], [82, 143, 0, 197], [192, 40, 300, 26], [150, 34, 300, 83], [150, 52, 300, 140], [150, 69, 300, 197]];

/** Od wciśniętego klawisza rozchodzi się fala światła. */
function wave(from: Element, power = 1) {
  const c = from.getBoundingClientRect(), x = c.left + c.width / 2, y = c.top + c.height / 2;
  blow(x, y, power);
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  for (const k of document.querySelectorAll(".key")) {
    const b = k.getBoundingClientRect(), far = Math.hypot(b.left + b.width / 2 - x, b.top + b.height / 2 - y), fade = Math.max(0, 1 - far / 900) * power;
    if (fade < 0.05) continue;
    k.animate([{ filter: "brightness(1)", translate: "0 0" }, { filter: `brightness(${1 + 0.38 * fade})`, translate: `0 ${-7 * fade}px`, offset: 0.3 }, { filter: "brightness(1)", translate: "0 0" }], { duration: 520, delay: far * 0.75, easing: "ease-out" });
  }
}
/** Klawisze, których gameKey nie zna, bo nie nadają się na zakupy. */
const held: Record<string, string> = { Space: "SPACE", ShiftLeft: "SHIFT", ShiftRight: "RSHIFT", ControlLeft: "CTRL", AltLeft: "ALT", CapsLock: "CAPSLOCK", Backspace: "BACKSPACE" };

export default function Keys({ config, get, set }: Editor) {
  const [selected, setSelected] = useState("W");
  const [filter, setFilter] = useState<Group>();
  const command = get("binds", selected) ?? "";
  const board = useRef<HTMLDivElement>(null);
  const pick = useCallback((key: string, from?: Element | null) => { setSelected(key); if (from) wave(from); }, []);

  // Klawisz wciśnięty na prawdziwej klawiaturze wybiera się i świeci na ekranie.
  useEffect(() => {
    const press = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement;
      if (e.repeat || e.metaKey || /^(SELECT|INPUT|TEXTAREA)$/.test(el.tagName) || (e.ctrlKey && e.code !== "ControlLeft") || (e.altKey && e.code !== "AltLeft")) return;
      // Spacja na przycisku ma go wcisnąć, a strzałki przewijać stronę.
      if (e.code === "Space" && el.tagName === "BUTTON") return;
      const key = held[e.code] ?? gameKey(e.code);
      const drawn = key && board.current?.querySelector(`[data-key="${CSS.escape(key)}"]`);
      if (!drawn) return;
      e.preventDefault();
      drawn.setAttribute("data-down", "");
      pick(key, drawn);
    };
    const release = () => board.current?.querySelectorAll("[data-down]").forEach((k) => k.removeAttribute("data-down"));
    addEventListener("keydown", press);
    addEventListener("keyup", release);
    addEventListener("blur", release);
    const first = setTimeout(() => { const w = board.current?.querySelector('[data-key="W"]'); if (w) wave(w, 0.8); }, 260);
    return () => { removeEventListener("keydown", press); removeEventListener("keyup", release); removeEventListener("blur", release); clearTimeout(first); };
  }, [pick]);
  const known = actions.some(([c]) => c === command);
  const others = Object.keys(config.binds).filter((k) => !isDrawn(k) && !/^MOUSE_[XY]$/.test(k));
  const sameAction = command ? Object.keys(config.binds).filter((k) => k !== selected && get("binds", k) === command) : [];

  function keyButton(key: string, label: string, width = 1, wide = false) {
    const bound = get("binds", key);
    const info = bound ? describe(bound) : undefined;
    return (
      <button
        key={key}
        data-key={key}
        className="key"
        style={{ flexGrow: width }}
        data-group={info?.group}
        data-dim={(filter && info?.group !== filter) || undefined}
        aria-pressed={selected === key}
        aria-label={`${label}: ${info?.name ?? "wolny"}`}
        onClick={(e) => pick(key, e.currentTarget)}
      >
        <b>{label}</b>
        <small>{bound && (wide ? info!.name : brief(bound))}</small>
      </button>
    );
  }

  const side = (keys: string[]) => keys.map((k) => keyButton(k, mouse.find(([m]) => m === k)?.[1] ?? k, 1, true));

  return (
    <>
      <header>
        <h2>Klawisze</h2>
        <div className="chips">
          {(Object.keys(groups) as Group[]).map((g) => (
            <button key={g} data-group={g} aria-pressed={filter === g} onClick={() => setFilter(filter === g ? undefined : g)}>{groups[g]}</button>
          ))}
        </div>
      </header>
      <section className="edit" data-group={command ? describe(command).group : undefined}>
        <h3>{keyLabel(selected)}</h3>
        <select aria-label="Co robi" value={command} onChange={(e) => set("binds", { [selected]: e.target.value })}>
            <option value="">Nic</option>
            {!known && command && <option value={command}>Własna komenda</option>}
            {(Object.keys(groups) as Group[]).map((g) => (
              <optgroup key={g} label={groups[g]}>
                {actions.filter((a) => a[2] === g).map(([c, name]) => <option key={c} value={c}>{name}</option>)}
              </optgroup>
            ))}
        </select>
        <p>
          {!known && command ? <code>{command}</code> : sameAction.length > 0 ? `To samo robi też: ${sameAction.map(keyLabel).join(", ")}.` : "Wciśnij klawisz u siebie albo kliknij go tutaj."}
        </p>
      </section>
      <div className="keyboard" ref={board}>
        {keyboard.map((row, i) => (
          <div key={i}>{row.map(([k, l, w]) => keyButton(k, l ?? k, w))}</div>
        ))}
      </div>
      <section className="mouse" aria-label="Myszka">
        <div>{side(["MOUSE1", "MOUSE5", "MOUSE4"])}</div>
        <svg viewBox="0 0 300 223" aria-hidden="true">
          <defs><linearGradient id="shell" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#2c383b" /><stop offset="0.55" stopColor="#182124" /><stop offset="1" stopColor="#0c1214" /></linearGradient></defs>
          <path className="body" d="M80 66a70 60 0 0 1 140 0c0 26-7 36-7 58 0 20 9 30 8 50-3 32-32 44-71 44s-68-12-71-44c-1-20 8-30 8-50 0-22-7-32-7-58Z" />
          <path className="ridge" d="M96 186c14 16 94 16 108 0" />
          {parts.map(([k, d]) => {
            const bound = get("binds", k), group = bound ? describe(bound).group : undefined;
            return <path key={k} className="part" d={d} data-group={group} data-dim={(filter && group !== filter) || undefined} data-on={selected === k || undefined} onClick={(e) => pick(k, e.currentTarget)} />;
          })}
          {leads.map(([x, y, tx, ty]) => (
            <g key={`${tx}${ty}`}>
              <path className="lead under" d={`M${x} ${y}L${tx} ${ty}`} />
              <path className="lead" d={`M${x} ${y}L${tx} ${ty}`} />
              <circle cx={x} cy={y} r="4" />
            </g>
          ))}
        </svg>
        <div>{side(["MOUSE2", "MWHEELUP", "MOUSE3", "MWHEELDOWN"])}</div>
      </section>
      {others.length > 0 && <div className="keyboard extra"><div>{others.map((k) => keyButton(k, keyLabel(k)))}</div></div>}
    </>
  );
}
