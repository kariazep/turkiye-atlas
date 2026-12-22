// İşaret sayfasının kararları (saf): hangi durumda ne görünür, dokunuş deftere nasıl yazılır.
import type { JournalController } from '../lib/journal/controller';
import {
  MAX_VISITS,
  getEntry,
  lastRating,
  latestVisit,
  type Journal,
  type Rating,
  type Visit,
} from '../lib/journal/model';
import type { RecordType } from '../lib/route';

// Açık sayfanın konusu. form yoksa sayfa kaydın durumuna göre çizilir; isNew: ziyaret bu sayfa açılırken eklendi.
export interface SheetTarget {
  type: RecordType;
  id: string;
  form?: { index: number; isNew: boolean };
}

export type SheetView =
  | { kind: 'unmarked' }
  | { kind: 'wished'; wish: string }
  | { kind: 'visited'; date: string; rating: Rating | undefined; count: number; canAdd: boolean }
  | { kind: 'form'; index: number; visit: Visit; isNew: boolean };

// Formun ziyareti defterde yoksa kaydın durumu gösterilir.
export function sheetView(journal: Journal, { type, id, form }: SheetTarget): SheetView {
  const record = getEntry(journal, type, id);
  const visit = form && record?.visits?.[form.index];
  if (visit) {
    return { kind: 'form', visit, ...form };
  }
  const latest = latestVisit(journal, type, id);
  if (latest) {
    const count = record?.visits?.length ?? 0;
    return { kind: 'visited', date: latest.date, rating: lastRating(journal, type, id), count, canAdd: count < MAX_VISITS };
  }
  return record?.wish === undefined ? { kind: 'unmarked' } : { kind: 'wished', wish: record.wish };
}

// Bugünün tarihiyle ziyaret ekler; açılacak formu döndürür (eklenmediyse undefined).
export function startVisit(
  journal: Pick<JournalController, 'addVisit'>,
  type: RecordType,
  id: string,
): SheetTarget | undefined {
  const index = journal.addVisit(type, id);
  return index === undefined ? undefined : { type, id, form: { index, isNew: true } };
}

// Puan dairesine dokunuş: seçili puana yeniden dokunmak puanı siler.
export function toggledRating(current: Rating | undefined, tapped: Rating): Rating | null {
  return current === tapped ? null : tapped;
}

// Formun, mekâna kendi eklediği ziyaret.
export interface LinkedVenue {
  venue: string;
  date: string;
}

function hasVisitOn(journal: Journal, venueId: string, date: string): boolean {
  return getEntry(journal, 'mekan', venueId)?.visits?.some((visit) => visit.date === date) ?? false;
}

// Mekânı ziyarete yazar; kutu açıksa mekânı da işaretler. Mekâna ziyareti bu seçim eklediyse onu döndürür.
export function chooseVenue(
  api: Pick<JournalController, 'setVisitVenue'> & { journal: Journal },
  food: { id: string; index: number; date: string },
  venueId: string,
  markVenue: boolean,
): LinkedVenue | null {
  const already = hasVisitOn(api.journal, venueId, food.date);
  api.setVisitVenue('lezzet', food.id, food.index, venueId, markVenue);
  return markVenue && !already ? { venue: venueId, date: food.date } : null;
}

// "Mekânı da Gittim olarak işaretle" kutusu: mekân o tarihte zaten işaretliyse görünmez. İşareti az önce bu form
// koyduysa kutu kaybolmaz; yoksa kutu açık geldiği için hiç görülmezdi.
export function showsVenueBox(journal: Journal, venueId: string, date: string, linked: LinkedVenue | null): boolean {
  return (linked?.venue === venueId && linked.date === date) || !hasVisitOn(journal, venueId, date);
}
