import { useJournal } from '../lib/journal/react';
import { getMark } from '../lib/journal/model';
import { useNavigation } from '../lib/navigation';
import type { RecordType, Route } from '../lib/route';
import { strings } from '../strings';

// İşaret dairesinin görünümü: 44×44, tam yuvarlak, 1,5 piksel kenar.
// İşaretsiz: mürekkep kenar, boş. İşaretli: vurgu zemin ve kenar, beyaz onay simgesi.
export function markCircleClass(marked: boolean): string {
  const base = 'flex size-touch-min shrink-0 items-center justify-center rounded-full border-[1.5px]';
  return marked ? `${base} border-accent bg-accent text-on-accent` : `${base} border-ink bg-transparent text-ink`;
}

export function CheckIcon() {
  return (
    <svg
      aria-hidden="true"
      width="22"
      height="22"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.4"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M5 12.5l4.5 4.5L19 7.5" />
    </svg>
  );
}

// Düğme olmayan daire (ayrıntı ekranındaki işaretli satır).
export function MarkCircle({ marked }: { marked: boolean }) {
  return (
    <span aria-hidden="true" className={markCircleClass(marked)}>
      {marked ? <CheckIcon /> : null}
    </span>
  );
}

interface MarkButtonProps {
  type: RecordType;
  id: string;
  name: string;
  // İşaretli kayıtta dokununca açılacak ayrıntı.
  to: Route;
}

// Liste satırının sağındaki işaret düğmesi. İşaretsizken dokunmak bugünün tarihiyle işaretler;
// işaretliyken işareti kaldırmaz, ayrıntıyı açar (tarih, not ve kaldırma oradadır).
export function MarkButton({ type, id, name, to }: MarkButtonProps) {
  const journal = useJournal();
  const { navigate } = useNavigation();
  const marked = getMark(journal.journal, type, id) !== undefined;
  const onClick = () => {
    if (marked) {
      navigate(to);
    } else {
      journal.mark(type, id);
    }
  };
  return (
    <button
      type="button"
      aria-pressed={marked}
      aria-label={marked ? strings.mark.markedLabel(name, type) : strings.mark.markLabel(name, type)}
      disabled={journal.status !== 'ready'}
      onClick={onClick}
      className={marked ? markCircleClass(true) : `${markCircleClass(false)} active:bg-paper-alt`}
    >
      {marked ? <CheckIcon /> : null}
    </button>
  );
}
