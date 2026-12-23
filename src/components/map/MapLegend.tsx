import type { ReactNode } from 'react';
import { strings } from '../../strings';
import { ClusterCircle, StateCircle } from './MapMark';

const SAMPLE = 'min-h-map-sample min-w-map-sample';

function Sample({ circle, name }: { circle: ReactNode; name: string }) {
  return (
    <span className="flex items-center gap-1.5">
      {circle}
      {name}
    </span>
  );
}

// Açıklama satırı: örnek işaretler ve adları; ekran okuyucuya tek cümle. numbered: durakların haritası; orada her
// işarette sayı vardır, birleşen duraklar artıyla ayrılır.
export function MapLegend({ numbered }: { numbered: boolean }) {
  const { states, cluster, mergedStops, mergedStopsMark, legendSpoken, stopLegendSpoken } = strings.mapView;
  return (
    <div className="font-sans text-meta text-ink-muted">
      <div aria-hidden="true" className="flex flex-wrap items-center gap-x-inline gap-y-1.5">
        {(['none', 'wished', 'visited'] as const).map((state) => (
          <Sample key={state} circle={<StateCircle state={state} size={SAMPLE} />} name={states[state]} />
        ))}
        <Sample
          circle={<ClusterCircle size={`${SAMPLE} px-1 text-label`}>{numbered ? mergedStopsMark(1) : 2}</ClusterCircle>}
          name={numbered ? mergedStops : cluster}
        />
      </div>
      <p className="sr-only">{numbered ? stopLegendSpoken : legendSpoken}</p>
    </div>
  );
}
