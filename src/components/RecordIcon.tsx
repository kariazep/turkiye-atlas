import type { AtlasRecordRef } from '../data/atlas/lookup';
import { strings } from '../strings';
import { KindIcon, type IconTone } from './KindIcon';

// Rol yazılmamışsa mekân yeme içme yeridir.
const DEFAULT_ROLE = 'yeme-icme';

// Simgenin çizdiği türün adı; mekânın simgesi rolünü gösterir: "Mağara", "Çorba", "Satış".
function iconName({ type, record }: AtlasRecordRef): string {
  switch (type) {
    case 'yer':
      return strings.placeKinds[record.kind];
    case 'lezzet':
      return strings.foodCategories[record.category];
    case 'mekan':
      return strings.venueRoles[record.role ?? DEFAULT_ROLE];
  }
}

// Kaydın türünün ekranda yazan adı: "Mağara", "Çorba", "Kebapçı"; türü yazılmamış mekânda rolü: "Satış".
export function recordKindName(found: AtlasRecordRef): string {
  return found.type === 'mekan' && found.record.kind !== undefined ? strings.venueKinds[found.record.kind] : iconName(found);
}

// Kaydın tür simgesi. kindInText: tür adı yanındaki yazıda geçiyor, simge ekran okuyucudan gizlenir.
// Mekânın yazısında rolü değil türü geçer; onun simgesi her zaman rolünün adıyla bildirilir.
export function RecordIcon({ found, kindInText = false, tone }: { found: AtlasRecordRef; kindInText?: boolean; tone?: IconTone }) {
  const label = kindInText && found.type !== 'mekan' ? undefined : iconName(found);
  switch (found.type) {
    case 'yer':
      return <KindIcon family="place" kind={found.record.kind} label={label} tone={tone} />;
    case 'lezzet':
      return <KindIcon family="food" kind={found.record.category} label={label} tone={tone} />;
    case 'mekan':
      return <KindIcon family="venue" kind={found.record.role ?? DEFAULT_ROLE} label={label} tone={tone} />;
  }
}
