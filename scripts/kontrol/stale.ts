// Raf ömrü denetimi: hangi kayıtlar bugün yeniden doğrulanmalı, sıradakiler hangi ay doluyor (saf işlevler).
// Kural uygulamadakinin kendisidir: isStale.
import { isStale } from '../../src/data/atlas/derive.ts';
import type { AtlasRecord } from './records.ts';

export function staleRecords(records: readonly AtlasRecord[], today: string): AtlasRecord[] {
  return records.filter(({ verifiedOn, shelfMonths }) => isStale(verifiedOn, shelfMonths, today));
}

export interface NextStale {
  // YYYY-AA
  month: string;
  count: number;
  // Tür → sayı; yalnızca o ay dolanı olan türler.
  byType: Partial<Record<AtlasRecord['type'], number>>;
}

// En uzun raf ömrü 24 ay; aranan ay bundan uzakta olamaz.
const MONTHS_AHEAD = 25;

// Henüz dolmamış kayıtlardan ilk dolacakların ayı ve sayısı. Dolacak kayıt yoksa null.
export function nextStale(records: readonly AtlasRecord[], today: string): NextStale | null {
  const fresh = records.filter(({ verifiedOn, shelfMonths }) => !isStale(verifiedOn, shelfMonths, today));
  const [year, month] = today.split('-').map(Number);
  for (let ahead = 0; ahead <= MONTHS_AHEAD; ahead += 1) {
    // Bir sonraki ayın sıfırıncı günü, ayın son günüdür.
    const lastDay = new Date(Date.UTC(year, month + ahead, 0)).toISOString().slice(0, 10);
    const due = staleRecords(fresh, lastDay);
    if (due.length === 0) continue;
    const byType: NextStale['byType'] = {};
    for (const { type } of due) byType[type] = (byType[type] ?? 0) + 1;
    return { month: lastDay.slice(0, 7), count: due.length, byType };
  }
  return null;
}
