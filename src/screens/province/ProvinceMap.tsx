import type { ReactNode, RefObject } from 'react';
import { MapView, type MapEntry } from '../../components/MapView';
import { useDistrictMaps } from '../../components/map/useDistrictMaps';
import type { AtlasRecordRef } from '../../data/atlas/lookup';
import { WITH_APPROXIMATE } from '../../data/atlas/position';
import { findDistricts } from '../../data/districtMap';
import { provinces } from '../../data/provinces';
import type { Coordinates } from '../../lib/distance';
import { districtBaseBox, provinceBaseBox, recordPoints } from '../../lib/map/items';
import { frameFor } from '../../lib/map/view';
import type { SectionItem } from '../../lib/provinceSort';
import { strings } from '../../strings';

type ProvinceMapEntry = MapEntry & SectionItem;

interface ProvinceMapProps {
  // Yaklaşmanın bellekteki kimliği ve bağlam anahtarı (il, bölüm ve ilçe).
  mapId: string;
  contextKey: string;
  plate: number;
  // Bölümün bütün kayıtları: ilin kutusu ve çerçevenin yüksekliği ilçe seçilince değişmesin.
  records: readonly AtlasRecordRef[];
  // Listedeki kayıtlar, ilçe seçimiyle süzülmüş.
  items: readonly SectionItem[];
  district: string | null;
  // "Tüm il" ilçe seçimini de kaldırır.
  onShowAll: () => void;
  // Bellekteki konum; harita konumu kendisi okumaz.
  position: Coordinates | null;
  renderRow: (item: SectionItem) => ReactNode;
  returnFocusRef: RefObject<HTMLElement | null>;
}

// Bölümün haritası: liste yerine çizilir. İlçe seçiliyse o ilçeye iner.
export function ProvinceMap({
  mapId,
  contextKey,
  plate,
  records,
  items,
  district,
  onShowAll,
  position,
  renderRow,
  returnFocusRef,
}: ProvinceMapProps) {
  const [drawing] = useDistrictMaps([plate]);
  const points = recordPoints(records, WITH_APPROXIMATE);
  // Çizim yüklenirken kutular henüz belli değildir; harita bileşeni o sırada boş çerçeve çizer.
  const districtBox =
    district === null
      ? null
      : districtBaseBox(
          drawing ? findDistricts(drawing, district, provinces[plate - 1].name) : [],
          recordPoints(items.map(({ found }) => found), WITH_APPROXIMATE),
        );
  return (
    <MapView
      mapId={mapId}
      contextKey={contextKey}
      entries={items.map((item): ProvinceMapEntry => ({ ...item, plate }))}
      renderRow={renderRow}
      baseBox={districtBox ?? provinceBaseBox(plate, points, drawing)}
      frame={frameFor(provinceBaseBox(plate, points))}
      ground={{ type: 'province', plate }}
      district={district}
      position={position}
      baseButton={{ label: strings.mapView.wholeProvince, always: district !== null, onPress: onShowAll }}
      returnFocusRef={returnFocusRef}
    />
  );
}
