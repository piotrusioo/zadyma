import { useEffect, useRef, useState, type PointerEvent } from "react";
import { AnimatePresence, motion, useReducedMotion, useSpring } from "motion/react";
import { shine } from "./Smoke";

export type Row = { name: string; count: number; price: number | null; past: [number, number, number] | null; icon: string | null; color: string | null };
const money = new Intl.NumberFormat("pl", { style: "currency", currency: "PLN" });
const whole = new Intl.NumberFormat("pl", { style: "currency", currency: "PLN", maximumFractionDigits: 0 });
export const cost = (r: Row) => (r.price === null ? "brak ceny" : money.format(r.price));
export const tone = (r: Row) => `#${r.color ?? "b0c3d9"}`;

/** „★ Kukri Knife | Slaughter (Minimal Wear)” na broń, wzór i zużycie. */
export function parts(name: string) {
  const wear = name.match(/ \((Factory New|Minimal Wear|Field-Tested|Well-Worn|Battle-Scarred)\)$/);
  const rest = wear ? name.slice(0, wear.index) : name, cut = rest.indexOf(" | ");
  return cut < 0 ? { kind: "", title: rest, wear: wear?.[1] } : { kind: rest.slice(0, cut), title: rest.slice(cut + 3), wear: wear?.[1] };
}

export function Skin({ row, size }: { row: Row; size: number }) {
  const [gone, setGone] = useState(false);
  const link = (n: number) => `https://community.akamai.steamstatic.com/economy/image/${row.icon}/${n}fx${n}f`;
  // Duży obraz chwilę się ładuje, więc najpierw widać mały, który jest już w pamięci.
  const [sharp, setSharp] = useState(size <= 256);
  useEffect(() => {
    if (sharp || !row.icon) return;
    const big = new Image();
    big.referrerPolicy = "no-referrer";
    big.onload = () => setSharp(true);
    big.src = link(size);
    return () => { big.onload = null; };
  }, [row.icon]);
  // Bez internetu albo obrazu zostaje pierwsza litera.
  if (!row.icon || gone) return <span className="no-skin" aria-hidden="true">{parts(row.name).title[0]}</span>;
  return <img src={link(sharp ? size : 256)} alt="" loading="lazy" draggable={false} referrerPolicy="no-referrer" onError={() => setGone(true)} />;
}

/** Główna gablota: skin w świetle w kolorze swojej rzadkości, obraca się za myszą. */
export function Showcase({ row }: { row: Row }) {
  const still = useReducedMotion();
  const box = useRef<HTMLDivElement>(null);
  const rx = useSpring(0, { stiffness: 80, damping: 14 }), ry = useSpring(0, { stiffness: 80, damping: 14 });
  const { kind, title, wear } = parts(row.name);
  const colour = tone(row);
  useEffect(() => { shine(colour); }, [colour]);
  useEffect(() => () => shine(), []);

  function lean(e: PointerEvent) {
    if (still) return;
    const b = box.current!.getBoundingClientRect();
    ry.set(((e.clientX - b.left) / b.width - 0.5) * 34);
    rx.set(((e.clientY - b.top) / b.height - 0.5) * -22);
  }
  return (
    <div ref={box} className="showcase" style={{ ["--c" as string]: colour }} onPointerMove={lean} onPointerLeave={() => { rx.set(0); ry.set(0); }}>
      <i className="beam" /><i className="floor" />
      <AnimatePresence mode="popLayout" initial={false}>
        <motion.div key={row.name} className="on-show" initial={{ opacity: 0, y: 60, scale: 0.7, rotate: -8 }} animate={{ opacity: 1, y: 0, scale: 1, rotate: 0 }} exit={{ opacity: 0, y: -50, scale: 0.8 }} transition={{ type: "spring", bounce: 0.32, duration: 0.8 }}>
          <motion.div className="turn" style={{ rotateX: rx, rotateY: ry }}><Skin row={row} size={512} /></motion.div>
        </motion.div>
      </AnimatePresence>
      <div className="plate" key={`${row.name}-`}>
        {kind && <span>{kind}</span>}
        <h3>{title}</h3>
        <p><b>{cost(row)}</b>{row.count > 1 && ` za sztukę, masz ${row.count}`}{wear && <small>{wear}</small>}</p>
      </div>
    </div>
  );
}

export function Cases({ rows, chosen, onPick }: { rows: Row[]; chosen?: string; onPick: (name: string) => void }) {
  return (
    <ul className="cases">
      {rows.map((r) => {
        const { kind, title, wear } = parts(r.name);
        return (
          <li key={r.name} style={{ ["--c" as string]: tone(r) }}>
            <button aria-pressed={r.name === chosen} title={r.name} onClick={() => onPick(r.name)}>
              <span className="glass"><Skin row={r} size={256} />{r.count > 1 && <i>{r.count}×</i>}</span>
              <small>{[kind, wear].filter(Boolean).join(", ") || "\u00a0"}</small>
              <b>{title}</b>
              <span className="price">{r.price === null ? "brak ceny" : money.format(r.price * r.count)}</span>
            </button>
          </li>
        );
      })}
    </ul>
  );
}

/** `at` to dzień, gdy odstępy mają pokazywać czas. */
export type Point = { label: string; value: number; at?: number };
/** Wykres jednej linii. Wartości z podpisami są też w tabeli dla czytników ekranu. */
export function Chart({ points, caption }: { points: Point[]; caption: string }) {
  const [here, setHere] = useState<number>();
  const W = 470, H = 200, side = 44, top = 36, foot = 34;
  const values = points.map((p) => p.value), lo = Math.min(...values), hi = Math.max(...values);
  const pad = Math.max((hi - lo) * 0.3, hi * 0.01, 1), from = lo - pad, span = hi + pad - from;
  const first = points[0].at ?? 0, length = (points[points.length - 1].at ?? points.length - 1) - first || 1;
  const x = (i: number) => side + (((points[i].at ?? i) - first) / length) * (W - side * 2), y = (v: number) => top + (1 - (v - from) / span) * (H - top - foot);
  const line = points.map((p, i) => `${i ? "L" : "M"}${x(i).toFixed(1)} ${y(p.value).toFixed(1)}`).join("");
  // Podpis dołka idzie pod punkt, żeby nie leżał na linii.
  const dip = (i: number) => i > 0 && i < points.length - 1 && values[i] < values[i - 1] && values[i] < values[i + 1];
  const few = points.length <= 4 && !points[0].at;
  const shown = here ?? points.length - 1;
  function find(e: PointerEvent<SVGSVGElement>) {
    const b = e.currentTarget.getBoundingClientRect(), at = ((e.clientX - b.left) / b.width) * W;
    setHere(points.reduce((best, _, i) => (Math.abs(x(i) - at) < Math.abs(x(best) - at) ? i : best), 0));
  }
  return (
    <figure className="chart">
      <svg viewBox={`0 0 ${W} ${H}`} onPointerMove={find} onPointerLeave={() => setHere(undefined)} aria-hidden="true">
        <defs><linearGradient id="under" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#f0a73c" stopOpacity="0.3" /><stop offset="1" stopColor="#f0a73c" stopOpacity="0" /></linearGradient></defs>
        <motion.path key={`a${line}`} d={`${line}L${x(points.length - 1)} ${H - foot}L${x(0)} ${H - foot}Z`} fill="url(#under)" initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.7, duration: 0.6 }} />
        <line className="base" x1={side} x2={W - side} y1={H - foot} y2={H - foot} />
        {here !== undefined && <line className="cross" x1={x(here)} x2={x(here)} y1={top - 10} y2={H - foot} />}
        <motion.path key={`l${line}`} className="trend" d={line} initial={{ pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ duration: 1.1, ease: "easeInOut" }} />
        {points.map((p, i) => (few || i === shown) && <circle key={i} cx={x(i)} cy={y(p.value)} r={i === shown ? 6 : 4.5} />)}
        {points.map((p, i) => (few || i === shown) && <text key={i} className="value" x={x(i)} y={y(p.value) + (dip(i) ? 24 : -14)} data-on={i === shown || undefined}>{whole.format(p.value)}</text>)}
        {points.map((p, i) => (few || i === 0 || i === points.length - 1) && <text key={i} className="when" x={x(i)} y={H - 10}>{p.label}</text>)}
        {!few && here !== undefined && here > 0 && here < points.length - 1 && <text className="when" x={x(here)} y={H - 10}>{points[here].label}</text>}
      </svg>
      <table className="for-readers"><caption>{caption}</caption><tbody>{points.map((p, i) => <tr key={i}><th>{p.label}</th><td>{whole.format(p.value)}</td></tr>)}</tbody></table>
    </figure>
  );
}
