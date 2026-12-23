// Kitap testlerinin ortak defteri: gizli kalması gereken her alan ayrı, aranabilir bir metin taşır. Hepsi uydurmadır.
import type { Journal } from '../journal/model';
import { journalWith, recordKeys } from '../journal/sampleJournal.testHelper';
import type { BookOptions } from './book';

// Üç seçeneğin sekiz bileşimi.
export const BOOK_OPTIONS: readonly BookOptions[] = [true, false].flatMap((notes) =>
  [true, false].flatMap((companions) => [true, false].map((narrative) => ({ notes, companions, narrative }))),
);

const LAT = 38.71234;
const LON = 39.25678;

export const MARKS = {
  tripId: 'gisaretli',
  // “Notlar” seçeneğine bağlı olanlar.
  visitNote: 'ZIYARET-NOTU',
  secondNote: 'IKINCI-NOT',
  ownVisitNote: 'KENDI-YERE-ZIYARET-NOTU',
  tripNote: 'GEZI-NOTU',
  // “Kiminle” seçeneğine bağlı olanlar.
  companion: 'KIMINLE-ADI',
  ownCompanion: 'KENDI-YERDE-KIMINLE',
  // Seçeneksiz giren.
  ownName: 'Dedemin bağı',
  // Hiçbir seçenekle girmeyenler: kendi yerinin notu ve noktası, “Nerede”, liste, başka gezinin adı ve notu.
  never: ['GIZLI-YER-NOTU', 'GIZLI-MEKAN-NOTU', String(LAT), String(LON), '38.7123', '39.2567', 'NEREDE-METNI', 'LISTE-ADI', 'BASKA-GEZI'],
} as const;

const [PLACE] = recordKeys(61, 'yer');
const [FOOD] = recordKeys(61, 'lezzet');
const [VENUE] = recordKeys(23, 'mekan');
const OWN_PLACE = 'yer:kmja3kc01';
const OWN_VENUE = 'mekan:kmja3kc02';

// Her biri false verilince o işaretler olmadan aynı defter: gizli alanın çıktıyı değiştirmediği karşılaştırılır.
export function markedJournal({ secrets = true, notes = true, companions = true } = {}): Journal {
  const note = (text: string) => (notes ? { note: text } : {});
  const companion = (name: string) => (companions ? { with: name } : {});
  const hidden = (text: string) => (secrets ? { note: text, lat: LAT, lon: LON } : {});
  return journalWith(
    {
      [PLACE]: [
        { date: '2026-07-12', rating: 4, ...note(MARKS.visitNote), ...companion(MARKS.companion) },
        { date: '2026-07-12', rating: 5, ...note(MARKS.secondNote), ...companion(MARKS.companion) },
        { date: '2025-03-01', ...note('ESKI-NOT'), ...companion('ESKI-KIMINLE') },
      ],
      [FOOD]: [{ date: '2026-07-12', ...(secrets && { where: { text: 'NEREDE-METNI' } }) }],
      [VENUE]: ['2026-07-13'],
      [OWN_PLACE]: [{ date: '2026-07-13', ...note(MARKS.ownVisitNote), ...companion(MARKS.ownCompanion) }],
      [OWN_VENUE]: ['2026-07-14'],
    },
    {
      trips: {
        [MARKS.tripId]: { name: 'Doğu turu', start: '2026-07-12', end: '2026-07-14', ...note(MARKS.tripNote) },
        ...(secrets && { gbaska: { name: 'BASKA-GEZI', start: '2024-01-01', end: '2024-01-02', note: 'BASKA-GEZI notu' } }),
      },
      own: {
        [OWN_PLACE]: { name: MARKS.ownName, province: 23, district: 'Sivrice', ...hidden('GIZLI-YER-NOTU') },
        [OWN_VENUE]: { name: 'Köşedeki çaycı', province: 23, ...hidden('GIZLI-MEKAN-NOTU') },
      },
      ...(secrets && { lists: { lgizli: { name: 'LISTE-ADI', color: 'navy' as const, items: [PLACE, OWN_PLACE] } } }),
    },
  );
}
