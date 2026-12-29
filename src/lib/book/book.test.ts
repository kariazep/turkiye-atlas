// Kitabın tarifi: bölümler, günler, satırlar, kapak ve künye. Örnek defter uydurmadır; ekranı src/screens/book.test.tsx'tedir.
import { describe, expect, it } from 'vitest';
import { atlasByPlate } from '../../data/atlas/index.ts';
import { atlasFor } from '../../data/atlas/merged';
import { provinces } from '../../data/provinces';
import { dateOfDay, dayNumber, yearOf } from '../journal/dates';
import { NO_TRIP, parseEntryKey, type Journal, type Trip, type Visit } from '../journal/model';
import {
  SAMPLE_JOURNAL,
  SAMPLE_TRIP_IDS,
  SAMPLE_TRIP_JOURNAL,
  deepFreeze,
  fullJournal,
  journalWith,
  recordKeys,
  shuffled,
} from '../journal/sampleJournal.testHelper';
import { isCounted, randomOf, randomTripJournal, slowTripOf } from '../journal/tripJournals.testHelper';
import { tripBook, tripSummary } from '../journal/trips';
import { yearSummary } from '../journal/years';
import { cardContent } from '../share/cardContent';
import { compareTr } from '../turkish';
import { DEFAULT_BOOK_OPTIONS, bookContent, type Book, type BookOptions, type BookRequest, type BookSection } from './book';
import { BOOK_OPTIONS, MARKS, markedJournal } from './book.testHelper';

const contentOf = (request: BookRequest, journal: Journal, options: BookOptions = DEFAULT_BOOK_OPTIONS) =>
  bookContent(request, journal, atlasFor(journal), atlasByPlate, options);
const yearBook = (year: number, journal: Journal, options?: BookOptions) => contentOf({ kind: 'year', year }, journal, options) as Book;
const tripBookOf = (id: string, journal: Journal, options?: BookOptions) => contentOf({ kind: 'trip', id }, journal, options) as Book;
// “Kiminle” kapalı gelir; adlara bakan testler anahtarı açar.
const WITH_COMPANIONS: BookOptions = { ...DEFAULT_BOOK_OPTIONS, companions: true };

const stats = ({ cover }: Book) => cover.stats.map(({ value, label }) => `${value} ${label}`).join(' · ');
const heading = ({ heading: found }: BookSection) => (found ? [found.kicker, found.title] : undefined);
const headings = ({ sections }: Book) => sections.map(heading);
const days = ({ sections }: Book) => sections.map(({ days: ofSection }) => ofSection.map(({ title }) => title));
const allDays = ({ sections }: Book) => sections.flatMap(({ days: ofSection }) => ofSection);
const allRows = (book: Book) => allDays(book).flatMap(({ rows }) => rows);
const nameOf = (key: string) => {
  const { type, id } = parseEntryKey(key) ?? {};
  const { places, foods, venues } = atlasByPlate[Number(id?.split('-')[0])];
  return { yer: places, lezzet: foods, mekan: venues, alinir: [] }[type ?? 'alinir'].find((record) => record.id === id)?.name;
};

const [IST, RIZ, TRA] = [34, 53, 61];
const place = (plate: number, index = 0) => recordKeys(plate, 'yer')[index];
const food = (plate: number, index = 0) => recordKeys(plate, 'lezzet')[index];
const withTrips = (entries: Parameters<typeof journalWith>[0], trips: Readonly<Record<string, Trip>>) => journalWith(entries, { trips });

describe('örnek defterin 2026 kitabı', () => {
  const book = yearBook(2026, SAMPLE_TRIP_JOURNAL);

  it('bölümler ilk günlerine göre eskiden yeniye: geziler ve geziye bağlı olmayan aylar', () => {
    expect(headings(book)).toEqual([
      ['GEZİ · 22 – 26 NİSAN 2026', 'Kapadokya'],
      ['GEZİ · 12 – 16 TEMMUZ 2026', 'Karadeniz 2026'],
      ['GEZİYE BAĞLI DEĞİL', 'Ağustos 2026'],
      ['GEZİYE BAĞLI DEĞİL', 'Eylül 2026'],
      ['GEZİYE BAĞLI DEĞİL', 'Kasım 2026'],
    ]);
    expect(days(book)).toEqual([
      ['22 Nisan · Sivas', '23 Nisan · Kayseri', '24 Nisan · Nevşehir', '26 Nisan · Ankara'],
      ['12 Temmuz · Trabzon', '14 Temmuz · Rize', '16 Temmuz · Artvin'],
      ['14 Ağustos · Elazığ'],
      ['5 Eylül · Malatya'],
      ['14 Kasım · Gaziantep', '15 Kasım · Gaziantep'],
    ]);
    expect(allRows(book)).toHaveLength(64);
  });

  it('kapakta yılın sayıları, mekân ve tarihi bilinmeyen ziyaretlerin sayısı yazar', () => {
    expect(stats(book)).toBe('10 il · 8 yeni il · 37 yer · 25 lezzet · 2 mekân · 4 damga');
    expect(book.cover).toMatchObject({
      kind: 'year',
      title: '2026',
      dates: undefined,
      mapLabel: '2026 haritası: 10 il',
      provinces: [6, 8, 23, 27, 38, 44, 50, 53, 58, 61],
      stamps: [38, 50, 53, 27],
      undated: 'Tarihi bilinmeyen 16 ziyaret kitapta yok.',
    });
  });

  it('gün içinde yer, lezzet ve mekân ada göre sıralıdır; satırda ad, tür ve ilçe yazar', () => {
    const order = ['yer', 'lezzet', 'mekan'];
    for (const { rows, title } of allDays(book)) {
      const parsed = rows.map(({ key, name }) => ({ type: order.indexOf(parseEntryKey(key)?.type ?? ''), name }));
      expect(parsed, title).toEqual([...parsed].sort((a, b) => a.type - b.type || compareTr(a.name, b.name)));
      expect(rows.map(({ name }) => name), title).toEqual(rows.map(({ key }) => nameOf(key)));
    }
    const [august] = allDays(book).filter(({ title }) => title === '14 Ağustos · Elazığ');
    expect(august.rows.map(({ meta }) => meta)).toEqual([expect.stringMatching(/^Yer · ./), 'Lezzet', 'Lezzet', expect.stringMatching(/^Mekân · ./)]);
    const [first] = allDays(book);
    expect(first.rows[0]).toEqual({ key: 'yer:58-divrigi-cam-seyir-terasi', name: 'Divriği Cam Seyir Terası', meta: 'Yer · Divriği', rating: undefined, narrative: undefined, notes: [] });
    expect(allRows(book).map(({ rating, notes }) => [rating, notes.length])).toEqual(Array(64).fill([undefined, 0]));
  });

  it('defteri değiştirmez; kayıtların defterdeki sırası sonucu değiştirmez', () => {
    const frozen = deepFreeze({ ...SAMPLE_TRIP_JOURNAL });
    for (const request of [{ kind: 'year', year: 2026 }, { kind: 'trip', id: SAMPLE_TRIP_IDS.kapadokya }] as const) {
      expect(contentOf(request, shuffled(frozen))).toEqual(contentOf(request, frozen));
    }
  });
});

// Kayıt, gün ve il üçlüsü: aynı günde gidilen bir kayıt bir bölümde tek satırdır.
const triples = (book: Book) =>
  book.sections.flatMap(({ key, days: ofSection }) =>
    ofSection.flatMap(({ date, plate, rows }) => rows.map((row) => `${key} ${date} ${plate} ${row.key}`)),
  );

describe('rastgele 200 defter', () => {
  const random = randomOf(17);
  // Her ziyaretin notu ayrıdır: nereye düştüğü nottan izlenir.
  const journals = Array.from({ length: 200 }, () => {
    const journal = randomTripJournal(random);
    let count = 0;
    const numbered = (visit: Visit): Visit => ({ ...visit, note: `n${(count += 1)}` });
    return {
      ...journal,
      entries: Object.fromEntries(Object.entries(journal.entries).map(([key, entry]) => [key, { ...entry, visits: entry.visits?.map(numbered) }])),
    };
  });
  const visitsOf = (journal: Journal) =>
    Object.entries(journal.entries).flatMap(([key, { visits = [] }]) => (isCounted(key) ? visits.map((visit) => ({ key, visit })) : []));
  const plateOf = (key: string) => Number(parseEntryKey(key)?.id.split('-')[0]);

  it('yılın her tarihli ziyareti tam bir bölümdedir; kayıt, gün ve il kümeleri yıl özetininkidir', () => {
    let books = 0;
    for (const journal of journals) {
      const visits = visitsOf(journal);
      const years = new Set(visits.flatMap(({ visit }) => (visit.date === undefined ? [] : [yearOf(visit.date)])));
      for (const year of years) {
        books += 1;
        const book = yearBook(year, journal);
        const ofYear = visits.filter(({ visit }) => visit.date !== undefined && yearOf(visit.date) === year);
        // Bölüm kuralının ayrı yazılmış hâli.
        const sectionOf = (visit: Visit) => slowTripOf(journal, visit) ?? visit.date?.slice(0, 7);
        expect(triples(book).sort()).toEqual([...new Set(ofYear.map(({ key, visit }) => `${sectionOf(visit)} ${visit.date} ${plateOf(key)} ${key}`))].sort());
        const notes = book.sections.flatMap(({ key, days: ofSection }) => ofSection.flatMap(({ rows }) => rows.flatMap((row) => row.notes.map((note) => `${key} ${note}`))));
        expect(notes.sort()).toEqual(ofYear.map(({ visit }) => `${sectionOf(visit)} ${visit.note}`).sort());

        const summary = yearSummary(journal, year, atlasByPlate, atlasByPlate);
        const keys = new Set(allRows(book).map(({ key }) => key));
        const countOf = (type: string) => [...keys].filter((key) => key.startsWith(`${type}:`)).length;
        expect([keys.size, countOf('yer'), countOf('lezzet'), countOf('mekan')]).toEqual([summary.records, summary.places, summary.foods, summary.venues]);
        expect([...new Set(allDays(book).map(({ plate }) => plate))].sort((a, b) => a - b)).toEqual(summary.provinces);
        expect(new Set(allDays(book).map(({ date }) => date)).size).toBe(summary.tripDays);
        expect(book.cover.provinces).toEqual(summary.provinces);
      }
    }
    expect(books).toBeGreaterThan(300);
  });

  it('bölümler ilk günlerine, günler tarihe göre dizilidir; boş bölüm ve boş gün yoktur', () => {
    for (const journal of journals) {
      for (const year of [2026, 2027, 2028]) {
        const book = contentOf({ kind: 'year', year }, journal);
        if (!book) {
          continue;
        }
        const firsts = book.sections.map(({ days: ofSection }) => ofSection[0].date ?? '');
        expect(firsts).toEqual([...firsts].sort());
        for (const { days: ofSection } of book.sections) {
          const dates = ofSection.map(({ date }) => date);
          expect(dates).toEqual([...dates].sort());
          expect(ofSection.every(({ rows }) => rows.length > 0)).toBe(true);
          expect(new Set(ofSection.map(({ key }) => key)).size).toBe(ofSection.length);
        }
        expect(new Set(book.sections.map(({ key }) => key)).size).toBe(book.sections.length);
      }
    }
  });

  it('gezi kitabında gezinin bütün ziyaretleri vardır; sayılar gezi sayfasınınkidir, tarihsizler sondadır', () => {
    let books = 0;
    for (const journal of journals) {
      const { byTrip } = tripBook(journal, atlasByPlate);
      for (const id of Object.keys(journal.trips ?? {})) {
        const visits = visitsOf(journal).filter(({ visit }) => slowTripOf(journal, visit) === id);
        const book = contentOf({ kind: 'trip', id }, journal);
        expect(book === null).toBe(visits.length === 0);
        if (!book) {
          continue;
        }
        books += 1;
        expect(byTrip.get(id)).toHaveLength(visits.length);
        expect(allRows(book).flatMap(({ notes }) => notes).sort()).toEqual(visits.map(({ visit }) => visit.note).sort());
        const summary = tripSummary(journal, id, atlasByPlate);
        expect(new Set(allRows(book).map(({ key }) => key)).size).toBe(summary?.records);
        expect(new Set(allDays(book).flatMap(({ date }) => date ?? [])).size).toBe(summary?.days);
        expect([...new Set(allDays(book).map(({ plate }) => plate))].sort()).toEqual([...(summary?.provinces ?? [])].sort());
        expect(book.cover.stats).toEqual(cardContent({ kind: 'trip', id }, journal, atlasByPlate, atlasByPlate)?.stats);
        const dates = allDays(book).map(({ date }) => date ?? 'sonda');
        expect(dates).toEqual([...dates].sort());
      }
    }
    expect(books).toBeGreaterThan(200);
  });
});

describe('yıl kitabının bölümleri', () => {
  it('yıl sınırını aşan gezide yalnızca o yılın günleri vardır; başlıkta gezinin bütün aralığı yazar', () => {
    const journal = withTrips({ [place(TRA)]: ['2026-12-30'], [place(RIZ)]: ['2027-01-02'] }, { gkis: { name: 'Yılbaşı', start: '2026-12-30', end: '2027-01-02' } });
    for (const [year, day] of [[2026, '30 Aralık · Trabzon'], [2027, '2 Ocak · Rize']] as const) {
      const book = yearBook(year, journal);
      expect(headings(book)).toEqual([['GEZİ · 30 ARALIK 2026 – 2 OCAK 2027', 'Yılbaşı']]);
      expect(days(book)).toEqual([[day]]);
    }
    // Aralık önceki yıldaki gezi, sonraki yılın kitabında ocaktan başlar: sırası o yılki ilk günüdür.
    const later = withTrips({ [place(RIZ)]: ['2027-02-02'], [place(TRA)]: ['2027-01-15'] }, { gkis: { name: 'Uzun kış', start: '2026-12-30', end: '2027-02-05' }, gara: { name: 'Ara', start: '2027-01-15', end: '2027-01-16' } });
    expect(headings(yearBook(2027, later)).map((found) => found?.[1])).toEqual(['Ara', 'Uzun kış']);
  });

  it('çakışan gezilerde her ziyaret, uygulamanın öteki ekranlarındaki gezisindedir', () => {
    const journal = withTrips(
      { [place(TRA)]: ['2026-07-02'], [place(RIZ)]: ['2026-07-05'], [place(IST)]: ['2026-07-09'] },
      { guzun: { name: 'Uzun', start: '2026-07-01', end: '2026-07-10' }, gkisa: { name: 'Kısa', start: '2026-07-04', end: '2026-07-06' } },
    );
    const book = yearBook(2026, journal);
    expect(headings(book).map((found) => found?.[1])).toEqual(['Uzun', 'Kısa']);
    expect(days(book)).toEqual([['2 Temmuz · Trabzon', '9 Temmuz · İstanbul'], ['5 Temmuz · Rize']]);
  });

  it('aralığı yazılmamış gezinin başlığında yalnızca “GEZİ” yazar', () => {
    const journal = withTrips({ [place(TRA)]: [{ date: '2026-07-02', trip: 'gadsiz' }] }, { gadsiz: { name: 'Bir gün' } });
    expect(headings(yearBook(2026, journal))).toEqual([['GEZİ', 'Bir gün']]);
  });

  it('ilk günü aynı iki bölümde gezi önce, geziler arasında ad sırası geçerlidir', () => {
    const day = '2026-07-02';
    const journal = withTrips(
      {
        [place(TRA)]: [{ date: day, trip: 'gc' }],
        [place(RIZ)]: [{ date: day, trip: 'ga' }],
        [place(IST)]: [{ date: day, trip: 'gb' }],
        [place(6)]: [{ date: day, trip: NO_TRIP }],
      },
      { ga: { name: 'Şile' }, gb: { name: 'Çeşme' }, gc: { name: 'Çeşme' } },
    );
    expect(yearBook(2026, journal).sections.map(({ key }) => key)).toEqual(['gb', 'gc', 'ga', '2026-07']);
    expect(headings(yearBook(2026, journal)).map((found) => found?.[1])).toEqual(['Çeşme', 'Çeşme', 'Şile', 'Temmuz 2026']);
  });

  it('aralık dışındaki elle bağ gezinin bölümündedir; elle “Hiçbiri” ay bölümündedir', () => {
    const journal = withTrips(
      {
        [place(TRA)]: ['2026-07-12', { date: '2026-06-20', trip: 'gyaz' }],
        [place(RIZ)]: [{ date: '2026-07-12', trip: NO_TRIP }],
        [place(IST)]: ['2026-07-01'],
      },
      { gyaz: { name: 'Yaz', start: '2026-07-10', end: '2026-07-14' } },
    );
    const book = yearBook(2026, journal);
    expect(headings(book)).toEqual([['GEZİ · 10 – 14 TEMMUZ 2026', 'Yaz'], ['GEZİYE BAĞLI DEĞİL', 'Temmuz 2026']]);
    expect(days(book)).toEqual([['20 Haziran · Trabzon', '12 Temmuz · Trabzon'], ['1 Temmuz · İstanbul', '12 Temmuz · Rize']]);
  });

  it('aynı gün iki ilde her il ayrı başlıktır, il adına göre', () => {
    const book = yearBook(2026, journalWith({ [place(TRA)]: ['2026-07-02'], [place(IST)]: ['2026-07-02'], [food(RIZ)]: ['2026-07-02'] }));
    expect(days(book)).toEqual([['2 Temmuz · İstanbul', '2 Temmuz · Rize', '2 Temmuz · Trabzon']]);
    expect(allDays(book).map(({ rows }) => rows.map(({ key }) => key))).toEqual([[place(IST)], [food(RIZ)], [place(TRA)]]);
  });

  it('aynı gün aynı kayda iki ziyaret tek satırdır: en yüksek puan, eklenme sırasıyla iki not', () => {
    const day = '2026-07-02';
    const visits: Visit[] = [{ date: day, rating: 3, note: 'Sabah' }, { date: day, rating: 5 }, { date: day, note: 'Akşam' }, { date: '2026-07-03', rating: 1, note: 'Ertesi gün' }];
    const book = yearBook(2026, journalWith({ [place(TRA)]: visits }));
    expect(allRows(book).map(({ rating, notes }) => [rating, notes])).toEqual([[5, ['Sabah', 'Akşam']], [1, ['Ertesi gün']]]);
  });

  it('“kiminle” o başlığın ziyaretlerindeki farklı adlardır', () => {
    const day = '2026-07-02';
    const book = yearBook(
      2026,
      journalWith({
        [place(TRA)]: [{ date: day, with: 'Ailemle' }, { date: day, with: 'Zeki' }],
        [food(TRA)]: [{ date: day, with: 'Ailemle' }],
        [place(RIZ)]: [{ date: day, with: 'Ayşe' }],
        [place(IST)]: [day],
      }),
      WITH_COMPANIONS,
    );
    expect(allDays(book).map(({ title, companions }) => [title, companions])).toEqual([
      ['2 Temmuz · İstanbul', undefined],
      ['2 Temmuz · Rize', 'Ayşe'],
      ['2 Temmuz · Trabzon', 'Ailemle, Zeki'],
    ]);
  });

  it('tarihi bilinmeyen ziyaret yoktur, sayısı kapakta yazar; hiç yoksa cümle de yoktur', () => {
    const journal = journalWith({ [place(TRA)]: ['2026-07-02', undefined, undefined], [place(RIZ)]: [undefined], 'yer:61-kaldirilan-yer': [undefined] });
    const book = yearBook(2026, journal);
    expect(book.cover.undated).toBe('Tarihi bilinmeyen 3 ziyaret kitapta yok.');
    expect(allRows(book)).toHaveLength(1);
    expect(yearBook(2026, journalWith({ [place(TRA)]: ['2026-07-02'] })).cover.undated).toBeUndefined();
  });
});

describe('gezi kitabı', () => {
  it('örnek gezi: kapakta adı, aralığı ve kartınkilerle aynı sayılar; içinde günler, gezi başlığı yinelenmez', () => {
    const book = tripBookOf(SAMPLE_TRIP_IDS.karadeniz, SAMPLE_TRIP_JOURNAL);
    expect(book.cover).toMatchObject({
      kind: 'trip',
      title: 'Karadeniz 2026',
      dates: '12 – 16 TEMMUZ 2026',
      mapLabel: 'Karadeniz 2026 haritası: 3 il',
      stamps: [53],
      undated: undefined,
    });
    expect(stats(book)).toBe('3 gün · 3 il · 11 yer · 7 lezzet');
    expect(headings(book)).toEqual([undefined]);
    expect(days(book)).toEqual([['12 Temmuz · Trabzon', '14 Temmuz · Rize', '16 Temmuz · Artvin']]);
    expect(allRows(book)).toHaveLength(18);
  });

  it('tarihi bilinmeyenler kendi başlığıyla sondadır, illerine ayrılır; aralık dışındaki günler sırasındadır', () => {
    const trip = 'gyaz';
    const journal = withTrips(
      {
        [place(TRA)]: [{ trip }, '2026-07-12'],
        [place(RIZ)]: [{ date: '2026-06-01', trip }],
        [food(IST)]: [{ trip, with: 'Ayşe', note: 'Ne zamandı?' }],
      },
      { [trip]: { name: 'Yaz', start: '2026-07-10', end: '2026-07-14', note: 'Yazın notu' } },
    );
    const book = tripBookOf(trip, journal, WITH_COMPANIONS);
    expect(headings(book)).toEqual([undefined, ['TARİHİ BİLİNMEYEN', undefined]]);
    expect(days(book)).toEqual([['1 Haziran · Rize', '12 Temmuz · Trabzon'], ['İstanbul', 'Trabzon']]);
    expect(book.sections.map(({ note }) => note)).toEqual(['Yazın notu', undefined]);
    expect(allDays(book).at(-2)).toMatchObject({ companions: 'Ayşe', rows: [{ notes: ['Ne zamandı?'] }] });
  });

  it('tarihsiz gezide aralık satırı yoktur; bütün ziyaretleri tarihsizse tek bölüm “TARİHİ BİLİNMEYEN”dir, notu yine en baştadır', () => {
    const trip = 'geski';
    const journal = (note?: string) => withTrips({ [place(TRA)]: [{ trip }] }, { [trip]: { name: 'Çocukken', ...(note !== undefined && { note }) } });
    expect(tripBookOf(trip, journal()).cover.dates).toBeUndefined();
    expect(headings(tripBookOf(trip, journal()))).toEqual([['TARİHİ BİLİNMEYEN', undefined]]);
    const noted = tripBookOf(trip, journal('Eski günler'));
    expect(headings(noted)).toEqual([undefined, ['TARİHİ BİLİNMEYEN', undefined]]);
    expect(noted.sections[0]).toMatchObject({ note: 'Eski günler', days: [] });
  });

  describe('gün başlığında yıl', () => {
    const trip = 'gyil';
    const at = (...dates: string[]) => Object.fromEntries(dates.map((date, index) => [place(TRA, index), [{ date, trip }, { trip }]]));
    const titles = (dates: string[], info: Omit<Trip, 'name'>) =>
      days(tripBookOf(trip, withTrips(at(...dates), { [trip]: { name: 'Gezi', ...info } })));
    const RANGE = { start: '2026-12-30', end: '2027-01-02' };

    it('aralığı yazılmamış gezide yazar', () => {
      expect(titles(['2020-05-01'], {})).toEqual([['1 Mayıs 2020 · Trabzon'], ['Trabzon']]);
    });

    it('günleri birden çok yıla yayılan gezide her günde yazar', () => {
      expect(titles(['2026-12-30', '2027-01-02'], RANGE)).toEqual([['30 Aralık 2026 · Trabzon', '2 Ocak 2027 · Trabzon'], ['Trabzon']]);
      expect(titles(['2026-07-12', '2020-05-01'], { start: '2026-07-10', end: '2026-07-14' })[0]).toEqual(['1 Mayıs 2020 · Trabzon', '12 Temmuz 2026 · Trabzon']);
    });

    it('aralığı yazılı, günleri tek yılda olan gezide yazmaz', () => {
      expect(titles(['2026-07-12', '2026-09-01'], { start: '2026-07-10', end: '2026-07-14' })[0]).toEqual(['12 Temmuz · Trabzon', '1 Eylül · Trabzon']);
      expect(titles(['2026-12-30', '2026-12-31'], RANGE)[0]).toEqual(['30 Aralık · Trabzon', '31 Aralık · Trabzon']);
      expect(titles(['2027-01-01'], RANGE)[0]).toEqual(['1 Ocak · Trabzon']);
    });

    it('günün yılı kapaktaki aralığın yılı değilse tek gün de olsa yazar', () => {
      expect(titles(['2020-05-01'], { start: '2026-07-10', end: '2026-07-14' })[0]).toEqual(['1 Mayıs 2020 · Trabzon']);
      expect(titles(['2028-01-01'], RANGE)[0]).toEqual(['1 Ocak 2028 · Trabzon']);
    });

    it('yılbaşını aşan aralıkta, günün iki yıldan hangisinde olduğu anlaşılmıyorsa yazar', () => {
      // Elle bağlanmış ziyaret: 1 Mayıs aralığın günlerinde yok, iki yılın da olabilir.
      expect(titles(['2027-05-01'], RANGE)[0]).toEqual(['1 Mayıs 2027 · Trabzon']);
      expect(titles(['2026-01-01'], RANGE)[0]).toEqual(['1 Ocak 2026 · Trabzon']);
      // En uzun gezinin ilk ve son günü aynı ay ve gündür.
      const longest = { start: '2026-07-01', end: '2027-07-01' };
      expect(titles(['2027-07-01'], longest)[0]).toEqual(['1 Temmuz 2027 · Trabzon']);
      expect(titles(['2027-06-30'], longest)[0]).toEqual(['30 Haziran · Trabzon']);
    });

    it('yılsız yazılan hiçbir gün kapaktaki aralığa bakınca başka yılda sanılamaz: rastgele geziler', () => {
      const random = randomOf(7);
      const day = () => dateOfDay(dayNumber('2025-06-01') + Math.floor(random() * 900));
      let written = 0;
      for (let round = 0; round < 300; round += 1) {
        const start = day();
        const range = { start, end: dateOfDay(dayNumber(start) + Math.floor(random() * 366)) };
        const dates = [...new Set(Array.from({ length: 1 + Math.floor(random() * 2) }, () => (random() < 0.6 ? dateOfDay(dayNumber(start) + Math.floor(random() * 20)) : day())))];
        const found = titles(dates, range)[0];
        const withYear = found.filter((title) => /^\d+ \S+ \d{4} · /.test(title));
        // Ya hepsinde ya hiçbirinde.
        expect([0, found.length]).toContain(withYear.length);
        written += Math.sign(withYear.length);
        if (withYear.length === 0) {
          for (const date of dates) {
            // Okurun aklına gelebilecek yıllar: tek yıllı aralıkta o yıl, ikisinde o günü taşıyan yıllar.
            const years = [...new Set([range.start, range.end].map(yearOf))];
            const possible = years.length === 1 ? years : years.filter((year) => `${year}${date.slice(4)}` >= range.start && `${year}${date.slice(4)}` <= range.end);
            expect(possible, `${date} ${range.start} ${range.end}`).toEqual([yearOf(date)]);
          }
        }
      }
      expect(written).toBeGreaterThan(50);
      expect(written).toBeLessThan(250);
    });

    it('yıl kitabında hiçbir bölümde yazmaz: yıl kapaktadır', () => {
      for (const info of [{}, RANGE]) {
        const journal = withTrips({ ...at('2026-12-30', '2027-01-02'), [place(RIZ)]: ['2026-03-01'] }, { [trip]: { name: 'Gezi', ...info } });
        expect(days(yearBook(2026, journal))).toEqual([['1 Mart · Rize'], ['30 Aralık · Trabzon']]);
        expect(days(yearBook(2027, journal))).toEqual([['2 Ocak · Trabzon']]);
      }
    });
  });

  it('kaydı olmayan ve bilinmeyen gezi ile kaydı olmayan yıl için kitap yoktur', () => {
    expect(contentOf({ kind: 'trip', id: SAMPLE_TRIP_IDS.nemrut }, SAMPLE_TRIP_JOURNAL)).toBeNull();
    expect(contentOf({ kind: 'trip', id: 'constructor' }, SAMPLE_TRIP_JOURNAL)).toBeNull();
    expect(contentOf({ kind: 'year', year: 1999 }, SAMPLE_JOURNAL)).toBeNull();
    expect(contentOf({ kind: 'year', year: 2026 }, journalWith({ [place(TRA)]: [undefined] }))).toBeNull();
  });
});

describe('seçenekler', () => {
  const journal = markedJournal();
  const requests: BookRequest[] = [{ kind: 'year', year: 2026 }, { kind: 'trip', id: MARKS.tripId }];
  const written = (request: BookRequest, options: BookOptions) => JSON.stringify(contentOf(request, journal, options));

  it('varsayılan: notlar açık, “kiminle” ve atlasın anlatımı kapalı', () => {
    expect(DEFAULT_BOOK_OPTIONS).toEqual({ notes: true, companions: false, narrative: false });
  });

  it('notlar kapalıyken ziyaretin ve gezinin notu, “kiminle” kapalıyken adlar tarifte hiç yoktur', () => {
    for (const request of requests) {
      for (const options of BOOK_OPTIONS) {
        const text = written(request, options);
        const at = `${request.kind} ${JSON.stringify(options)}`;
        for (const note of [MARKS.visitNote, MARKS.secondNote, MARKS.ownVisitNote, MARKS.tripNote]) {
          expect(text.includes(note), at).toBe(options.notes);
        }
        for (const name of [MARKS.companion, MARKS.ownCompanion]) {
          expect(text.includes(name), at).toBe(options.companions);
        }
      }
    }
  });

  it('kendi yerinin notu ve koordinatı, “Nerede” metni, liste adı ve başka gezinin notu hiçbir bileşimde yoktur', () => {
    for (const request of requests) {
      for (const options of BOOK_OPTIONS) {
        const text = written(request, options);
        for (const secret of MARKS.never) {
          expect(text, `${request.kind} ${JSON.stringify(options)}`).not.toContain(secret);
        }
        // Kendi yerinin adı girer: gizlenen satırın kendisi değil.
        expect(text).toContain(MARKS.ownName);
      }
    }
  });

  it('atlasın anlatımı yalnızca açıkken ve yalnızca atlasın kaydında vardır', () => {
    for (const request of requests) {
      for (const options of BOOK_OPTIONS) {
        const rows = allRows(contentOf(request, journal, options) as Book);
        for (const { key, narrative, meta } of rows) {
          const { type, id = '' } = parseEntryKey(key) ?? {};
          if (id.startsWith('k')) {
            expect([narrative, meta]).toEqual([undefined, type === 'yer' ? 'Yer · Senin eklediğin' : 'Mekân · Senin eklediğin']);
            continue;
          }
          const { places, foods, venues } = atlasByPlate[Number(id.split('-')[0])];
          const expected = [...places, ...venues].find((record) => record.id === id)?.why ?? foods.find((record) => record.id === id)?.description;
          expect(expected).toBeTruthy();
          expect(narrative).toBe(options.narrative ? expected : undefined);
        }
        expect(new Set(rows.map(({ key }) => parseEntryKey(key)?.type)).size).toBe(3);
      }
    }
  });

  it('lisans cümlesi yalnızca anlatım açıkken, öteki künye cümleleri her zaman vardır', () => {
    for (const request of requests) {
      for (const options of BOOK_OPTIONS) {
        expect(contentOf(request, journal, options)?.colophon).toBe(
          `Türkiye Atlası uygulamasından üretildi. Notlar ve puanlar bana aittir.${
            options.narrative ? " Yer ve lezzet anlatımları Türkiye Atlası'ndandır, CC BY-NC-SA 4.0 lisanslıdır." : ''
          } İl sınırları: Natural Earth (kamu malı).`,
        );
      }
    }
  });

  it('yalnızca kendi yerlerinden oluşan kitapta anlatım yoktur, açık olsa da lisans cümlesi yazmaz', () => {
    const { trips, own, entries } = journal;
    const ownOnly = journalWith(Object.fromEntries(Object.entries(entries).filter(([key]) => own && Object.hasOwn(own, key)).map(([key, { visits = [] }]) => [key, visits])), { trips, own });
    for (const request of requests) {
      for (const options of BOOK_OPTIONS) {
        const book = contentOf(request, ownOnly, options) as Book;
        expect(allRows(book)).toHaveLength(2);
        expect([book.hasNarrative, book.colophon]).toEqual([false, contentOf(request, journal, DEFAULT_BOOK_OPTIONS)?.colophon]);
        // Atlasın tek kaydı bile yeter; seçenek kapalıyken de bilinir.
        expect(contentOf(request, journal, options)?.hasNarrative).toBe(true);
      }
    }
    // Atlas kaydı defterde var ama bu kitapta yok: kitabın kendisine bakılır.
    const lastYear = journalWith({ [Object.keys(own ?? {})[0]]: ['2026-05-01'], [place(TRA)]: ['2025-05-01'] }, { own });
    expect([yearBook(2026, lastYear).hasNarrative, yearBook(2025, lastYear).hasNarrative]).toEqual([false, true]);
  });

  it('seçenekler satırları, günleri, sayıları ve puanları değiştirmez', () => {
    const bare = (book: Book) => ({
      ...book,
      colophon: '',
      sections: book.sections.map((section) => ({ ...section, note: '', days: section.days.map((day) => ({ ...day, companions: '', rows: day.rows.map((row) => ({ ...row, notes: [], narrative: '' })) })) })),
    });
    const [first, ...rest] = BOOK_OPTIONS.map((options) => bare(yearBook(2026, journal, options)));
    expect(rest).toEqual(rest.map(() => first));
  });

  it('kitaptaki notların ve “kiminle”li ziyaretlerin sayısı seçenek kapalıyken de verilir; kitapta olmayanlar sayılmaz', () => {
    for (const options of BOOK_OPTIONS) {
      // İki ziyaret notu bir kayıtta, biri kendi yerinde; gezinin notu dördüncüdür.
      expect(yearBook(2026, journal, options)).toMatchObject({ noteCount: 4, companionCount: 3 });
      expect(tripBookOf(MARKS.tripId, journal, options)).toMatchObject({ noteCount: 4, companionCount: 3 });
      expect(yearBook(2025, journal, options)).toMatchObject({ noteCount: 1, companionCount: 1 });
      expect(yearBook(2026, SAMPLE_TRIP_JOURNAL, options)).toMatchObject({ noteCount: 0, companionCount: 0 });
    }
  });
});

describe('büyük defter', () => {
  it('bütün atlas üçer kez gidilmişken de tarif hızlıdır', () => {
    const trips = Object.fromEntries(
      Array.from({ length: 50 }, (_, index) => {
        const month = String(1 + (index % 12)).padStart(2, '0');
        return [`gbuyuk${index}`, { name: `Gezi ${index}`, start: `2026-${month}-05`, end: `2026-${month}-${String(6 + (index % 20)).padStart(2, '0')}` }];
      }),
    );
    const date = (year: number, index: number) => `${year}-${String(1 + (index % 12)).padStart(2, '0')}-${String(1 + (index % 28)).padStart(2, '0')}`;
    const journal = fullJournal((index) => [{ date: date(2026, index), note: 'Uydurma not', with: 'Ailemle' }, date(2025, index), date(2024, index)], { trips });
    const start = performance.now();
    const book = yearBook(2026, journal, { notes: true, companions: true, narrative: true });
    const elapsed = performance.now() - start;
    expect(allRows(book).length).toBeGreaterThan(2000);
    // Gerçek eşik 50 ms'dir; burada yalnızca kare büyüyen bir hesap yakalanır.
    expect(elapsed).toBeLessThan(1000);
  });

  it('her gün başlığında ilin adı yazar', () => {
    const book = yearBook(2026, fullJournal(() => ['2026-05-01']));
    expect(allDays(book).map(({ title }) => title).sort()).toEqual(provinces.map(({ name }) => `1 Mayıs · ${name}`).sort());
  });
});
