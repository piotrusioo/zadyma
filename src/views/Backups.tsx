import { useEffect, useState } from "react";
import { api, type Backup, type Editor } from "../config";

const date = new Intl.DateTimeFormat("pl", { dateStyle: "long", timeStyle: "short" });

export default function Backups({ config, setConfig, notify }: Editor) {
  const [list, setList] = useState<Backup[]>();
  const [asking, setAsking] = useState<string>();
  useEffect(() => { api.backups().then(setList).catch((e) => notify(String(e), true)); }, [config, notify]);

  async function restore(id: string) {
    setAsking(undefined);
    try {
      setConfig(await api.restore(config.account.id, id));
      notify("Przywrócone. Zadziała po uruchomieniu CS2.");
    } catch (e) { notify(String(e), true); }
  }

  return (
    <>
      <header><h2>Kopie</h2></header>
      <p className="hint">Przed każdym zapisem aplikacja robi kopię plików. Możesz wrócić do dowolnej.</p>
      {list?.length === 0 && <p>Nie ma jeszcze kopii. Pierwsza powstanie przy pierwszym zapisie.</p>}
      <ul className="backups">
        {list?.map((b) => (
          <li key={b.id}>
            <span>Stan sprzed zapisu, {date.format(b.time * 1000)}</span>
            {asking === b.id ? (
              <span className="row"><button className="main" onClick={() => restore(b.id)}>Tak, przywróć</button><button className="quiet" onClick={() => setAsking(undefined)}>Anuluj</button></span>
            ) : <button className="quiet" onClick={() => setAsking(b.id)}>Przywróć</button>}
          </li>
        ))}
      </ul>
    </>
  );
}
