// Atlasın bütün kayıtları tek listede: anahtarı, ili, kaynakları ve raf ömrüyle (saf işlev).
import { shelfLifeMonths } from '../../src/data/atlas/derive.ts';
import type { AtlasFile, Fee } from '../../src/data/atlas/types.ts';
import { provinces } from '../../src/data/provinces.ts';
import { entryKey, type JournalKeyType } from '../../src/lib/journal/keys.ts';

export interface AtlasRecord {
  // "yer:23-harput-kalesi"
  key: string;
  type: JournalKeyType;
  name: string;
  plate: number;
  province: string;
  sources: readonly string[];
  // YYYY-AA-GG
  verifiedOn: string;
  shelfMonths: number;
}

interface SourceRecord {
  id: string;
  name: string;
  sources: string[];
  verifiedOn: string;
  kind?: string;
  fee?: Fee;
}

const PROVINCE_NAMES = new Map(provinces.map(({ plate, name }) => [plate, name]));

// Plaka sırasıyla; il içinde yer, lezzet, mekân, ne alınır.
export function atlasRecords(files: readonly AtlasFile[]): AtlasRecord[] {
  return [...files]
    .sort((a, b) => a.province - b.province)
    .flatMap(({ province: plate, places, foods, venues, buys = [] }) => {
      const list = (type: JournalKeyType, records: readonly SourceRecord[]) =>
        records.map(
          (record): AtlasRecord => ({
            key: entryKey(type, record.id),
            type,
            name: record.name,
            plate,
            province: PROVINCE_NAMES.get(plate) ?? String(plate),
            sources: record.sources,
            verifiedOn: record.verifiedOn,
            // Raf ömrü yalnızca yerde kaydın kendi bilgisine (tür, ücret) bakar.
            shelfMonths: shelfLifeMonths(type, type === 'yer' ? record : {}),
          }),
        );
      return [...list('yer', places), ...list('lezzet', foods), ...list('mekan', venues), ...list('alinir', buys)];
    });
}
