import { useCallback, useEffect, useState } from "react";
import { api, type Editor, type Issue } from "../config";
import { describe, keyLabel } from "../data";

const kinds: [Issue["kind"], title: string, why: string][] = [
  ["multi", "Klawisze, które gra ignoruje", "Valve blokuje bindy z więcej niż jednym ruchem lub strzałem naraz. Działają tylko na serwerze z cheatami."],
  ["dead", "Komendy, których CS2 nie zna", "Nie ma ich w plikach Twojej wersji gry, więc nic nie robią."],
  ["repeat", "Ustawione kilka razy", "Liczy się ostatnia linia. Wcześniejsze nic nie zmieniają."],
  ["noFile", "Brakujące pliki", "Konfig próbuje je wczytać, ale ich nie ma."],
];
const lines = (n: number) => (n === 1 ? "1 zbędną linię" : n % 10 > 1 && n % 10 < 5 && (n % 100 < 10 || n % 100 > 20) ? `${n} zbędne linie` : `${n} zbędnych linii`);

export default function Review({ config, get, set, setConfig, notify }: Editor) {
  const [issues, setIssues] = useState<Issue[]>();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const check = useCallback(() => {
    setError("");
    return api.review(config.account.id).then(setIssues).catch((e) => setError(String(e)));
  }, [config.account.id]);
  // Po zapisaniu bindów sprawdza jeszcze raz.
  useEffect(() => { check(); }, [check, config.binds]);

  const removable = [...new Map((issues ?? []).filter((i) => i.removable).flatMap((i) => i.lines).map((l) => [l.n, l])).values()];

  async function clean() {
    setBusy(true);
    try {
      setConfig(await api.disableLines(config.account.id, removable));
      notify("Gotowe. Linie są teraz komentarzami, a poprzedni plik jest w Kopiach.");
    } catch (e) { notify(String(e), true); check(); } finally { setBusy(false); }
  }

  return (
    <>
      <header>
        <h2>Przegląd</h2>
        {removable.length > 0 && <button className="main" disabled={busy} onClick={clean}>Wyłącz {lines(removable.length)}</button>}
      </header>
      {error ? <p role="alert">{error}</p> : !issues ? <p>Sprawdzam konfig…</p> : issues.length === 0 ? <p>Konfig jest czysty. Nie ma nic do poprawy.</p> : (
        kinds.map(([kind, title, why]) => {
          const group = issues.filter((i) => i.kind === kind);
          return group.length > 0 && (
            <section key={kind} className="review">
              <h3>{title}</h3>
              <p>{why}</p>
              <ul>
                {group.map((i) => {
                  const fixed = i.key !== null && kind === "dead" && get("binds", i.key) !== i.command;
                  return (
                    <li key={`${i.name}${i.key}`} data-fixed={fixed || undefined}>
                      <strong>{i.key ? keyLabel(i.key) : i.name}</strong>
                      <div>
                        {i.command && <code>{i.command}</code>}
                        {i.key && kind === "dead" && <span>Gra nie zna: {i.name}</span>}
                        {i.lines.map((l) => <code key={l.n}><small>{l.n}</small>{l.text.split("//")[0].trim().slice(0, 110)}</code>)}
                        {kind === "repeat" && <span>Zostaje: {i.keeps ? (i.key ? describe(i.keeps).name : i.keeps) : "nic"}</span>}
                        {kind === "dead" && !i.key && !i.removable && <span>W tej linii działa też coś innego, więc usuń samą nazwę ręcznie.</span>}
                      </div>
                      {i.key && i.keeps !== null && kind === "dead" && (
                        <button className="quiet" disabled={fixed} onClick={() => set("binds", { [i.key!]: i.keeps! })}>{fixed ? "Do zapisania" : i.keeps ? `Zostaw ${describe(i.keeps).name}` : "Wyczyść klawisz"}</button>
                      )}
                    </li>
                  );
                })}
              </ul>
            </section>
          );
        })
      )}
    </>
  );
}
