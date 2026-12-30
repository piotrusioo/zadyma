import { useEffect, useRef, useState, type MouseEvent, type PointerEvent, type ReactNode } from "react";
import { motion, useReducedMotion, useSpring } from "motion/react";
import type { Kind } from "./config";
import { sharpen } from "./sharp";

/** Jeden rzut na planszy. Punkty są w jednostkach mapki, czyli od 0 do 1024. */
export type Flight = { id: string; from: number[]; to: number[]; r: number; kind: Kind; color?: string; delay?: number; dim?: boolean };
export const FLIGHT = 0.75;

const pct = (n: number) => `${(n / 1024) * 100}%`;
const slab = [7, 6, 5, 4, 3, 2, 1];
const steps = Array.from({ length: 13 }, (_, i) => i / 12);
/** Warstwy dymu: [wysokość, wielkość, przesunięcie]. Razem wyglądają jak kula. */
const puffs = Array.from({ length: 16 }, (_, i) => { const up = i / 15; return [up, 0.3 + 0.85 * Math.sqrt(1 - (up * 1.25 - 0.3) ** 2), Math.sin(i * 2.4) * 0.07]; });

function Throw({ f, z, k }: { f: Flight; z: number; k: number }) {
  const [ax, ay] = f.from, [bx, by] = f.to;
  const far = Math.max(1, Math.hypot(bx - ax, by - ay));
  const h = Math.min(230, Math.max(70, far * 0.42));
  const delay = f.delay ?? 0;
  const arc = `M0 ${h}Q${far / 2} ${-h} ${far} ${h}`;
  const ball = { cx: steps.map((t) => t * far), cy: steps.map((t) => h - 4 * h * t * (1 - t)) };
  return (
    <div className="throw3d" data-kind={f.kind} data-dim={f.dim || undefined} style={{ ["--w" as string]: f.color }}>
      <svg className="arc" viewBox={`0 0 ${far} ${h}`} preserveAspectRatio="none" aria-hidden="true"
        style={{ left: pct(ax), top: pct(ay - h), width: pct(far), height: pct(h), transform: `rotateZ(${Math.atan2(by - ay, bx - ax)}rad) rotateX(-90deg)` }}>
        <motion.path d={arc} style={{ strokeWidth: (2.6 * k) / z ** 0.75 }} initial={{ pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ duration: FLIGHT, delay, ease: "linear" }} />
        <motion.circle r={9 / Math.sqrt(z)} initial={{ cx: 0, cy: h }} animate={{ ...ball, opacity: [1, 1, 0] }}
          transition={{ duration: FLIGHT, delay, ease: "linear", opacity: { duration: 0.25, delay: delay + FLIGHT - 0.05 } }} />
      </svg>
      {puffs.map(([up, size, shift], i) => (
        <motion.i key={i} className="puff" style={{ left: pct(bx - f.r + shift * f.r), top: pct(by - f.r - shift * f.r), width: pct(f.r * 2) }}
          initial={{ scale: 0, z: "0cqw", opacity: 0 }}
          animate={{ scale: size, z: `${((up * f.r * 1.5 * k) / 10.24).toFixed(2)}cqw`, opacity: 1 }}
          transition={{ type: "spring", bounce: 0.3, duration: 0.9, delay: delay + FLIGHT - 0.05 + i * 0.016 }} />
      ))}
      <motion.i className="shock" style={{ left: pct(bx - f.r * 2), top: pct(by - f.r * 2), width: pct(f.r * 4) }}
        initial={{ scale: 0, opacity: 0.9 }} animate={{ scale: 1, opacity: 0 }} transition={{ duration: 0.7, delay: delay + FLIGHT - 0.05, ease: "easeOut" }} />
    </div>
  );
}

type Props = { image: string; alt: string; view?: { z: number; x: number; y: number }; flat?: boolean; close?: boolean; flights: Flight[]; onClick?: (e: MouseEvent<SVGSVGElement>) => void; onPick?: (id?: string) => void; label?: (id: string) => [name: string, note?: string]; children: ReactNode };

/** Kropki pod myszą: najbliższa i te, które leżą dokładnie na niej. Mapka jest przechylona, więc liczy się to, co widać na ekranie. */
function under(box: HTMLElement, x: number, y: number) {
  const all = [...box.querySelectorAll<SVGElement>("[data-spot]")].map((el) => {
    const b = el.getBoundingClientRect(), cx = b.left + b.width / 2, cy = b.top + b.height / 2;
    return { el, id: el.dataset.spot!, cx, cy, far: Math.hypot(cx - x, cy - y) };
  }).sort((a, b) => a.far - b.far);
  const first = all[0];
  return first && first.far <= 24 ? all.filter((s) => Math.hypot(s.cx - first.cx, s.cy - first.cy) <= 10) : [];
}

/** Mapka jako makieta na stole: przechyla się za myszą, a rzuty lecą nad nią łukiem. */
export default function Board({ image, alt, view = { z: 1, x: 0, y: 0 }, flat, close, flights, onClick, onPick, label, children }: Props) {
  const still = useReducedMotion();
  const box = useRef<HTMLDivElement>(null);
  const rx = useSpring(0, { stiffness: 90, damping: 18 }), rz = useSpring(0, { stiffness: 90, damping: 18 });

  type Tip = { ids: string[]; x: number; y: number; open?: boolean };
  const [tip, setTip] = useState<Tip>();
  const lit = useRef<SVGElement[]>([]);
  const light = (els: SVGElement[]) => { lit.current.forEach((el) => el.removeAttribute("data-near")); els.forEach((el) => el.setAttribute("data-near", "")); lit.current = els; };
  const place = (e: MouseEvent, ids: string[], open?: boolean) => { const b = box.current!.getBoundingClientRect(); return { ids, open, x: e.clientX - b.left, y: e.clientY - b.top }; };
  useEffect(() => setTip(undefined), [image, flat]);
  useEffect(() => {
    if (!tip?.open) return;
    const close = (e: Event) => { if (!(e instanceof KeyboardEvent) || e.key === "Escape") setTip(undefined); };
    const away = (e: Event) => { if (!box.current?.contains(e.target as Node)) close(e); };
    addEventListener("keydown", close);
    addEventListener("pointerdown", away);
    return () => { removeEventListener("keydown", close); removeEventListener("pointerdown", away); };
  }, [tip?.open]);

  function hover(e: PointerEvent) {
    if (!onPick || flat || tip?.open) return false;
    const found = under(box.current!, e.clientX, e.clientY);
    light(found.map((s) => s.el));
    setTip(found.length ? place(e, found.map((s) => s.id)) : undefined);
    return found.length > 0;
  }
  function click(e: MouseEvent) {
    if (!onPick || flat) return;
    const ids = under(box.current!, e.clientX, e.clientY).map((s) => s.id);
    if (ids.length > 1) return setTip(place(e, ids, true));
    setTip(undefined);
    onPick(ids[0]);
  }

  function lean(e: PointerEvent) {
    // Przy kropce plansza staje, żeby nie uciekała spod myszy.
    if (hover(e) || tip?.open) { rx.jump(rx.get()); rz.jump(rz.get()); return; }
    if (still || flat) return;
    const b = box.current!.getBoundingClientRect();
    rx.set(((e.clientY - b.top) / b.height - 0.5) * -9);
    rz.set(((e.clientX - b.left) / b.width - 0.5) * -10);
  }
  const rest = () => { rx.set(0); rz.set(0); if (!tip?.open) { light([]); setTip(undefined); } };
  // Po przybliżeniu plansza jest rysowana większa i zmniejszana do kadru. Inaczej karta rozciąga mały obraz.
  const k = view.z > 1.05 ? Math.ceil(view.z) : 1;
  const crisp = useRef<HTMLCanvasElement>(null);
  const [ready, setReady] = useState(false);
  useEffect(() => {
    let current = true;
    setReady(false);
    fetch(image).then((r) => r.blob()).then((b) => createImageBitmap(b, { premultiplyAlpha: "premultiply" })).then((small) => {
      const big = current && sharpen(small, matchMedia("(pointer: coarse)").matches ? 2 : 3);
      small.close();
      if (!big || !crisp.current) return;
      crisp.current.width = big.width; crisp.current.height = big.height;
      crisp.current.getContext("bitmaprenderer")!.transferFromImageBitmap(big);
      setReady(true);
    }).catch(() => {}); // zostaje zwykła mapka
    return () => { current = false; };
  }, [image]);
  const zoomed = ready && k > 1;
  const glide = { type: "spring", bounce: 0, duration: 0.8 } as const;
  const spring = { type: "spring", bounce: 0, duration: flat ? 0.35 : 0.9 } as const;

  return (
    <div ref={box} className="board" data-aim={(tip && !tip.open) || undefined} onPointerMove={lean} onPointerLeave={rest} onClick={click}>
      <motion.div className="tilt" initial={{ rotateX: 0, scale: still ? 1 : 0.86, opacity: 0 }}
        animate={{ rotateX: flat ? 0 : close ? 50 : 36, rotateZ: flat ? 0 : close ? -10 : 0, scale: flat ? 1 : view.z > 1.05 ? 1.12 : 1.14, opacity: 1 }} transition={spring}>
        <motion.div className="tilt" style={flat ? undefined : { rotateX: rx, rotateZ: rz }}>
          <motion.div className="zoom" style={{ width: `${k * 100}%`, height: `${k * 100}%` }} initial={false} animate={{ scale: view.z, x: `${view.x}%`, y: `${view.y}%` }} transition={glide}
            transformTemplate={({ x, y, scale }) => { const s = Number(scale ?? 1) / k; return `translate(${parseFloat(String(x ?? 0)) / k}%, ${parseFloat(String(y ?? 0)) / k}%) scale3d(${s}, ${s}, ${s})`; }}>
            {!flat && slab.map((n) => <motion.img key={n} className="slab" src={image} alt="" style={{ filter: `brightness(${n === 7 ? 0.12 : 0.34})` }} initial={false} animate={{ z: `${((-n * 0.4 * k) / view.z).toFixed(3)}cqw` }} transition={glide} />)}
            <img src={image} alt={alt} style={{ opacity: zoomed ? 0 : 1 }} />
            <canvas ref={crisp} className="crisp" aria-hidden="true" style={{ opacity: zoomed ? 1 : 0 }} />
            <svg viewBox="0 0 1024 1024" onClick={onClick}>{children}</svg>
            {!flat && flights.map((f) => <Throw key={f.id} f={f} z={view.z} k={k} />)}
          </motion.div>
        </motion.div>
      </motion.div>
      {tip && label && (
        <div className="spot-tip" data-open={tip.open || undefined} onClick={(e) => e.stopPropagation()}
          style={{ left: tip.x, top: tip.y, translate: `${tip.x > box.current!.clientWidth / 2 ? "calc(-100% - 14px)" : "14px"} ${tip.y > box.current!.clientHeight / 2 ? "-100%" : "0"}` }}>
          {tip.open ? tip.ids.map((id) => {
            const [name, note] = label(id);
            return <button key={id} onClick={() => { setTip(undefined); onPick?.(id); }}><b>{name}</b>{note && <small>{note}</small>}</button>;
          }) : <><b>{label(tip.ids[0])[0]}</b>{tip.ids.length > 1 && <small>i {tip.ids.length - 1} z tego miejsca</small>}</>}
        </div>
      )}
    </div>
  );
}
