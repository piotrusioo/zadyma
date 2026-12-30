import { useEffect, useRef } from "react";
import { AnimatePresence, motion, useReducedMotion, useSpring, useTransform } from "motion/react";
import { blow } from "./Smoke";

type Phase = "start" | "searching" | "clearing" | "ready";

/** Wejście oczami gracza: Mirage, dym do rozgarnięcia, napis stojący w scenie i AK przed nim. */
export default function Start({ phase, error, onSearch }: { phase: Phase; error: string; onSearch: () => void }) {
  const still = useReducedMotion();
  const gun = useRef<HTMLImageElement>(null), flash = useRef<HTMLElement>(null);
  const mx = useSpring(0, { stiffness: 60, damping: 15 }), my = useSpring(0, { stiffness: 60, damping: 15 });
  // Im bliżej oka, tym mocniej się rusza: napis trochę, broń wyraźnie.
  const wordX = useTransform(mx, (v) => v * -16), wordY = useTransform(my, (v) => v * -9);
  const gunX = useTransform(mx, (v) => v * 46), gunY = useTransform(my, (v) => v * 26), gunTurn = useTransform(mx, (v) => v * 1.6);

  useEffect(() => {
    if (still) return;
    const move = (e: PointerEvent) => { mx.set((e.clientX / innerWidth - 0.5) * 2); my.set((e.clientY / innerHeight - 0.5) * 2); };
    addEventListener("pointermove", move);
    return () => removeEventListener("pointermove", move);
  }, [still]);

  function go() {
    if (!still) {
      const b = flash.current!.getBoundingClientRect();
      blow(b.left + b.width / 2, b.top + b.height / 2, 2.4);
      flash.current!.animate([{ opacity: 1, scale: 0.5, rotate: "0deg" }, { opacity: 0, scale: 1.25, rotate: "24deg" }], { duration: 130, easing: "ease-out" });
      gun.current!.animate([{ transform: "none" }, { transform: "translate(1.1%, 2.2%) rotate(-1.4deg) scale(1.015)", offset: 0.18 }, { transform: "none" }], { duration: 320, easing: "ease-out" });
    }
    onSearch();
  }

  const leaving = phase === "clearing";
  return (
    <AnimatePresence>
      {phase !== "ready" && (
        <motion.div className="start" exit={{ opacity: 0 }} transition={{ duration: 0.4 }}>
          <motion.h1 style={{ x: wordX, y: wordY }} animate={leaving ? { opacity: 0, scale: 1.18 } : { opacity: 1, scale: 1 }} transition={{ duration: 0.7, ease: [0.3, 0, 0.2, 1] }}>Zadyma</motion.h1>
          <motion.div className="hands" aria-hidden="true" initial={{ y: "46%" }} animate={{ y: leaving ? "60%" : 0 }} transition={leaving ? { duration: 0.45, delay: 0.18, ease: [0.5, 0, 0.9, 0.5] } : { type: "spring", bounce: 0.22, duration: 0.9, delay: 0.25 }}>
            <motion.div style={{ x: gunX, y: gunY, rotate: gunTurn }}>
              <img ref={gun} src="/hud/bron/0_1_1_-1.webp" alt="" draggable={false} />
              <i ref={flash} className="shot-flash" />
            </motion.div>
          </motion.div>
          <motion.div className="start-text" animate={{ opacity: leaving ? 0 : 1 }} transition={{ duration: 0.3 }}>
            <p>Granaty, celownik, klawisze i HUD do CS2.</p>
            <button className="enter" onClick={go} disabled={phase !== "start"}>{phase === "start" ? "Szukaj konfigu" : "Szukam…"}</button>
            {error && <p role="alert">{error}</p>}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
