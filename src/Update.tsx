import { useCallback, useEffect, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { api, type UpdateStatus } from "./config";

const HOURS = 6 * 3600_000;

/** Wersja w rogu. Sama sprawdza przy starcie i co kilka godzin, a o nowej wersji mówi od razu. */
export default function Update({ dirty }: { dirty: boolean }) {
  const [status, setStatus] = useState<UpdateStatus>();
  const [state, setState] = useState<"" | "sprawdzam" | "aktualna" | "pobieram">("");
  const [error, setError] = useState("");

  const check = useCallback(async (loud: boolean) => {
    if (loud) { setState("sprawdzam"); setError(""); }
    try {
      const s = await api.checkUpdate();
      setStatus(s);
      if (loud) setState(s.newer ? "" : "aktualna");
    } catch (e) {
      // Bez internetu aplikacja ma działać po cichu, więc błąd widać tylko po kliknięciu.
      if (loud) { setState(""); setError(String(e)); }
    }
  }, []);
  useEffect(() => {
    check(false);
    const t = setInterval(() => check(false), HOURS);
    return () => clearInterval(t);
  }, [check]);

  async function install() {
    setState("pobieram"); setError("");
    try { await api.installUpdate(); } catch (e) { setState(""); setError(String(e)); }
  }

  const newer = status?.newer;
  return (
    <div className="update">
      <AnimatePresence>
        {newer && (
          <motion.div className="update-card" role="status" initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ type: "spring", bounce: 0.25 }}>
            <b>Jest nowa wersja {newer.version}</b>
            <span>Masz {__WERSJA__}</span>
            {dirty ? <p>Najpierw zapisz albo cofnij zmiany.</p> : state === "pobieram" ? <p>Pobieram. Aplikacja sama uruchomi się ponownie.</p> : <button className="main" onClick={install}>Pobierz aktualizację</button>}
            {error && <p role="alert" ref={(e) => e?.scrollIntoView({ block: "nearest" })}>{error}</p>}
          </motion.div>
        )}
      </AnimatePresence>
      {!newer && error && <p role="alert" ref={(e) => e?.scrollIntoView({ block: "nearest" })}>{error}</p>}
      {!newer && <p className="version">Wersja {__WERSJA__}{state === "aktualna" && ", najnowsza"}</p>}
      {!newer && <button className="link" disabled={state === "sprawdzam"} onClick={() => check(true)}>{state === "sprawdzam" ? "Sprawdzam…" : "Sprawdź aktualizację"}</button>}
    </div>
  );
}
