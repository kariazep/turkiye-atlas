import type { ReactNode } from 'react';

// Küçük, dokunulmayan etiket (öncelik, "Asırlık", rozet, durum, güncellik): ince çizgili, tam yuvarlak.
export function Tag({ children, tone = 'ink' }: { children: ReactNode; tone?: 'ink' | 'accent' }) {
  return (
    <span
      className={`inline-flex items-center rounded-full border px-2.5 py-0.5 font-sans text-label font-semibold ${
        tone === 'accent' ? 'border-accent text-accent' : 'border-divider text-ink'
      }`}
    >
      {children}
    </span>
  );
}
