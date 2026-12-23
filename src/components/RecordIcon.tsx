import type { AtlasRecordRef } from '../data/atlas/lookup';
import { strings } from '../strings';
import { KindIcon, type IconTone } from './KindIcon';

// Rol yazılmamışsa mekân yeme içme yeridir.
const DEFAULT_ROLE = 'yeme-icme';

// Kaydın türünün adı: "Mağara", "Çorba", "Satış".
export function recordKindName({ type, record }: AtlasRecordRef): string {
  switch (type) {
    case 'yer':
      return strings.placeKinds[record.kind];
    case 'lezzet':
      return strings.foodCategories[record.category];
    case 'mekan':
      return strings.venueRoles[record.role ?? DEFAULT_ROLE];
  }
}

// Kaydın tür simgesi. kindInText: tür adı yanındaki yazıda geçiyor, simge ekran okuyucudan gizlenir.
// Mekânın rolü hiçbir yazıda geçmez; onun simgesi her zaman adıyla bildirilir.
export function RecordIcon({ found, kindInText = false, tone }: { found: AtlasRecordRef; kindInText?: boolean; tone?: IconTone }) {
  const label = kindInText && found.type !== 'mekan' ? undefined : recordKindName(found);
  switch (found.type) {
    case 'yer':
      return <KindIcon family="place" kind={found.record.kind} label={label} tone={tone} />;
    case 'lezzet':
      return <KindIcon family="food" kind={found.record.category} label={label} tone={tone} />;
    case 'mekan':
      return <KindIcon family="venue" kind={found.record.role ?? DEFAULT_ROLE} label={label} tone={tone} />;
  }
}
