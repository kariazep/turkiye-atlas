import type { AtlasRecordRef } from '../data/atlas/lookup';
import { strings } from '../strings';
import { KindIcon } from './KindIcon';

// Kaydın tür simgesi. kindInText: tür adı yanındaki yazıda geçiyor, simge ekran okuyucudan gizlenir.
// Mekânın rolü hiçbir yazıda geçmez; onun simgesi her zaman adıyla bildirilir.
export function RecordIcon({ found, kindInText = false }: { found: AtlasRecordRef; kindInText?: boolean }) {
  switch (found.type) {
    case 'yer': {
      const { kind } = found.record;
      return <KindIcon family="place" kind={kind} label={kindInText ? undefined : strings.placeKinds[kind]} />;
    }
    case 'lezzet': {
      const { category } = found.record;
      return <KindIcon family="food" kind={category} label={kindInText ? undefined : strings.foodCategories[category]} />;
    }
    case 'mekan': {
      // Rol yazılmamışsa mekân yeme içme yeridir.
      const role = found.record.role ?? 'yeme-icme';
      return <KindIcon family="venue" kind={role} label={strings.venueRoles[role]} />;
    }
  }
}
