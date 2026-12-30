import { useRef, useState } from "react";
import type { Smoke } from "./config";
import { walk } from "./training";

function Photo({ src, title, aim }: { src: string; title: string; aim?: boolean }) {
  const [missing, setMissing] = useState(false);
  const big = useRef<HTMLDialogElement>(null);
  if (missing) return null;
  // Celownik z gry ma na zdjęciu kilka pikseli, więc lupa powiększa to, co jest w kółku.
  const image = (alt: string) => (
    <span className="shot" data-aim={aim || undefined}><img src={src} alt={alt} width={960} height={768} onError={() => setMissing(true)} />{aim && <i className="loupe" style={{ backgroundImage: `url("${src}")` }} />}</span>
  );
  return (
    <figure>
      <figcaption>{title}</figcaption>
      <button className="photo" onClick={() => big.current?.showModal()} aria-label={`Powiększ: ${title}`}>{image("")}</button>
      <dialog ref={big} onClick={() => big.current?.close()} aria-label={title}>{image(title)}</dialog>
    </figure>
  );
}

/** Zdjęcia z gry: gracz na miejscu rzutu i widok z jego oczu. Rzut w ruchu ma też widok z chwili puszczenia. */
export default function Photos({ smoke }: { smoke: Smoke }) {
  const id = smoke.id, way = walk(smoke);
  return (
    <div className="photos">
      <Photo src={`/zdjecia/${id}_gracz.webp`} title={way ? "1. Gdzie stoisz" : "Gdzie stoisz"} />
      <Photo src={`/zdjecia/${id}_cel.webp`} title={way ? "1. W co celujesz" : "W co celujesz"} aim />
      {way && <Photo src={`/zdjecia/${id}_rzut.webp`} title="2. Co widzisz, gdy rzucasz" aim />}
    </div>
  );
}
