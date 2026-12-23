import { useId, useState, type MouseEvent, type ReactNode } from 'react';
import { useTapGuard } from '../../components/useTapGuard';
import type { NearbyRecord } from '../../data/atlas/nearby';
import { MAX_CLOSED, entryKey } from '../../lib/journal/model';
import { useEditableJournal, useJournal } from '../../lib/journal/react';
import { strings } from '../../strings';
import { OUTLINE_BUTTON } from '../itinerary/buttonClasses';

const text = strings.record.closedNote;
const now = () => Date.now();

// Yerin ya da mekânın kapandı notu, sayfanın sonunda: tek dokunuşla konur ve kalkar. children: altındaki bağlantı ("Hata
// bildir"). Atlasın zaten kapandı dediği kayıtta düğme yoktur.
export function ClosedNote({ found: { type, record }, children }: { found: Pick<NearbyRecord, 'type' | 'record'>; children?: ReactNode }) {
  const { journal, setClosed } = useJournal();
  const editable = useEditableJournal() && (record.userClosed === true || record.status !== 'kapandi');
  const noteId = useId();
  const isClosed = record.userClosed === true;
  const isFull = !isClosed && (journal.closed?.length ?? 0) >= MAX_CLOSED;
  // Yeni hâl yalnızca dokununca duyurulur; açılışta okunan sayfada zaten yazar.
  const [touched, setTouched] = useState(false);
  // Açıklama gelip gidince düğme ve bağlantı kayar: çift dokunuşun ikincisi onlara işlemesin.
  const isArmed = useTapGuard(isClosed, now, false);
  const guardTap = (event: MouseEvent) => {
    if (event.detail !== 0 && !isArmed()) {
      event.preventDefault();
      event.stopPropagation();
    }
  };
  return (
    <div onClickCapture={guardTap} className="flex flex-col items-start gap-3 empty:hidden">
      {isClosed ? <p className="font-sans text-body text-ink">{text.hint}</p> : null}
      {/* İki hâlde aynı düğmedir: odak yerinde kalır. */}
      {editable ? (
        <button
          type="button"
          disabled={isFull}
          aria-describedby={isFull ? noteId : undefined}
          onClick={() => {
            setTouched(true);
            setClosed(entryKey(type, record.id), !isClosed);
          }}
          className={`${OUTLINE_BUTTON} disabled:opacity-50`}
        >
          {isClosed ? text.unmark : text.mark}
        </button>
      ) : null}
      {editable && isFull ? (
        <p id={noteId} className="font-sans text-meta text-ink-muted">
          {text.limit(MAX_CLOSED)}
        </p>
      ) : null}
      {editable ? (
        <p aria-live="polite" className="sr-only">
          {touched ? (isClosed ? `${text.tag}. ${text.hint}` : text.unmarked) : ''}
        </p>
      ) : null}
      {children}
    </div>
  );
}
