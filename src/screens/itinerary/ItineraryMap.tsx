import type { ReactNode, RefObject } from 'react';
import { MapView } from '../../components/MapView';
import { recordPoints } from '../../lib/map/items';
import { frameFor, pointsBox } from '../../lib/map/view';
import { strings } from '../../strings';
import type { RouteStop } from './StopRow';

interface ItineraryMapProps {
  mapId: string;
  contextKey: string;
  stops: readonly RouteStop[];
  renderRow: (stop: RouteStop) => ReactNode;
  toggleRef: RefObject<HTMLButtonElement | null>;
}

// Durakların haritası: numaralı iğneler ve onları sırayla bağlayan kesikli çizgi.
export function ItineraryMap({ mapId, contextKey, stops, renderRow, toggleRef }: ItineraryMapProps) {
  const box = pointsBox(recordPoints(stops.map(({ found }) => found)));
  if (box === null) {
    return null;
  }
  const hasLine = stops.length > 1;
  return (
    <div className="flex flex-col gap-3">
      <MapView
        mapId={mapId}
        contextKey={contextKey}
        entries={stops}
        renderRow={renderRow}
        baseBox={box}
        frame={frameFor(box)}
        ground={{ type: 'auto' }}
        baseButton={{ label: strings.mapView.showAll }}
        numbered
        line={hasLine ? stops : undefined}
        returnFocusRef={toggleRef}
      />
      {hasLine ? <p className="px-margin font-sans text-meta text-ink-muted">{strings.itinerary.lineNote}</p> : null}
    </div>
  );
}
