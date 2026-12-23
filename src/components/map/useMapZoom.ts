import { useEffect } from 'react';
import { emptyZoom, syncZoom, type ZoomState } from '../../lib/map/zoom';
import { useMapView } from '../../lib/mapViewState';

// Bellekteki yaklaşma durumu, ekranın bugünkü bağlamına ve kayıtlarına uydurulmuş hâliyle.
// Listesi de olan ekran bunu harita çizilmezken de çağırır: seçim orada değişip geri alınırsa eskisi dirilmesin.
export function useMapZoom(mapId: string, contextKey: string, itemKeys: readonly string[]) {
  const { zooms, setZoom } = useMapView();
  const stored = zooms[mapId];
  const zoom = syncZoom(stored ?? emptyZoom(contextKey), contextKey, itemKeys);
  // Düşen yaklaşma ya da seçim depoya da yazılır; eski bağlam geri gelince dirilmesin.
  useEffect(() => {
    if (stored !== undefined && stored !== zoom) {
      setZoom(mapId, zoom);
    }
  });
  return [zoom, (next: ZoomState) => setZoom(mapId, next)] as const;
}
