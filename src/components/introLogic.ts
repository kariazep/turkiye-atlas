// Tanıtımın saf kararı: kendiliğinden açılsın mı.
import type { JournalState } from '../lib/journal/controller';
import type { Journal } from '../lib/journal/model';
import type { Prefs } from '../lib/prefs/prefs';

function hasRecords(journal: Journal): boolean {
  return Object.values(journal.entries).some(
    (record) => record.wish !== undefined || (record.visits !== undefined && record.visits.length > 0),
  );
}

// Yalnızca atlası ilk kez açan kişiye: ayarlar okunmuş ve tanıtım görülmemiş, defter sorunsuz yüklenmiş ve boş.
// Defterin bir bildirimi varsa tanıtım onun önüne geçmez.
export function shouldShowIntro(
  prefs: Prefs | null,
  { status, notice, journal }: Pick<JournalState, 'status' | 'notice' | 'journal'>,
): boolean {
  return prefs !== null && prefs.introSeen !== true && status === 'ready' && notice === null && !hasRecords(journal);
}
