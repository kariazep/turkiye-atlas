// İşaret sayfasının kararları (saf): hangi durumda ne görünür, dokunuş deftere nasıl yazılır.
import { locateRecord, venuesForFood } from '../data/atlas/lookup';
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
// markVenue: "Mekânı da Gittim olarak işaretle" kutusu açık mı; yalnızca sayfa açıkken yaşar, deftere yazılmaz.
export interface SheetTarget {
  type: RecordType;
  id: string;
  form?: { index: number; isNew: boolean; markVenue?: boolean };
}

export type SheetView =
  | { kind: 'unmarked' }
  | { kind: 'wished'; wish: string }
  | { kind: 'visited'; date: string; rating: Rating | undefined; count: number; canAdd: boolean }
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

// "Mekânı da Gittim olarak işaretle" kutusu yalnızca mekânın o tarihte ziyareti yoksa ve ziyaret sınırı dolmadıysa
// görünür.
export function showsVenueBox(journal: Journal, venueId: string, date: string): boolean {
  const visits = getEntry(journal, 'mekan', venueId)?.visits ?? [];
  return visits.length < MAX_VISITS && !visits.some((visit) => visit.date === date);
}

export function withVenueMark(target: SheetTarget, on: boolean): SheetTarget {
  return target.form ? { ...target, form: { ...target.form, markVenue: on } } : target;
}

// Sayfa kapanırken: kutu görünür ve açıksa seçili mekân ziyaretin son tarihiyle işaretlenir. Seçim anında değil
// kapanışta yapılır ki yanlış çip ya da sonradan değişen tarih mekânda yanlış ziyaret bırakmasın.
export function markVenueOnClose(
  api: Pick<JournalController, 'setVisitVenue'> & { journal: Journal },
  target: SheetTarget,
): void {
  const { type, id } = target;
  const view = sheetView(api.journal, target);
  if (type !== 'lezzet' || view.kind !== 'form' || !view.markVenue) {
    return;
  }
  const { where, date } = view.visit;
  const located = locateRecord(type, id);
  if (!located || !where || !('venue' in where)) {
    return;
  }
  // Atlasta bulunmayan mekânda kutu görünmez; işaretlenmez de.
  const inAtlas = venuesForFood(located.atlas, id).some((venue) => venue.id === where.venue);
  if (inAtlas && showsVenueBox(api.journal, where.venue, date)) {
    api.setVisitVenue(type, id, view.index, where.venue, true);
  }
}

// Çift dokunuşun ikincisi yeni açılan sayfaya, forma ya da yer değiştiren düğmeye düşebilir: düğmeler ve dış
// dokunuş bu süre boyunca yok sayılır (useTapGuard).
export const SHEET_ARM_DELAY_MS = 350;

// Anlar ms'dir. Saat geri alınmışsa sayfa kilitli kalmasın diye dokunuş geçerli sayılır.
export function isSheetArmed(openedAt: number, now: number): boolean {
  const elapsed = now - openedAt;
  return elapsed < 0 || elapsed >= SHEET_ARM_DELAY_MS;
}
