import { useJournal } from '../lib/journal/react';
import { entryKey, isVisited, isWished, type Journal } from '../lib/journal/model';
import type { RecordType } from '../lib/route';
import { strings } from '../strings';
import { useMarkSheet, usePressedMark } from './markSheetContext';

// Kaydın defterdeki durumu: işaretsiz, istek listesinde ya da gidilmiş (yenmiş).
export type MarkState = 'none' | 'wished' | 'visited';

export function markState(journal: Journal, type: RecordType, id: string): MarkState {
  if (isVisited(journal, type, id)) {
    return 'visited';
  }
  return isWished(journal, type, id) ? 'wished' : 'none';
}

// Durum dairesinin görünümü: 44×44, tam yuvarlak, 1,5 piksel kenar.
// Boş: mürekkep kenar. İstek: vurgu kenar, ortada 7 piksel nokta. Gidilmiş: vurgu zemin, beyaz onay simgesi.
const CIRCLE_BASE = 'flex size-touch-min shrink-0 items-center justify-center rounded-full border-[1.5px]';
const CIRCLE_CLASS: Readonly<Record<MarkState, string>> = {
  none: `${CIRCLE_BASE} border-ink bg-transparent text-ink`,
  wished: `${CIRCLE_BASE} border-accent bg-transparent text-accent`,
  visited: `${CIRCLE_BASE} border-accent bg-accent text-on-accent`,
};

function CheckIcon() {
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

function CircleContent({ state }: { state: MarkState }) {
  if (state === 'visited') {
    return <CheckIcon />;
  }
  return state === 'wished' ? <span aria-hidden="true" className="size-[7px] rounded-full bg-accent" /> : null;
}

// Dolu dairenin sınıfı ve hareketinin bitişi; kayıt az önce ilk kez gidildiyse mühür gibi basılır.
function useVisitedProps(type: RecordType, id: string): { className: string; onAnimationEnd?: () => void } {
  const pressed = usePressedMark();
  return pressed?.key === entryKey(type, id)
    ? { className: `${CIRCLE_CLASS.visited} animate-stamp-press`, onAnimationEnd: pressed.onEnd }
    : { className: CIRCLE_CLASS.visited };
}

// Düğme olmayan dolu daire (kayıt ayrıntısında gidilmiş kaydın başlığı).
export function VisitedCircle({ type, id }: { type: RecordType; id: string }) {
  return (
    <span aria-hidden="true" {...useVisitedProps(type, id)}>
      <CircleContent state="visited" />
    </span>
  );
}

function circleLabel(state: MarkState, name: string, type: RecordType): string {
  switch (state) {
    case 'none':
      return strings.mark.markLabel(name);
    case 'wished':
      return strings.mark.wishedLabel(name);
    case 'visited':
      return strings.mark.markedLabel(name, type);
  }
}

// Liste satırının sağındaki durum dairesi. Kendisi bir şey kaydetmez; dokunmak her durumda işaret sayfasını açar.
export function MarkButton({ type, id, name }: { type: RecordType; id: string; name: string }) {
  const { status, journal } = useJournal();
  const { openRecord } = useMarkSheet();
  const visitedProps = useVisitedProps(type, id);
  const state = markState(journal, type, id);
  return (
    <button
      type="button"
      aria-haspopup="dialog"
      aria-label={circleLabel(state, name, type)}
      disabled={status !== 'ready'}
      onClick={() => openRecord(type, id)}
      {...(state === 'visited' ? visitedProps : { className: `${CIRCLE_CLASS[state]} active:bg-paper-alt` })}
    >
      <CircleContent state={state} />
    </button>
  );
}
