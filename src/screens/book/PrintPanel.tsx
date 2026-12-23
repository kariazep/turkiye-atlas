import { useRef, useState } from 'react';
import type { printPage } from '../../lib/print/print';
import { strings } from '../../strings';
import { PRIMARY_BUTTON } from '../itinerary/buttonClasses';

const text = strings.book;

// "Yazdır ya da PDF kaydet", açıklaması ve sonucu; hiçbiri basılmaz. Sonuç yalnızca yazdırma ekranının açılıp
// açılmadığıdır.
export function PrintPanel({ jobName, print }: { jobName: string; print: typeof printPage }) {
  const [outcome, setOutcome] = useState<'opened' | 'failed' | null>(null);
  const [working, setWorking] = useState(false);
  // Aynı çizimin içinde gelen ikinci dokunuşu da durdurur.
  const busy = useRef(false);

  async function open() {
    if (busy.current) {
      return;
    }
    busy.current = true;
    setWorking(true);
    // Sonuç aynı olsa da yeniden yazılsın, ekran okuyucu yeniden okusun.
    setOutcome(null);
    try {
      await print(jobName);
      setOutcome('opened');
    } catch {
      setOutcome('failed');
    }
    busy.current = false;
    setWorking(false);
  }

  return (
    <div className="flex flex-col gap-3 px-margin pb-6 print:hidden">
      {/* disabled yazılmaz: disabled öğe, üstündeki odağı düşürürdü. */}
      <button type="button" aria-disabled={working || undefined} onClick={() => void open()} className={`${PRIMARY_BUTTON} ${working ? 'opacity-50' : ''}`.trim()}>
        {text.print}
      </button>
      <p className="font-sans text-body text-ink-muted">{text.hint}</p>
      <p role="status" aria-live="polite" className={`font-sans text-body ${outcome === 'failed' ? 'text-accent' : 'text-ink'}`}>
        {outcome === null ? '' : text[outcome]}
      </p>
    </div>
  );
}
