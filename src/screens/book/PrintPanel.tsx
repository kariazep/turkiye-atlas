import { useRef, useState } from 'react';
import { Switch } from '../../components/Switch';
import type { Book, BookOptions } from '../../lib/book/book';
import type { printPage } from '../../lib/print/print';
import { strings } from '../../strings';
import { PRIMARY_BUTTON } from '../itinerary/buttonClasses';

const text = strings.book;

interface PrintPanelProps {
  book: Pick<Book, 'noteCount' | 'companionCount' | 'hasNarrative'>;
  options: BookOptions;
  onOptions: (patch: Partial<BookOptions>) => void;
  jobName: string;
  print: typeof printPage;
}

// Neyin basılacağını seçen anahtarlar, "Yazdır ya da PDF kaydet", açıklaması ve sonucu; hiçbiri basılmaz. Sonuç yalnızca
// yazdırma ekranının açılıp açılmadığıdır.
export function PrintPanel({ book: { noteCount, companionCount, hasNarrative }, options, onOptions, jobName, print }: PrintPanelProps) {
  const { notes, companions, narrative } = options;
  const [outcome, setOutcome] = useState<'opened' | 'failed' | null>(null);
  const [working, setWorking] = useState(false);
  // Aynı çizimin içinde gelen ikinci dokunuşu da durdurur.
  const busy = useRef(false);

  function change(patch: Partial<BookOptions>) {
    // Sonuç önceki içeriğindi.
    setOutcome(null);
    onOptions(patch);
  }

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
      {/* Kitapta karşılığı olmayan bilginin anahtarı da yoktur; hiçbiri yoksa çizgileri de çizilmez. */}
      {noteCount > 0 || companionCount > 0 || hasNarrative ? (
        <div className="-mx-margin mb-1 divide-y divide-divider border-y border-divider">
          {noteCount > 0 ? (
            <Switch
              label={text.notes}
              description={notes ? text.notesOn(noteCount) : text.notesOff}
              checked={notes}
              onChange={(checked) => change({ notes: checked })}
            />
          ) : null}
          {companionCount > 0 ? (
            <Switch
              label={text.companions}
              description={companions ? text.companionsOn(companionCount) : text.companionsOff}
              checked={companions}
              onChange={(checked) => change({ companions: checked })}
            />
          ) : null}
          {hasNarrative ? (
            <Switch
              label={text.narrative}
              description={narrative ? text.narrativeOn : text.narrativeOff}
              checked={narrative}
              onChange={(checked) => change({ narrative: checked })}
            />
          ) : null}
        </div>
      ) : null}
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
