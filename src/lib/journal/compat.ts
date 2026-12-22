// F11-05'te silinecek geçici uyum: bugünkü ekranların tek tarih ve tek notlu işaret işlemleri, sürüm 2 defterinin
// üstünde. Tarih ve not en yeni ziyarete aittir; ziyareti olmayan (istekli) kayıt işaretsiz sayılır.
import type { RecordType } from '../route';
import {
  JOURNAL_SCHEMA_VERSION,
  MAX_NOTE_LENGTH,
  entryKey,
  getEntry,
  isCalendarDate,
  isValidMarkDate,
  isVisited,
  sortedVisits,
  type Journal,
  type JournalRecord,
  type Visit,
} from './model';

function withEntry(journal: Journal, key: string, entry: JournalRecord): Journal {
  return { schemaVersion: JOURNAL_SCHEMA_VERSION, entries: { ...journal.entries, [key]: entry } };
}

// En yeni ziyareti değiştirir. Ziyaret yoksa ya da change aynı ziyareti döndürürse defter aynen döner.
function changeLatest(journal: Journal, type: RecordType, id: string, change: (visit: Visit) => Visit): Journal {
  const visits = getEntry(journal, type, id)?.visits;
  if (!visits || visits.length === 0) {
    return journal;
  }
  const latest = sortedVisits(journal, type, id)[0];
  const next = change(latest.visit);
  if (next === latest.visit) {
    return journal;
  }
  return withEntry(journal, entryKey(type, id), {
    ...getEntry(journal, type, id),
    visits: visits.map((visit, index) => (index === latest.index ? next : visit)),
  });
}

// Ziyaretsiz kayda bugünün tarihiyle tek ziyaret ekler (istek varsa kalkar). Zaten işaretliyse defter aynen döner.
export function addMark(journal: Journal, type: RecordType, id: string, today: string): Journal {
  if (isVisited(journal, type, id) || !isCalendarDate(today)) {
    return journal;
  }
  return withEntry(journal, entryKey(type, id), { visits: [{ date: today }] });
}

// İşaretli kaydı bütün ziyaretleriyle siler. İşaret yoksa defter aynen döner.
export function removeMark(journal: Journal, type: RecordType, id: string): Journal {
  if (!isVisited(journal, type, id)) {
    return journal;
  }
  const key = entryKey(type, id);
  return {
    schemaVersion: JOURNAL_SCHEMA_VERSION,
    entries: Object.fromEntries(Object.entries(journal.entries).filter(([existingKey]) => existingKey !== key)),
  };
}

// Tarihi değiştirir. Geçersiz ya da ileri tarih, işaretsiz kayıt veya aynı tarih: defter aynen döner.
export function setMarkDate(journal: Journal, type: RecordType, id: string, date: string, today: string): Journal {
  if (!isValidMarkDate(date, today)) {
    return journal;
  }
  return changeLatest(journal, type, id, (visit) => (visit.date === date ? visit : { ...visit, date }));
}

// Notu değiştirir: sondaki boşluklar atılır, en fazla 500 karakter; boşsa alan silinir.
// İşaretsiz kayıt ya da değişmeyen not: defter aynen döner.
export function setMarkNote(journal: Journal, type: RecordType, id: string, note: string): Journal {
  const normalized = note.trimEnd().slice(0, MAX_NOTE_LENGTH).trimEnd();
  return changeLatest(journal, type, id, (visit) => {
    if ((visit.note ?? '') === normalized) {
      return visit;
    }
    const next: { date: string; note?: string } = { ...visit, note: normalized };
    if (normalized === '') {
      delete next.note;
    }
    return next;
  });
}
