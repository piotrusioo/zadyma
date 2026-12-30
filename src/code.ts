import { api, type Smoke, type Tactic } from "./config";

/** Taktyka jako tekst na Discorda: spakowana paczka z jedną taktyką i jej własnymi granatami. */
const MARK = "ZADYMA1.";
const LIMIT = 1 << 20;

async function through(bytes: Uint8Array, stream: CompressionStream | DecompressionStream) {
  const reader = new Blob([bytes as BlobPart]).stream().pipeThrough(stream).getReader();
  const parts: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    // Mały kod może rozpakować się do gigabajtów.
    if ((size += value.length) > LIMIT) { reader.cancel().catch(() => {}); throw new Error("za duże"); }
    parts.push(value);
  }
  return new Uint8Array(await new Blob(parts as BlobPart[]).arrayBuffer());
}

export async function toCode(tactic: Tactic, mine: Smoke[]) {
  const smokes = mine.filter((s) => tactic.steps.some((x) => x.throw === s.id));
  const text = JSON.stringify({ format: "cs2-konfigurator", version: 1, name: "", tactics: [tactic], smokes });
  const bytes = await through(new TextEncoder().encode(text), new CompressionStream("deflate-raw"));
  return MARK + btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

/** Kod przychodzi od kogoś innego, więc sprawdza go to samo miejsce co plik paczki. */
export async function fromCode(text: string) {
  const code = text.match(/ZADYMA1\.([\w-]{10,60000})/)?.[1];
  if (!code) throw "To nie jest kod taktyki z Zadymy.";
  let json: string;
  try {
    const bytes = Uint8Array.from(atob(code.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));
    json = new TextDecoder().decode(await through(bytes, new DecompressionStream("deflate-raw")));
  } catch { throw "Ten kod jest ucięty albo uszkodzony. Skopiuj go jeszcze raz w całości."; }
  const pack = await api.readPack(json);
  if (!pack.tactics.length) throw "W tym kodzie nie ma taktyki.";
  return { tactic: pack.tactics[0], smokes: pack.smokes };
}
