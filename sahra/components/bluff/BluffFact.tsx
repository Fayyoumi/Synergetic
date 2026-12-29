/** The fact with its blank drawn as a line (or filled in with the real answer at the reveal). */
export function BluffFact({ text, answer, className = "" }: { text: string; answer?: string | null; className?: string }) {
  const [before, ...rest] = text.split("____");
  const after = rest.join("____");
  return (
    <span className={className}>
      {before}
      {answer ? (
        <span className="rounded-[10px] bg-chair px-2 text-ink">{answer}</span>
      ) : (
        <span className="inline-block w-[4ch] border-b-4 border-current align-baseline" aria-hidden="true" />
      )}
      {after}
    </span>
  );
}
