// Geri al çubuğunun kararları (saf): ne zaman görünür, ne kadar kalır, ne yazar.
import type { Undoable } from '../lib/journal/controller';
import { parseEntryKey } from '../lib/journal/model';
import { strings } from '../strings';
import type { MarkSheetStatus } from './markSheetContext';

export const UNDO_VISIBLE_MS = 6000;

// Çubuğun kalan süresi (ms); null: çubuk görünmez. Süre işlem anında, işaret sayfası sonradan kapandıysa kapandığı
// anda başlar. Telefon saati geri alınırsa bile süre 6 saniyeyi geçmez.
export function undoRemainingMs(undoable: Undoable | null, sheet: MarkSheetStatus, now: number): number | null {
  if (undoable === null || sheet.open) {
    return null;
  }
  const start = Math.max(undoable.at, sheet.closedAt ?? undoable.at);
  return Math.min(UNDO_VISIBLE_MS, Math.max(0, start + UNDO_VISIBLE_MS - now));
}

export function undoText({ label, scope }: Undoable): string {
  if (label !== 'visit-first') {
    return strings.undo.labels[label];
  }
  const type = scope && parseEntryKey(scope.key)?.type;
  return strings.undo.visitFirst(type === 'lezzet' ? 'lezzet' : 'yer');
}
