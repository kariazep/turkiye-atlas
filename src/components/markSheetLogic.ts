// İşaret sayfasının kararları (saf): hangi durumda ne görünür, dokunuş deftere nasıl yazılır.
import { locateRecord, venuesForFood } from '../data/atlas/lookup';
import type { AtlasSource } from '../data/atlas/types';
import type { JournalController } from '../lib/journal/controller';
import {
  MAX_VISITS,
  getEntry,
  hasVenueVisit,
  isValidMarkDate,
  isVisited,
  lastRating,
  latestVisit,
  visitCount,
  type Journal,
  type Rating,
  type Visit,
} from '../lib/journal/model';
import type { RecordType } from '../lib/route';

// Açık sayfanın konusu. form yoksa sayfa kaydın durumuna göre çizilir; isNew: ziyaret bu sayfa açılırken eklendi.
// markVenue: "Mekânı da Gittim olarak işaretle" kutusu açık mı; yalnızca sayfa açıkken yaşar, deftere yazılmaz.
export interface SheetTarget {
  type: RecordType;
  id: string;
  form?: { index: number; isNew: boolean; markVenue?: boolean };
}

export type SheetView =
  | { kind: 'unmarked' }
  | { kind: 'wished'; wish: string }
  // date yoksa ziyaretin tarihi bilinmiyordur.
  | { kind: 'visited'; date: string | undefined; rating: Rating | undefined; count: number; canAdd: boolean }
  | { kind: 'form'; index: number; visit: Visit; isNew: boolean; markVenue?: boolean };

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

// "Tarihini hatırlamıyorum" kaldırılınca yazılacak tarih: alandaki son dolu tarih; hiç olmadıysa ya da ileri
// tarihliyse (telefonun saati geri alınmışsa) bugün.
export function dateToRestore(last: string | undefined, today: string): string {
  return last !== undefined && isValidMarkDate(last, today) ? last : today;
}

// "Mekânı da Gittim olarak işaretle" kutusu yalnızca mekânın o tarihte ziyareti yoksa ve ziyaret sınırı dolmadıysa
// görünür. Lezzetin tarihi bilinmiyorsa (undefined) yalnızca mekânın hiç ziyareti yokken görünür.
export function showsVenueBox(journal: Journal, venueId: string, date: string | undefined): boolean {
  return visitCount(journal, 'mekan', venueId) < MAX_VISITS && !hasVenueVisit(journal, venueId, date);
}

export function withVenueMark(target: SheetTarget, on: boolean): SheetTarget {
  return target.form ? { ...target, form: { ...target.form, markVenue: on } } : target;
}

// Sayfa kapanırken: kutu görünür ve açıksa seçili mekân ziyaretin son tarihiyle (tarihsizse tarihsiz) işaretlenir.
// Seçim anında değil kapanışta yapılır ki yanlış çip ya da sonradan değişen tarih mekânda yanlış ziyaret bırakmasın.
export function markVenueOnClose(
  api: Pick<JournalController, 'setVisitVenue'> & { journal: Journal },
  target: SheetTarget,
  source: AtlasSource,
): void {
  const { type, id } = target;
  const view = sheetView(api.journal, target);
  if (type !== 'lezzet' || view.kind !== 'form' || !view.markVenue) {
    return;
  }
  const { where, date } = view.visit;
  const located = locateRecord(type, id, source);
  if (!located || !where || !('venue' in where)) {
    return;
  }
  // Atlasta bulunmayan mekânda kutu görünmez; işaretlenmez de.
  const inAtlas = venuesForFood(located.atlas, id).some((venue) => venue.id === where.venue);
  if (inAtlas && showsVenueBox(api.journal, where.venue, date)) {
    api.setVisitVenue(type, id, view.index, where.venue, true);
  }
}

// Kayda bu iki defter arasında ilk kez gidilmiş mi.
export function isFirstVisit(before: Journal, after: Journal, type: RecordType, id: string): boolean {
  return !isVisited(before, type, id) && isVisited(after, type, id);
}

// Çift dokunuşun ikincisi yeni açılan sayfaya, forma ya da yer değiştiren düğmeye düşebilir: düğmeler ve dış
// dokunuş bu süre boyunca yok sayılır (useTapGuard).
export const SHEET_ARM_DELAY_MS = 350;

// Anlar ms'dir. Saat geri alınmışsa sayfa kilitli kalmasın diye dokunuş geçerli sayılır.
export function isSheetArmed(openedAt: number, now: number): boolean {
  const elapsed = now - openedAt;
  return elapsed < 0 || elapsed >= SHEET_ARM_DELAY_MS;
}
