import { useEffect, useState, type CSSProperties } from "react";
import { api, type Overview, type Smoke } from "./config";
import { useGameImage } from "./controls";

const quiet = () => {};
/** Radar mapy z wiązką, która zapala miejsca lądowania granatów, gdy je mija. */
export default function Sweep({ map, smokes }: { map: string; smokes: Smoke[] }) {
  const image = useGameImage(api.radar, map, quiet);
  const [o, setOverview] = useState<Overview>();
  useEffect(() => {
    let current = true;
    setOverview(undefined);
    api.overview(map).then((v) => current && setOverview(v)).catch(quiet);
    return () => { current = false; };
  }, [map]);
  if (!image) return null;
  return (
    <div className="sweep" aria-hidden="true">
      <img src={image} alt="" />
      <i className="ray" />
      {o && smokes.flatMap((s) => {
        if (!s.land || s.map !== map) return [];
        const x = (s.land[0] - o.x) / o.scale / 1024, y = (o.y - s.land[1]) / o.scale / 1024;
        const turn = (Math.atan2(x - 0.5, 0.5 - y) / (Math.PI * 2) + 1) % 1;
        return <b key={s.id} data-kind={s.kind ?? "smoke"} style={{ left: `${x * 100}%`, top: `${y * 100}%`, "--turn": turn } as CSSProperties} />;
      })}
    </div>
  );
}
