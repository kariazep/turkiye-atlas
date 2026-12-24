import { useEffect, useRef, useState, type ChangeEvent } from 'react';
import { LabelLine } from '../../components/Screen';
import type { GpxError } from '../../lib/import/gpx';
import { defaultSelection, openGpxFile } from '../../lib/import/selection';
import { useImport } from '../../lib/importState';
import type { Journal } from '../../lib/journal/model';
import { useEditableJournal } from '../../lib/journal/react';
import { useNavigation } from '../../lib/navigation';
import { IMPORT_ROUTE } from '../../lib/route';
import { useAtlas } from '../../lib/useAtlas';
import { strings } from '../../strings';
import { ResultLink } from '../import/ResultLink';
import { OUTLINE_BUTTON } from '../itinerary/buttonClasses';

const text = strings.importPlaces;
const BODY = 'font-sans text-body text-ink';

// "İÇE AL": GPX dosyası seçme. Dosya yalnızca okunur; noktaları görmek, seçmek ve eklemek kendi ekranındadır
// (ImportScreen); son eklemenin sonucu bellekteyken ona dönüş de buradadır. Boş defterde de vardır; kaydetme kapalıyken
// düğmenin yerinde nedeni yazar. itinerary: Rotam'ın durakları.
export function ImportSection({ journal, itinerary }: { journal: Journal; itinerary: readonly string[] }) {
  const editable = useEditableJournal();
  const { added, open, clear } = useImport();
  const { navigate } = useNavigation();
  const source = useAtlas();
  const [status, setStatus] = useState<'idle' | 'reading' | GpxError>('idle');
  const inputRef = useRef<HTMLInputElement>(null);
  // Okunan dosya; ekrandan çıkınca sahipsiz kalır, sonucu başka ekranı değiştirmez.
  const waiting = useRef<File | null>(null);
  useEffect(
    () => () => {
      waiting.current = null;
    },
    [],
  );

  async function handleFile(event: ChangeEvent<HTMLInputElement>) {
    const input = event.currentTarget;
    const file = input.files?.[0];
    // Aynı dosya yeniden seçilebilsin.
    input.value = '';
    if (!file) {
      return;
    }
    waiting.current = file;
    // Önceki dosyanın listesi ve sonucu gider.
    clear();
    setStatus('reading');
    const opened = await openGpxFile(file, source);
    if (waiting.current !== file) {
      return;
    }
    waiting.current = null;
    if (opened.ok) {
      setStatus('idle');
      open(opened.file, defaultSelection(opened.file.points));
      navigate(IMPORT_ROUTE);
    } else {
      setStatus(opened.error);
    }
  }

  const reading = status === 'reading';
  const failed = !reading && status !== 'idle';
  return (
    <section className="flex flex-col gap-3 px-margin pt-6 pb-margin">
      <LabelLine heading>{text.section.label}</LabelLine>
      <p className={BODY}>{text.section.intro}</p>
      {editable ? (
        <>
          {/* accept bilerek yok: Android seçicisi MIME'a göre süzer, Drive gibi sağlayıcılar .gpx'i başka türle bildirebilir. */}
          <input
            ref={inputRef}
            type="file"
            hidden
            tabIndex={-1}
            aria-hidden="true"
            onChange={(event) => {
              void handleFile(event);
            }}
          />
          {/* Okurken disabled yazılmaz: disabled öğe, üstündeki odağı düşürürdü. */}
          <button
            type="button"
            aria-disabled={reading || undefined}
            onClick={() => {
              if (!reading) {
                inputRef.current?.click();
              }
            }}
            className={`${OUTLINE_BUTTON} ${reading ? 'opacity-50' : ''}`.trim()}
          >
            {text.section.choose}
          </button>
          {added ? <ResultLink journal={journal} itinerary={itinerary} added={added} /> : null}
          <p role="status" aria-live="polite" className={`font-sans text-body ${failed ? 'text-accent' : 'text-ink'}`}>
            {reading ? text.section.reading : failed ? text.errors[status] : ''}
          </p>
        </>
      ) : (
        <p className="font-sans text-body text-ink-muted">{text.section.blocked}</p>
      )}
    </section>
  );
}
