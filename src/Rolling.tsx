/** Kwota, której cyfry kręcą się jak w liczniku. W tekście strony od razu jest właściwa liczba. */
export default function Rolling({ text }: { text: string }) {
  const chars = [...text];
  return (
    <span className="rolling">
      {chars.map((c, i) => {
        const fromEnd = chars.length - i;
        return /\d/.test(c) ? <span key={fromEnd} className="digit" style={{ ["--n" as string]: c, ["--i" as string]: i }}>{c}</span> : <span key={`${fromEnd}${c}`}>{c}</span>;
      })}
    </span>
  );
}
