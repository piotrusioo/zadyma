import type { CSSProperties } from "react";
import { blow } from "../Smoke";
import type { Editor } from "../config";
import { rules, type Rule } from "../data";

export default function Fps({ config, get, set }: Editor) {
  const shown = rules.filter((r) => config[r.kind][r.key] !== undefined);
  const value = (r: Rule) => get(r.kind, r.key)!;
  const improvable = shown.filter((r) => value(r) !== r.best);
  const order = [...shown].sort((a, b) => Number(config[b.kind][b.key] !== b.best) - Number(config[a.kind][a.key] !== a.best));

  return (
    <>
      <header>
        <h2>{improvable.length ? `${improvable.length} ${improvable.length === 1 ? "rzecz" : "rzeczy"} do poprawy` : "Tu już nic nie zabiera FPS"}</h2>
        {improvable.length > 0 && (
          <button className="main" onClick={(e) => { blow(e.clientX, e.clientY, 2.5); improvable.forEach((r) => set(r.kind, { [r.key]: r.best })); }}>Ustaw polecane</button>
        )}
      </header>
      <ol className="meter" aria-hidden="true">
        {order.map((r, i) => <li key={r.key} data-on={value(r) === r.best || undefined} data-impact={r.impact} style={{ "--i": i } as CSSProperties} />)}
      </ol>
      {config.gameRunning && <p className="hint">CS2 jest włączone. Zamknij grę przed zapisaniem grafiki.</p>}
      <ul className="rules">
        {order.map((r) => {
          const good = value(r) === r.best;
          return (
            <li key={r.key} data-good={good || undefined}>
              <div>
                <h3>{r.name}</h3>
                <p>{r.why}</p>
              </div>
              <span className="impact" data-impact={r.impact}>{r.impact === "obraz" ? "Widoczność" : `${r.impact[0].toUpperCase()}${r.impact.slice(1)} wpływ na FPS`}</span>
              <div className="choice" role="group" aria-label={r.name}>
                {r.options.map(([v, label]) => (
                  <button key={v} aria-pressed={value(r) === v} onClick={() => set(r.kind, { [r.key]: v })}>
                    {label}
                    {v === r.best && <small>polecane</small>}
                  </button>
                ))}
              </div>
            </li>
          );
        })}
      </ul>
      <p className="hint">Wpływ jest orientacyjny i zależy od komputera. Sprawdź FPS przed zmianą i po niej na tej samej mapie.</p>
    </>
  );
}
