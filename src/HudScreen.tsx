import { useEffect, useRef } from "react";
import { hudColors } from "./data";

/** Ustawienia, od których zależy podgląd. */
export type HudLook = {
  color: number; scale: number; safeX: number; safeY: number;
  radar: { scale: number; zoom: number; alpha: number; rotate: boolean; centered: boolean; square: boolean; blur: boolean };
  loadout: boolean; numbers: boolean; fps: boolean;
  gun: { fov: number; x: number; y: number; z: number; left: boolean };
};

const W = 1920, H = 1080;
const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));

const images = new Map<string, Promise<HTMLImageElement>>();
function image(name: string) {
  let wait = images.get(name);
  if (!wait) {
    wait = new Promise((done, fail) => {
      const im = new Image();
      im.onload = () => done(im);
      im.onerror = () => { images.delete(name); fail(new Error(name)); };
      im.src = `/hud/${name}.webp`;
    });
    images.set(name, wait);
  }
  return wait;
}

/** Gra miesza radar z tłem w świetle liniowym, a resztę HUD-u zwyczajnie. */
const linear = Float32Array.from({ length: 256 }, (_, i) => (i / 255) ** 2.2);
const back = Uint8ClampedArray.from({ length: 4097 }, (_, i) => Math.round((i / 4096) ** (1 / 2.2) * 255));

const scratch = document.createElement("canvas").getContext("2d", { willReadFrequently: true })!;
function pixels(w: number, h: number, draw: (c: CanvasRenderingContext2D) => void) {
  if (scratch.canvas.width < w || scratch.canvas.height < h) { scratch.canvas.width = Math.max(w, scratch.canvas.width); scratch.canvas.height = Math.max(h, scratch.canvas.height); }
  scratch.clearRect(0, 0, w, h);
  draw(scratch);
  return scratch.getImageData(0, 0, w, h);
}

type Piece = { im: HTMLImageElement; y?: number; w: number; h: number };
/** Lewa połowa pliku to kolor na czarnym tle, prawa mówi, ile tła gry prześwituje. */
function halves({ im, y = 0, w, h }: Piece, s: number) {
  const dw = Math.round(w * s), dh = Math.round(h * s);
  const half = (x: number) => pixels(dw, dh, (c) => c.drawImage(im, x, y, w, h, 0, 0, dw, dh)).data;
  return { dw, dh, light: half(0), through: half(w) };
}

function lay(c: CanvasRenderingContext2D, piece: Piece, x: number, y: number, s: number) {
  const { dw, dh, light, through } = halves(piece, s);
  const at = c.getImageData(Math.round(x), Math.round(y), dw, dh), d = at.data;
  for (let i = 0; i < d.length; i += 4) {
    const k = through[i] / 255;
    d[i] = light[i] + k * d[i]; d[i + 1] = light[i + 1] + k * d[i + 1]; d[i + 2] = light[i + 2] + k * d[i + 2];
  }
  c.putImageData(at, Math.round(x), Math.round(y));
}

function layRadar(c: CanvasRenderingContext2D, piece: Piece, blurred: HTMLImageElement, x: number, y: number, s: number, { radar, color }: HudLook) {
  const { dw, dh, light, through } = halves(piece, s);
  const X = Math.round(x), Y = Math.round(y), at = c.getImageData(X, Y, dw, dh), d = at.data;
  const soft = radar.blur ? pixels(dw, dh, (q) => q.drawImage(blurred, -X, -Y)).data : d;
  const mid = 149.5 * s, r = 124.5 * s, dim = 1 - radar.alpha;
  for (let i = 0, p = 0; i < d.length; i += 4, p++) {
    const px = p % dw, py = (p / dw) | 0, top = Math.max(light[i], light[i + 1], light[i + 2]);
    // Na rozmytym tle gra dodaje mapkę jak światło, a zasłaniają je tylko jasne znaczniki.
    const seen = through[i] / 255, k = radar.blur ? 1 - (1 - seen) * clamp((top - 110) / 40, 0, 1) : seen;
    const inside = radar.square ? px > 5 * s && px < 294 * s && py > 5 * s && py < 294 * s : (px - mid) ** 2 + (py - mid) ** 2 < r * r;
    for (let n = i; n < i + 3; n++)
      d[n] = inside ? back[Math.min(4096, (linear[light[n]] + linear[soft[n]] * k * dim) * 4096) | 0] : light[n] + seen * d[n];
  }
  c.putImageData(at, X, Y);
  c.strokeStyle = (hudColors[color] ?? hudColors[0])[1];
  c.globalAlpha = 0.75;
  c.lineWidth = Math.max(1.4, 1.8 * s);
  c.beginPath();
  if (radar.square) c.rect(X + 5.5 * s, Y + 5.5 * s, 289 * s, 289 * s);
  else c.arc(X + mid, Y + mid, r, 0, Math.PI * 2);
  c.stroke();
  c.globalAlpha = 1;
}

/** Broń sfotografowana w 64 położeniach na rękę. Resztę dopełnia małe przesunięcie. */
const shotX = [-2.5, -1, 1, 2.5], shotY = [-2, -0.5, 1, 2], shotZ = [-2, -1, 0.5, 2];
function nearestGun({ x, y, z, left }: HudLook["gun"]) {
  // Wybór zawsze w tę stronę, z której broń dosuwa się do krawędzi ekranu, a nie od niej odsuwa.
  const g = { x: shotX.filter((v) => v <= x).pop() ?? shotX[0], y: shotY.find((v) => v >= y) ?? 2, z: shotZ.find((v) => v >= z) ?? 2 };
  return { ...g, name: `bron/${left ? 1 : 0}_${g.x}_${g.y}_${g.z}` };
}
function drawGun(c: CanvasRenderingContext2D, im: HTMLImageElement, { fov, x, y, z, left }: HudLook["gun"], g: { x: number; y: number; z: number }) {
  // Gra nie schodzi poniżej 60, choć przyjmuje mniejsze liczby. Zdjęcia są z 68.
  const wide = (f: number) => Math.tan((clamp(f, 60, 68) * Math.PI) / 360);
  const s = (wide(68) / wide(fov)) * (1 + (g.y - y) * 0.05), dx = (x - g.x) * (left ? -1 : 1), dz = z - g.z, lean = left ? 0.1 : -0.1;
  c.save();
  c.translate(W / 2, H / 2);
  c.scale(s, s);
  c.transform(1, lean * dz, 0.232 * dx, 1, 19.9 * dx, -12 * dz);
  c.drawImage(im, -W / 2, 400 - H / 2);
  c.restore();
}

async function paint(c: CanvasRenderingContext2D, look: HudLook, current: () => boolean) {
  const { scale: s, radar } = look, zoom = Math.round(clamp(radar.zoom, 0.25, 1) * 20) * 5, g = nearestGun(look.gun);
  const [view, gun, shade, hud, top, fps, map, blurred] = await Promise.all([
    image("tlo"), image(g.name), image("cien"), image(`kolor${look.color in hudColors ? look.color : 0}`), image(look.numbers ? "ile" : "awat"), image("fps"),
    image(radar.square ? "radar/kwadrat" : `radar/${radar.rotate ? 1 : 0}${radar.centered ? 1 : 0}_${zoom}`), image("rozmycie"),
  ]);
  if (!current()) return;
  // Gra nie pozwala zwęzić HUD-u bardziej niż do kwadratu.
  const left = (W - Math.max(H, W * clamp(look.safeX, 0, 1))) / 2, up = (H * (1 - clamp(look.safeY, 0, 1))) / 2, right = W - left, down = H - up;
  c.drawImage(view, 0, 0);
  drawGun(c, gun, look.gun, g);
  c.drawImage(shade, 0, H - shade.height, W, shade.height);
  const q = s * radar.scale, corner = 5 * s;
  layRadar(c, { im: map, w: 320, h: radar.square ? 300 : 285 }, blurred, left + corner * (1 - radar.scale), up + corner * (1 - radar.scale), q, look);
  let y = 0;
  const next = (w: number, h: number, px: number, py: number, on = true) => { if (on) lay(c, { im: hud, y, w, h }, px, py, s); y += h; };
  next(180, 75, left + 30 * s, down - 85 * s);
  next(760, 85, W / 2 - 370 * s, down - 90 * s);
  next(180, 205, right - 180 * s, down - 320 * s, look.loadout);
  next(220, 70, right - 220 * s, down - 80 * s);
  next(220, 40, left + (149.5 * radar.scale - 109.5) * s, up + (285 + 250 * (radar.scale - 1)) * s);
  if (look.numbers) lay(c, { im: top, w: 200, h: 90 }, W / 2 - 100 * s, up, s);
  else lay(c, { im: top, w: 660, h: 110 }, W / 2 - 330 * s, up, s);
  if (look.fps) lay(c, { im: fps, w: 285, h: 40 }, W - 290 * s, 12 * s, s);
}

/** Na co patrzy kamera podglądu. */
export type Focus = "all" | "radar" | "gun" | "top" | "corner" | "list";
/** Środek kadru w pikselach ekranu i zbliżenie. */
function frame(focus: Focus, { scale: s, radar, safeX, safeY, gun }: HudLook): [number, number, number] {
  const left = (W - Math.max(H, W * clamp(safeX, 0, 1))) / 2, up = (H * (1 - clamp(safeY, 0, 1))) / 2, d = 300 * s * radar.scale;
  switch (focus) {
    case "radar": return [left + d / 2, up + d / 2 + 14, H / (d + 80)];
    case "gun": return [W * (gun.left ? 0.32 : 0.68), H * 0.76, 1.55];
    case "top": return [W / 2, up + 60, 2.4];
    case "corner": return [W, 0, 3.4];
    case "list": return [W - left - 120 * s, H - up - 200 * s, 2.3];
    default: return [W / 2, H / 2, 1];
  }
}

/** Podgląd złożony z prawdziwych zrzutów CS2 w 1920x1080. Kamera podjeżdża do tego, co się zmienia, a klik powiększa całość. */
export default function HudScreen({ look, focus, onFail }: { look: HudLook; focus: Focus; onFail: () => void }) {
  const big = useRef<HTMLCanvasElement>(null), full = useRef<HTMLCanvasElement>(null), dialog = useRef<HTMLDialogElement>(null);
  const turn = useRef(0), key = JSON.stringify(look);
  useEffect(() => {
    const mine = ++turn.current;
    const wait = requestAnimationFrame(() => {
      const c = big.current!.getContext("2d", { willReadFrequently: true })!;
      paint(c, look, () => mine === turn.current).then(() => { if (mine === turn.current) big.current!.dataset.ready = key; }).catch(onFail);
    });
    return () => cancelAnimationFrame(wait);
  }, [key]);
  const [x, y, z] = frame(focus, look), slide = (at: number, size: number) => `${clamp(50 - (at / size) * z * 100, 100 - 100 * z, 0)}%`;
  function open() {
    full.current!.getContext("2d")!.drawImage(big.current!, 0, 0);
    dialog.current!.showModal();
  }
  return (
    <>
      <button className="stage-view" onClick={open} aria-label="Powiększ podgląd">
        <canvas ref={big} className="screen" width={W} height={H} style={{ transform: `translate(${slide(x, W)}, ${slide(y, H)}) scale(${z})` }} role="img" aria-label="Ekran z CS2 z radarem, HUD-em i bronią przy Twoich ustawieniach" />
      </button>
      <dialog ref={dialog} className="full-hud" onClick={() => dialog.current!.close()} aria-label="Podgląd HUD-u"><canvas ref={full} width={W} height={H} /></dialog>
    </>
  );
}
