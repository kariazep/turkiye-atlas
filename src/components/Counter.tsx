// Sayaç: üstte sayı, altında adı. <dl> içinde durur; sütunları çağıran verir.
export function Counter({ value, label }: { value: number; label: string }) {
  return (
    <div className="flex flex-col">
      <dt className="order-2 font-sans text-meta text-ink-muted">{label}</dt>
      <dd className="order-1 font-serif text-item font-semibold tabular-nums text-ink">{value}</dd>
    </div>
  );
}
