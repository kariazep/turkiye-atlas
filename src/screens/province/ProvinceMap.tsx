import type { ReactNode, RefObject } from 'react';
import { MapView, type MapEntry } from '../../components/MapView';
import { useDistrictMaps } from '../../components/map/useDistrictMaps';
import type { AtlasRecordRef } from '../../data/atlas/lookup';
import { findDistrict } from '../../data/districtMap';
import { provinces } from '../../data/provinces';
import type { Coordinates } from '../../lib/distance';
import { districtBaseBox, provinceBaseBox, recordPoints } from '../../lib/map/items';
import { frameFor } from '../../lib/map/view';
import type { SectionItem } from '../../lib/provinceSort';
import type { Section } from '../../lib/route';
import { strings } from '../../strings';

type ProvinceMapEntry = MapEntry & SectionItem;

interface ProvinceMapProps {
  plate: number;
  section: Section;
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
  plate,
  section,
  records,
  items,
  district,
  onShowAll,
  position,
  renderRow,
  returnFocusRef,
}: ProvinceMapProps) {
  const [drawing] = useDistrictMaps([plate]);
  const provinceBox = provinceBaseBox(plate, recordPoints(records));
  // Çizim yüklenirken kutu henüz belli değildir; harita bileşeni o sırada boş çerçeve çizer.
  const districtBox =
    district === null
      ? null
      : districtBaseBox(drawing ? findDistrict(drawing, district, provinces[plate - 1].name) : null, recordPoints(items.map(({ found }) => found)));
  const mapId = `il/${plate}/${section}`;
  return (
    <MapView
      key={mapId}
      mapId={mapId}
      contextKey={`${mapId}/${district ?? ''}`}
      entries={items.map((item): ProvinceMapEntry => ({ ...item, plate }))}
      renderRow={renderRow}
      baseBox={districtBox ?? provinceBox}
      frame={frameFor(provinceBox)}
      ground={{ type: 'province', plate }}
      district={district}
      position={position}
      baseButton={{ label: strings.mapView.wholeProvince, always: district !== null, onPress: onShowAll }}
      returnFocusRef={returnFocusRef}
    />
  );
}
