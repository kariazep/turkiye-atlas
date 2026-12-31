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
// işarette sayı vardır, birleşen duraklar artıyla ayrılır. approximate: haritada yaklaşık konumlu kayıt var; köşeli
// örnek de anlatılır.
export function MapLegend({ numbered, approximate }: { numbered: boolean; approximate: boolean }) {
  const { states, cluster, mergedStops, mergedStopsMark, approximateMark, legendSpoken, approximateLegendSpoken, stopLegendSpoken } =
    strings.mapView;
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
        {approximate ? <Sample circle={<StateCircle state="none" size={SAMPLE} corner="rounded-map-sample" />} name={approximateMark} /> : null}
      </div>
      <p className="sr-only">{numbered ? stopLegendSpoken : approximate ? approximateLegendSpoken : legendSpoken}</p>
    </div>
  );
}
