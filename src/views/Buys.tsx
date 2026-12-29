import { useState, type KeyboardEvent } from "react";
import { bindable, describeBuy, fromCommand, gameKey, goods, toCommand } from "../buys";
import type { Editor } from "../config";
import { describe, keyLabel } from "../data";

const ready: [name: string, items: string[]][] = [
  ["Pełny zakup", ["ak47", "m4a1_silencer", "vesthelm", "defuser", "smokegrenade", "flashbang", "molotov", "hegrenade"]],
  ["Z AWP", ["awp", "vesthelm", "defuser", "smokegrenade", "flashbang"]],
  ["Same granaty", ["smokegrenade", "flashbang", "flashbang", "molotov", "hegrenade"]],
  ["Force", ["galilar", "famas", "vesthelm", "flashbang"]],
];

export default function Buys({ config, get, set }: Editor) {
  const [key, setKey] = useState<string>();
  const [asking, setAsking] = useState(false);
  const command = (k: string) => get("binds", k) ?? "";
  // Zapisane i jeszcze niezapisane: klawisz spoza konfigu też może już coś kupować.
  const mine = [...new Set([...Object.keys(config.binds), ...bindable])].filter((k) => fromCommand(command(k)));
  const items = key ? fromCommand(command(key)) ?? [] : [];
  const other = key && command(key) && command(key) !== "<unbound>" && !fromCommand(command(key)) ? describe(command(key)).name : undefined;

  function put(next: string[]) {
    if (key) set("binds", { [key]: toCommand(next) });
  }
  // Flasha można mieć dwa, resztę raz.
  function toggle(item: string) {
    const n = items.filter((i) => i === item).length;
    put(n < (item === "flashbang" ? 2 : 1) ? [...items, item] : items.filter((i) => i !== item));
  }
  function capture(e: KeyboardEvent) {
    if (e.code === "Tab") return;
    e.preventDefault();
    if (e.code === "Escape") return setAsking(false);
    const k = gameKey(e.code);
    if (k) { setKey(k); setAsking(false); }
  }

  return (
    <>
      <header>
        <h2>Zakupy</h2>
        <button className="main" data-asking={asking || undefined} onClick={() => setAsking(true)} onKeyDown={asking ? capture : undefined} onBlur={() => setAsking(false)}>
          {asking ? "Wciśnij klawisz…" : "Nowy klawisz"}
        </button>
      </header>
      <div className="buys">
        <ul className="buy-keys">
          {mine.map((k) => (
            <li key={k}><button className="pick" aria-pressed={k === key} onClick={() => setKey(k)}><kbd>{keyLabel(k)}</kbd><span>{describeBuy(fromCommand(command(k)) ?? [])}</span></button></li>
          ))}
          {mine.length === 0 && <li className="hint">Jeden klawisz kupuje cały zestaw. Najwygodniejsze są klawisze z klawiatury numerycznej.</li>}
        </ul>
        {key ? (
          <section>
            <div className="buy-head">
              <h3><kbd>{keyLabel(key)}</kbd> kupuje</h3>
              {items.length > 0 && <button className="quiet" onClick={() => { set("binds", { [key]: "" }); setKey(undefined); }}>Usuń</button>}
            </div>
            {other && <p className="bad">Ten klawisz robi teraz: {other}. Wybranie zakupów to zastąpi.</p>}
            <div className="choice" role="group" aria-label="Gotowe zestawy">
              {ready.map(([name, list]) => <button key={name} aria-pressed={toCommand(items) === toCommand(list)} onClick={() => put(list)}>{name}</button>)}
            </div>
            {goods.map(([group, list]) => (
              <div key={group} className="goods">
                <h4>{group}</h4>
                <div className="choice">
                  {list.map(([id, name]) => {
                    const n = items.filter((i) => i === id).length;
                    return <button key={id} aria-pressed={n > 0} onClick={() => toggle(id)}>{name}{n > 1 && " x2"}</button>;
                  })}
                </div>
              </div>
            ))}
            <p className="hint">Gra kupuje po kolei to, co masz w swoim wyposażeniu i na co Cię stać. Możesz wybrać broń obu stron naraz, ale z dwóch M4 weź tę, której używasz.</p>
          </section>
        ) : <p className="lead-text">Kliknij „Nowy klawisz” i wciśnij ten, który ma kupować.</p>}
      </div>
    </>
  );
}
