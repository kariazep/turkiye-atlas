import type { ReactNode } from 'react';

// Sayaçların kabı: sığan hücreler yan yana, sığmayan alt satırda (theme.css, --grid-template-columns-counters). Yazı
// boyu etiketinkidir; en küçük hücre genişliği ona göre çözülür. Dikey dolguyu (className) çağıran verir.
export function CounterGrid({ label, className, children }: { label: string; className: string; children: ReactNode }) {
  return (
    <dl aria-label={label} className={`grid grid-cols-counters gap-1 px-margin font-sans text-meta ${className}`}>
      {children}
    </dl>
  );
}

// Sayaç: üstte sayı, altında adı. CounterGrid'in içinde durur.
export function Counter({ value, label }: { value: number; label: string }) {
  return (
    <div className="flex flex-col">
      <dt className="order-2 font-sans text-meta text-ink-muted">{label}</dt>
      <dd className="order-1 font-serif text-item font-semibold tabular-nums text-ink">{value}</dd>
    </div>
  );
}
