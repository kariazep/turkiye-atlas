import type { ReactNode } from 'react';

// Kaydın altındaki eşleşme bölümü: serif başlık ve altında liste ya da metin.
export function MatchSection({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="mt-8">
      <h2 className="px-margin font-serif text-item font-semibold text-ink">{title}</h2>
      {children}
    </section>
  );
}
