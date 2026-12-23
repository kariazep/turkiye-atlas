// İllerin ilçe sınırı çizimleri (OpenStreetMap; scripts/fetch-districts.mjs üretir). Açılışta yüklenmez: her ilin dosyası
// ayrı parçadır ve o ilin haritası istediğinde uygulamanın içinden okunur; internet gerektirmez.
import { createDistrictReader } from './districtMap';

export { findDistrict, type DistrictMap, type DistrictShape } from './districtMap';

const reader = createDistrictReader(import.meta.glob('./districts/*.json', { import: 'default' }));

export const loadDistricts = reader.load;
export const peekDistricts = reader.peek;
