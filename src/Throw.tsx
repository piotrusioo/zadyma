import { keyLabel, isDrawn } from "./data";
import type { Smoke, Values } from "./config";
import { isHard, walk } from "./training";

/** Rozkłada opis rzutu na to, co gracz naprawdę wciska. */
export function readThrow(s: Smoke) {
  const t = s.throw.toLowerCase();
  return {
    jump: /wysko/.test(t),
    crouch: /kucnij/.test(t),
    move: /bieg|krok/.test(t) ? "Idź prosto" : /podejdź/.test(t) ? "Idź powoli prosto" : undefined,
    slow: /podejdź/.test(t),
    together: /razem z w/.test(t),
    button: /obydwoma/.test(t) ? ("both" as const) : /prawym/.test(t) ? ("right" as const) : ("left" as const),
  };
}

const Mouse = ({ button }: { button: "left" | "right" | "both" }) => (
  <svg className="mouse-icon" viewBox="0 0 30 42" aria-hidden="true">
    <path d="M14 1.5V17H1.5v-3A12.5 12.5 0 0 1 14 1.5Z" data-on={button !== "right" || undefined} />
    <path d="M16 1.5V17h12.5v-3A12.5 12.5 0 0 0 16 1.5Z" data-on={button !== "left" || undefined} />
    <path d="M1.5 19h27v9a13.5 13.5 0 0 1-27 0Z" />
  </svg>
);

export default function Throw({ smoke, binds }: { smoke: Smoke; binds: Values }) {
  const { jump, crouch, move, slow, together, button } = readThrow(smoke);
  const way = walk(smoke);
  const key = (command: string, fallback: string) =>
    keyLabel(Object.keys(binds).find((k) => binds[k] === command && isDrawn(k) && !k.startsWith("M")) ?? fallback);
  const mouse = { left: "lewy przycisk", right: "prawy przycisk", both: "oba przyciski" }[button];
  const space = <kbd>{key("+jump", "SPACE")}</kbd>;

  return (
    <div className="throw">
      <strong>{isHard(smoke) ? (together ? "Trudny: W i jumpthrow naraz" : jump ? "Trudny: jumpthrow w ruchu" : "Trudny: rzut w ruchu") : jump ? "Jumpthrow" : "Bez skoku"}</strong>
      <ol>
        {way && <li><i className="place">1</i> Stań tutaj i wyceluj</li>}
        {crouch && <li><kbd>{key("+duck", "CTRL")}</kbd> Kucnij</li>}
        <li><Mouse button={button} /> Przytrzymaj {mouse}</li>
        {move && <li>{slow && <kbd>{key("+sprint", "SHIFT")}</kbd>}<kbd>{key("+forward", "W")}</kbd> {way ? `${move}, około ${way.meters} m. Nie ruszaj myszką` : "Rusz i niemal od razu:"}</li>}
        {way && <li><i className="place">2</i> Tutaj, bez zatrzymania:</li>}
        {together ? <li><kbd>{key("+forward", "W")}</kbd> i {space} naraz, i w tej samej chwili puść mysz</li> : jump ? <li>{space} Skocz i w tej samej chwili puść mysz</li> : <li><Mouse button={button} /> Puść mysz</li>}
      </ol>
    </div>
  );
}
