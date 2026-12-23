import type { ReactNode } from 'react';
import type { AtlasRecordRef } from '../../data/atlas/lookup';
import { useJournal } from '../../lib/journal/react';
import type { MarkAction } from '../../lib/map/zoom';
import { strings } from '../../strings';
import type { IconTone } from '../KindIcon';
import { markState, type MarkState } from '../Mark';
import { RecordIcon, recordKindName } from '../RecordIcon';

// İğnenin üç durumu; yalnızca renkle ayrılmaz: istekte köşe noktası, gidilmişte dolgu vardır.
const STATE_CLASS: Readonly<Record<MarkState, string>> = {
  none: 'border-ink bg-paper text-ink',
  wished: 'border-accent bg-paper text-ink',
  visited: 'border-accent bg-accent text-on-accent',
};
const STATE_TONE: Readonly<Record<MarkState, IconTone>> = { none: 'ink', wished: 'ink', visited: 'on-accent' };

const CIRCLE = 'relative flex items-center justify-center rounded-full border-[1.5px] font-sans font-semibold';

// Durumun dairesi: iğnede ve açıklama satırındaki örnekte aynıdır. size en küçük ölçüdür; yazı büyürse daire de büyür.
export function StateCircle({ state, size, children }: { state: MarkState; size: string; children?: ReactNode }) {
  return (
    <span className={`${CIRCLE} ${size} text-label ${STATE_CLASS[state]}`}>
      {children}
      {state === 'wished' ? <span aria-hidden="true" className="absolute -top-0.5 -right-0.5 size-2 rounded-full bg-accent" /> : null}
    </span>
  );
}

export function ClusterCircle({ size, children }: { size: string; children: ReactNode }) {
  return <span className={`${CIRCLE} ${size} border-ink bg-paper-alt text-ink`}>{children}</span>;
}

interface MapMarkProps {
  // Çerçevedeki yeri, yüzdeyle.
  left: string;
  top: string;
  found: readonly AtlasRecordRef[];
  // Numaralı kipte üyelerin durak numaraları, küçükten büyüğe; öteki haritalarda yoktur.
  stops?: readonly number[];
  action: MarkAction;
  // Seçili iğne ya da listesi açık küme.
  selected: boolean;
  onTap: () => void;
}

// Haritadaki işaret: çizimin üstünde duran gerçek bir düğme. Hedef daire biçimindedir; merkezleri 44 piksel uzak iki
// daire üst üste binmez.
export function MapMark({ left, top, found, stops, action, selected, onTap }: MapMarkProps) {
  const { journal } = useJournal();
  const [first] = found;
  const state = markState(journal, first.type, first.record.id);
  const single = action === 'select';

  let label: string;
  let shape: ReactNode;
  if (action === 'select') {
    label = stops
      ? strings.mapView.stopLabel(stops[0], first.record.name)
      : strings.mapView.pinLabel(first.record.name, recordKindName(first), strings.mapView.states[state]);
    shape = (
      <StateCircle state={state} size="min-h-pin min-w-pin">
        {stops ? stops[0] : <RecordIcon found={first} tone={STATE_TONE[state]} />}
      </StateCircle>
    );
  } else {
    const actionName = strings.mapView.clusterActions[action];
    label = stops
      ? strings.mapView.mergedStopsLabel(found.length, stops[0], actionName)
      : strings.mapView.clusterLabel(found.length, actionName);
    shape = (
      <ClusterCircle size="min-h-cluster min-w-cluster px-1 text-meta">
        {stops ? strings.mapView.mergedStopsMark(stops[0]) : found.length}
      </ClusterCircle>
    );
  }

  return (
    <button
      type="button"
      aria-label={label}
      aria-pressed={single ? selected : undefined}
      aria-expanded={action === 'list' ? selected : undefined}
      onClick={onTap}
      className="absolute flex min-h-touch-min min-w-touch-min -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full"
      // Yalnızca konum: işaretin yeri kaydın koordinatından gelir, sınıfla yazılamaz.
      style={{ left, top }}
    >
      {/* Seçilince ikinci halka görünür; yeri hep ayrılıdır. */}
      <span className={`rounded-full border-2 p-pin-ring ${selected ? 'border-ink' : 'border-transparent'}`}>{shape}</span>
    </button>
  );
}
