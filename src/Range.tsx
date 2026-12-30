import { useEffect, useRef, useState, type PointerEvent as Press, type ReactNode } from "react";
import { AnimatePresence, motion } from "motion/react";

const GOAL = 12, SIZE = 15, HOLES = 24, RECORD = "strzelnica";
/** Tyle pikseli ma na środku ekranu 1080p jeden stopień obrotu w CS2. */
const DEGREE = (960 / Math.tan((106.26 * Math.PI) / 360)) * (Math.PI / 180);
const seconds = new Intl.NumberFormat("pl", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
type Point = { x: number; y: number };
type Result = { time: number; hits: number; best: boolean };

/** Widok z mapy z celownikiem na środku. Po starcie mysz obraca kamerą z czułością z gry, a klik strzela. */
export default function Range({ view, label, speed, children, lens }: { view: string; label: string; speed: number; children: ReactNode; lens: ReactNode }) {
  const box = useRef<HTMLDivElement>(null), world = useRef<HTMLDivElement>(null), flash = useRef<HTMLElement>(null);
  const [playing, setPlaying] = useState(false);
  const [target, setTarget] = useState<Point & { n: number }>();
  const [result, setResult] = useState<Result>();
  /** Wszystko, co zmienia się co klatkę, omija Reacta. */
  const now = useRef({ x: 0, y: 0, kx: 0, ky: 0, frame: 0, first: 0, shots: 0, locked: false });

  function draw() {
    const g = now.current;
    g.kx *= 0.84; g.ky *= 0.84;
    const moving = Math.hypot(g.kx, g.ky) > 0.2;
    if (!moving) g.kx = g.ky = 0;
    box.current?.style.setProperty("--vx", `${-(g.x + g.kx)}px`);
    box.current?.style.setProperty("--vy", `${-(g.y + g.ky)}px`);
    g.frame = moving ? requestAnimationFrame(draw) : 0;
  }
  const redraw = () => { if (!now.current.frame) now.current.frame = requestAnimationFrame(draw); };

  /** Następny cel jest w zasięgu jednego ruchu i zawsze da się na niego wycelować. */
  function next(n: number) {
    const from = now.current;
    let p = { x: 0, y: 0 };
    for (let i = 0; i < 30; i++) {
      p = { x: (Math.random() - 0.5) * 1000, y: (Math.random() - 0.5) * 300 };
      const far = Math.hypot(p.x - from.x, p.y - from.y);
      if (far > 110 && far < 330) break;
    }
    setTarget({ ...p, n });
  }

  function start() {
    Object.assign(now.current, { x: 0, y: 0, kx: 0, ky: 0, first: 0, shots: 0, locked: false });
    world.current!.replaceChildren();
    setResult(undefined);
    setPlaying(true);
    next(0);
    redraw();
    const el = box.current!;
    el.focus({ preventScroll: true });
    // Bez przyspieszenia Windowsa, tak jak w grze. Gdy się nie da, zostaje zwykłe złapanie myszy.
    Promise.resolve(el.requestPointerLock({ unadjustedMovement: true })).catch(() => el.requestPointerLock()).then(undefined, () => {});
  }

  function stop(done?: Result) {
    setPlaying(false);
    setTarget(undefined);
    setResult(done);
    Object.assign(now.current, { x: 0, y: 0 });
    world.current?.replaceChildren();
    redraw();
    if (document.pointerLockElement) document.exitPointerLock();
  }

  useEffect(() => {
    if (!playing) return;
    const g = now.current;
    const move = (e: MouseEvent) => {
      const k = speed * DEGREE;
      g.x = Math.min(620, Math.max(-620, g.x + e.movementX * k));
      g.y = Math.min(260, Math.max(-260, g.y + e.movementY * k));
      redraw();
    };
    const lock = () => { if (document.pointerLockElement) g.locked = true; else if (g.locked) stop(); };
    const key = (e: KeyboardEvent) => { if (e.key === "Escape") stop(); };
    document.addEventListener("mousemove", move);
    document.addEventListener("pointerlockchange", lock);
    document.addEventListener("keydown", key);
    return () => { document.removeEventListener("mousemove", move); document.removeEventListener("pointerlockchange", lock); document.removeEventListener("keydown", key); };
  }, [playing, speed]);
  useEffect(() => () => { cancelAnimationFrame(now.current.frame); if (document.pointerLockElement) document.exitPointerLock(); }, []);

  function mark(kind: string, x: number, y: number) {
    const i = document.createElement("i");
    i.className = kind;
    i.style.left = `${x}px`; i.style.top = `${y}px`;
    world.current!.append(i);
    if (world.current!.childElementCount > HOLES) world.current!.firstElementChild!.remove();
  }

  function shoot(e: Press) {
    if (!playing || !target || e.button) return;
    const g = now.current, x = g.x + g.kx, y = g.y + g.ky;
    g.shots++;
    flash.current?.animate([{ opacity: 0.55 }, { opacity: 0 }], { duration: 110 });
    if (Math.hypot(target.x - x, target.y - y) <= SIZE + 1) {
      const t = performance.now(), n = target.n + 1;
      mark("burst", target.x, target.y);
      if (!g.first) { g.first = t; g.shots = 1; }
      if (n === GOAL) {
        const time = (t - g.first) / 1000 / (GOAL - 1), old = Number(localStorage.getItem(RECORD)) || Infinity;
        if (time < old) localStorage.setItem(RECORD, String(time));
        return stop({ time, hits: Math.round((GOAL / g.shots) * 100), best: time < old && old < Infinity });
      }
      next(n);
    } else mark("hole", x, y);
    // Odrzut podbija widok w górę i sam wraca.
    g.ky -= 13; g.kx += (Math.random() - 0.5) * 7;
    redraw();
  }

  return (
    <div ref={box} className="scene" tabIndex={-1} data-play={playing || undefined} role="group" aria-label={label} style={{ backgroundImage: view && `url(${view})` }} onPointerDown={shoot}>
      <div className="world">
        <div ref={world} />
        <AnimatePresence>
          {target && <motion.i key={target.n} className="target" style={{ left: target.x, top: target.y }} initial={{ scale: 0 }} animate={{ scale: 1 }} exit={{ scale: 1.7, opacity: 0 }} transition={{ type: "spring", bounce: 0.45, duration: 0.35 }} />}
        </AnimatePresence>
      </div>
      <i ref={flash} className="muzzle" />
      {children}
      <div className="lens" style={{ backgroundImage: view && `url(${view})` }}>{lens}</div>
      {playing && <p className="tally"><b key={target?.n}>{target?.n ?? 0}</b> z {GOAL}<small>Esc kończy</small></p>}
      {!playing && !result && <button className="main shoot" onClick={start}>Postrzelaj</button>}
      <AnimatePresence>
        {result && (
          <motion.div className="score-card" role="status" initial={{ opacity: 0, scale: 0.8 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.92 }} transition={{ type: "spring", bounce: 0.35, duration: 0.5 }}>
            <strong>{seconds.format(result.time)} s</strong>
            <p>na jeden cel, celność {result.hits}%{result.best && <b> Nowy rekord!</b>}</p>
            <div className="row"><button className="main" onClick={start}>Jeszcze raz</button><button className="quiet" onClick={() => setResult(undefined)}>Zamknij</button></div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
