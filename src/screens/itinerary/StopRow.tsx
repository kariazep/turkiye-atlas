import type { Ref } from 'react';
import { StateCircle } from '../../components/map/MapMark';
import { markState } from '../../components/Mark';
import type { Stop } from '../../data/atlas/stops';
import { useJournal } from '../../lib/journal/react';
import { Link } from '../../lib/navigation';
import { strings } from '../../strings';
import { stopMeta } from './routeText';

// Bir yukarı ya da bir aşağı.
export type Step = -1 | 1;

export interface RouteStop extends Stop {
  // Durak numarası (1'den).
  readonly number: number;
  readonly isLast: boolean;
  // Önceki durağa uzaklık; ilk durakta null.
  readonly legKm: number | null;
  // Önceki duraktan başka bir ilde.
  readonly entersProvince: boolean;
}

interface StopRowProps {
  stop: RouteStop;
  // Yoksa rota yalnızca okunur; sıra düğmeleri çizilmez.
  onMove?: (step: Step) => void;
  // Taşınca odağın geri verileceği düğmeler.
  buttonRef: (step: Step) => Ref<HTMLButtonElement>;
}

// Durak satırı: solda durum daireli numara, ad ve ek bilgi (tek bağlantı); sağda sıra düğmeleri. Haritada seçili durak
// da budur.
export function StopRow({ stop, onMove, buttonRef }: StopRowProps) {
  const { journal } = useJournal();
  const { name, plate, number, isLast, legKm, entersProvince } = stop;
  const { type, record } = stop.found;
  const state = markState(journal, type, record.id);
  return (
    <li className="group flex items-stretch">
      <Link to={{ name: 'record', plate, type, id: record.id }} className={`flex min-h-touch min-w-0 flex-1 ${onMove ? 'pl-margin' : 'px-margin'} active:bg-paper-alt`}>
        <span className="flex min-w-0 flex-1 items-start gap-inline border-b border-divider py-3 group-last:border-b-0">
          <span className="shrink-0">
            <StateCircle state={state} size="min-h-pin min-w-pin">
              {number}
            </StateCircle>
          </span>
          <span className="flex min-w-0 flex-1 flex-col justify-center">
            <span className="font-serif text-item font-semibold text-ink wrap-anywhere">{name}</span>
            <span className="font-sans text-meta text-ink-muted">
              {stopMeta(stop, entersProvince, legKm)}
              {/* Gidilmiş durağı görende dolu daire anlatır. */}
              {state === 'visited' ? <span className="sr-only">{`${strings.separator}${strings.mapView.states.visited}`}</span> : null}
            </span>
          </span>
        </span>
      </Link>
      {onMove ? (
        <div className="flex shrink-0 pr-margin">
          <div className="flex items-center border-b border-divider pl-inline group-last:border-b-0">
            <MoveButton step={-1} label={strings.itinerary.moveUp(name)} disabled={number === 1} onMove={onMove} ref={buttonRef(-1)} />
            <MoveButton step={1} label={strings.itinerary.moveDown(name)} disabled={isLast} onMove={onMove} ref={buttonRef(1)} />
          </div>
        </div>
      ) : null}
    </li>
  );
}

interface MoveButtonProps {
  step: Step;
  label: string;
  disabled: boolean;
  onMove: (step: Step) => void;
  ref: Ref<HTMLButtonElement>;
}

function MoveButton({ step, label, disabled, onMove, ref }: MoveButtonProps) {
  return (
    <button
      ref={ref}
      type="button"
      aria-label={label}
      disabled={disabled}
      aria-disabled={disabled || undefined}
      onClick={() => onMove(step)}
      className="flex size-touch-min items-center justify-center rounded-full text-ink active:bg-paper-alt disabled:opacity-50"
    >
      <svg
        aria-hidden="true"
        width="22"
        height="22"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path d={step === -1 ? 'M6 15l6-6 6 6' : 'M6 9l6 6 6-6'} />
      </svg>
    </button>
  );
}
