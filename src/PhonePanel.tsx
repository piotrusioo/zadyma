import { useEffect, useState } from "react";
import { motion } from "motion/react";
import { encode } from "uqr";
import { api, type Editor, type Phone } from "./config";

/** Kod QR rysowany tutaj, więc adres i klucz nie wychodzą z komputera. */
function Code({ text }: { text: string }) {
  const { data, size } = encode(text, { ecc: "M", border: 1 });
  const d = data.flatMap((row, y) => row.map((on, x) => (on ? `M${x} ${y}h1v1h-1z` : ""))).join("");
  return <svg viewBox={`0 0 ${size} ${size}`} role="img" aria-label="Kod QR dla telefonu" shapeRendering="crispEdges"><path d={d} fill="#0a1a1e" /></svg>;
}

export default function PhonePanel({ notify }: Pick<Editor, "notify">) {
  const [phone, setPhone] = useState<Phone>();
  const [busy, setBusy] = useState(false);
  const [pick, setPick] = useState(0);
  useEffect(() => {
    const look = () => api.phone().then(setPhone).catch(() => {});
    look();
    const t = setInterval(look, 2000);
    return () => clearInterval(t);
  }, []);

  async function turn(on: boolean) {
    setBusy(true);
    try { setPhone(await api.switchPhone(on)); } catch (e) { notify(String(e), true); } finally { setBusy(false); }
  }

  if (!phone) return null;
  const link = phone.links[pick] ?? phone.links[0];
  return (
    <motion.section className="phone-panel" initial={{ opacity: 0, y: -16 }} animate={{ opacity: 1, y: 0 }} transition={{ type: "spring", bounce: 0.2, duration: 0.5 }}>
      {link ? (
        <>
          <motion.div className="qr" key={link.url} initial={{ scale: 0.6, rotate: -8, opacity: 0 }} animate={{ scale: 1, rotate: 0, opacity: 1 }} transition={{ type: "spring", bounce: 0.4, duration: 0.7 }}><Code text={link.url} /></motion.div>
          <div>
            <h3>{phone.connected ? "Telefon połączony" : "Zeskanuj aparatem telefonu"}</h3>
            {phone.links.length > 1 && (
              <>
                <p>Komputer jest w dwóch sieciach. Jeśli kod nie otwiera strony, wybierz drugą i zeskanuj jeszcze raz.</p>
                <div className="sides nets" role="group" aria-label="Sieć">
                  {phone.links.map((l, i) => <button key={l.url} aria-pressed={l === link} onClick={() => setPick(i)}>{l.wifi ? "Wi-Fi" : "Kabel"}</button>)}
                </div>
              </>
            )}
            <ol>
              <li>{phone.links.length > 1 ? (link.wifi ? "Połącz telefon z tym samym Wi-Fi co komputer." : "Połącz telefon z Wi-Fi routera, do którego idzie kabel.") : "Połącz telefon z Wi-Fi tego samego routera co komputer."}</li>
              <li>Gdy Windows zapyta o zaporę, wybierz „Zezwalaj”.</li>
              <li>Oprzyj telefon obok monitora i graj. Mapa i strona zmienią się same.</li>
            </ol>
            <div className="row">
              <span className="linked" data-on={phone.connected || undefined} role="status">{phone.connected ? "Działa" : "Czekam na telefon"}</span>
              <button className="quiet" disabled={busy} onClick={() => turn(false)}>Wyłącz</button>
            </div>
            {!phone.connected && (
              <details>
                <summary>Telefon się nie łączy?</summary>
                <p>Otwórz w Windows: Ustawienia, Sieć i internet, Właściwości swojej sieci i wybierz „Sieć prywatna”. Rób to tylko w domu. Na telefonie wyłącz VPN i sieć dla gości. Po zmianie Wi-Fi kod też się zmienia, więc zeskanuj go jeszcze raz.</p>
              </details>
            )}
            <p className="hint">Nie pokazuj tego kodu na streamie. Po wyłączeniu przestaje działać.</p>
          </div>
        </>
      ) : phone.on ? (
        <div>
          <h3>Czekam na sieć</h3>
          <p>Komputer nie jest teraz w sieci domowej. Podłącz kabel albo Wi-Fi, a kod pojawi się tu sam.</p>
          <div className="row" style={{ marginTop: 14 }}><button className="quiet" disabled={busy} onClick={() => turn(false)}>Wyłącz</button></div>
        </div>
      ) : (
        <div>
          <h3>Granaty na telefonie, obok monitora</h3>
          <p>Telefon sam pokaże Twoje granaty na mapę i stronę, na której grasz. Nic nie instalujesz, wystarczy zeskanować kod.</p>
          <p className="hint">Dane idą tylko przez Twoją sieć domową. Telefon może czytać granaty, trzy klawisze ruchu i Twoją rundę, a niczego nie zmieni.</p>
          <div className="row" style={{ marginTop: 14 }}><button className="main" disabled={busy} onClick={() => turn(true)}>{busy ? "Włączam…" : "Włącz"}</button></div>
        </div>
      )}
    </motion.section>
  );
}
