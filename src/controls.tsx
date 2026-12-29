import { useEffect, useState } from "react";

export const on = (v?: string) => v === "1" || v === "true" || v === "2";

type SliderProps = { label: string; value: number; min?: number; max: number; step?: number; show?: (v: number) => string; onChange: (v: string) => void };
export const Slider = ({ label, value, min = 0, max, step = 1, show = String, onChange }: SliderProps) => (
  <label className="slider">
    <span>{label}</span>
    <input type="range" min={min} max={max} step={step} value={value} onChange={(e) => onChange(e.target.value)} />
    <output>{show(value)}</output>
  </label>
);

export const Toggle = ({ label, checked, onChange }: { label: string; checked: boolean; onChange: (on: boolean) => void }) => (
  <label className="toggle">
    <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} />
    {label}
  </label>
);

export const Star = () => (
  <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m12 2.6 2.9 6 6.6.9-4.8 4.6 1.2 6.5L12 17.4l-5.9 3.2 1.2-6.5L2.5 9.5l6.6-.9Z" /></svg>
);

/** Obrazek z plików gry jako adres do użycia w CSS lub SVG. Pusty, dopóki się nie wczyta. */
export function useGameImage(load: (name: string) => Promise<ArrayBuffer>, name: string, notify: (text: string, bad?: boolean) => void) {
  const [url, setUrl] = useState("");
  useEffect(() => {
    let made = "", current = true;
    setUrl("");
    load(name)
      .then((png) => { if (current) setUrl((made = URL.createObjectURL(new Blob([png], { type: "image/png" })))); })
      .catch((e) => current && notify(String(e), true));
    return () => { current = false; URL.revokeObjectURL(made); };
  }, [load, name, notify]);
  return url;
}
