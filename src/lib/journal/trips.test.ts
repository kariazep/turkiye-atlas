import { describe, expect, it } from 'vitest';
import { atlasByPlate } from '../../data/atlas';
import { provinces as allProvinces } from '../../data/provinces';
import { formatDateRangeTr } from '../turkish';
import { dateOfDay, dayNumber } from './dates';
import { calendarDay, calendarMonth, calendarYears } from './tripCalendar';
import { tripPreview } from './tripForm';
import { UNKNOWN_TRIP, isCounted, randomOf, randomTripJournal, slowTripOf } from './tripJournals.testHelper';
import {
  TRIP_BY_DATE,
  tripBook,
  tripChoice,
  tripOfVisit,
  tripPatch,
  tripSections,
  tripSummary,
  tripTimeline,
  tripsForRoute,
  undatedLinks,
  undatedRecordCount,
  type LooseDays,
  type TripSummary,
  type TripTimeline,
} from './trips';
import { EMPTY_JOURNAL, NO_TRIP, updateVisit, type Journal, type Trip, type Visit } from './model';
import {
  SAMPLE_JOURNAL,
  SAMPLE_TODAY,
  SAMPLE_TRIP_IDS,
  SAMPLE_TRIP_JOURNAL,
  deepFreeze,
  journalWith,
  recordKeys,
  shuffled,
} from './sampleJournal.testHelper';
import { yearSummaries } from './years';

const SOURCE = atlasByPlate;
const [A, B, C] = ['gtest01', 'gtest02', 'gtest03'];
const [ANKARA, ELAZIG, TRABZON] = [6, 23, 61];
const [place, secondPlace] = recordKeys(ANKARA, 'yer');
const [food] = recordKeys(ANKARA, 'lezzet');
const [trabzonPlace] = recordKeys(TRABZON, 'yer');
const [venue] = recordKeys(ELAZIG, 'mekan');

const plateName = (plate: number) => allProvinces.find((province) => province.plate === plate)?.name;
const provinceText = (plates: readonly number[]) => (plates.length === 1 ? plateName(plates[0]) : `${plates.length} il`);
const trip = (name: string, start?: string, end = start): Trip => ({ name, ...(start !== undefined && { start, end }) });
const withTrips = (entries: Parameters<typeof journalWith>[0], trips: Journal['trips']) => deepFreeze(journalWith(entries, { trips }));

// Çizelgenin satırları, okunur metin olarak.
const looseText = ({ start, end, provinces, records, allExcluded }: LooseDays) =>
  `${formatDateRangeTr(start, end)}: ${provinceText(provinces)}, ${records}${allExcluded ? ', hepsi hariç' : ''}`;
const tripText = ({ trip: { name }, provinces, records }: TripSummary) => (records > 0 ? `${name}: ${provinceText(provinces)}, ${records}` : name);
const outline = ({ planned, years, undated }: TripTimeline) => [
  ...planned.map((summary) => `plan ${tripText(summary)}`),
  ...years.flatMap(({ year, rows }) => rows.map((row) => `${year} ${row.kind === 'trip' ? tripText(row.summary) : looseText(row.days)}`)),
  ...undated.map((summary) => `tarihsiz ${tripText(summary)}`),
];
const outlineOf = (journal: Journal, today = SAMPLE_TODAY) => outline(tripTimeline(journal, today, SOURCE));

describe('örnek defter', () => {
  it('çizelge: satırlar, sıra ve sayılar', () => {
    expect(outlineOf(SAMPLE_TRIP_JOURNAL)).toEqual([
      'plan Nemrut hafta sonu',
      '2026 14 – 15.11.2026: Gaziantep, 13',
      '2026 05.09.2026: Malatya, 3',
      '2026 14.08.2026: Elazığ, 4',
      '2026 Karadeniz 2026: 3 il, 18',
      '2026 Kapadokya: 4 il, 26',
      '2025 23.12.2025: Elazığ, 2',
      '2025 28 – 31.10.2025: 3 il, 21',
      '2025 19 – 20.07.2025: 2 il, 7',
      '2025 03.05.2025: Elazığ, 3',
    ]);
    const { trips, tripDays, planned } = tripTimeline(SAMPLE_TRIP_JOURNAL, SAMPLE_TODAY, SOURCE);
    expect([trips, tripDays, planned[0].stops, planned[0].visits]).toEqual([3, 19, 5, 0]);
    expect(yearSummaries(SAMPLE_TRIP_JOURNAL, atlasByPlate, atlasByPlate).reduce((sum, year) => sum + year.tripDays, 0)).toBe(tripDays);
  });

  it('gezilerin sayıları', () => {
    expect(tripSummary(SAMPLE_TRIP_JOURNAL, SAMPLE_TRIP_IDS.karadeniz, SOURCE)).toMatchObject({
      days: 3,
      provinces: [8, 53, 61],
      places: 11,
      foods: 7,
      venues: 0,
      records: 18,
      visits: 18,
      stops: 0,
    });
    expect(tripSummary(SAMPLE_TRIP_JOURNAL, SAMPLE_TRIP_IDS.kapadokya, SOURCE)).toMatchObject({ days: 4, places: 17, foods: 9, venues: 0 });
    expect(tripSummary(SAMPLE_TRIP_JOURNAL, 'gyok0001', SOURCE)).toBeUndefined();
  });

  it('gün bölümleri: gün numarası, il ve satır sayısı; gün içinde yer, lezzet, mekân, sonra ad', () => {
    const sections = tripSections(SAMPLE_TRIP_JOURNAL, SAMPLE_TRIP_IDS.karadeniz, SOURCE);
    expect(sections.map(({ date, dayOfTrip, provinces, records }) => [dayOfTrip, date, provinces, records.length])).toEqual([
      [1, '2026-07-12', [61], 7],
      [3, '2026-07-14', [53], 8],
      [5, '2026-07-16', [8], 3],
    ]);
    for (const { records } of sections) {
      const order = records.map(({ type, record }) => ({ type: ['yer', 'lezzet', 'mekan'].indexOf(type), name: record.name }));
      expect(order).toEqual([...order].sort((a, b) => a.type - b.type || a.name.localeCompare(b.name, 'tr')));
    }
  });

  it('gezisiz örnek defterde bütün günler gezisizdir', () => {
    expect(outlineOf(SAMPLE_JOURNAL).filter((row) => row.includes('Karadeniz'))).toEqual([]);
    expect(outlineOf(SAMPLE_JOURNAL)).toHaveLength(12);
  });
});

describe('ziyaretin gezisi', () => {
  const covers = (trips: Record<string, Trip>, date = '2026-07-14') => tripOfVisit({ trips }, { date });

  it('çakışmada sonra başlayan, eşitse erken biten, o da eşitse kimliği küçük olan alır; dosya sırası önemsizdir', () => {
    const cases: [Record<string, Trip>, string][] = [
      [{ [A]: trip('a', '2026-07-01', '2026-07-31'), [B]: trip('b', '2026-07-10', '2026-07-31'), [C]: trip('c', '2026-07-05', '2026-07-15') }, B],
      [{ [A]: trip('a', '2026-07-10', '2026-07-31'), [B]: trip('b', '2026-07-10', '2026-07-20'), [C]: trip('c', '2026-07-10', '2026-07-25') }, B],
      [{ [C]: trip('c', '2026-07-10', '2026-07-20'), [B]: trip('b', '2026-07-10', '2026-07-20') }, B],
    ];
    for (const [trips, winner] of cases) {
      const entries = Object.entries(trips);
      for (let turn = 0; turn < entries.length; turn += 1) {
        const rotated = [...entries.slice(turn), ...entries.slice(0, turn)];
        expect(covers(Object.fromEntries(rotated))).toBe(winner);
        expect(covers(Object.fromEntries(rotated.reverse()))).toBe(winner);
      }
    }
    const journal = withTrips({ [place]: ['2026-07-14'] }, cases[0][0]);
    expect([A, B, C].map((id) => tripSummary(journal, id, SOURCE)?.visits)).toEqual([0, 1, 0]);
  });

  it('elle bağ tarihten üstündür; "none" hiçbir geziye girmez; silinmiş gezi tarih kuralına döner', () => {
    const journal = { trips: { [A]: trip('a', '2026-07-12', '2026-07-16'), [B]: trip('b') } };
    expect(tripOfVisit(journal, { date: '2026-07-14' })).toBe(A);
    expect(tripOfVisit(journal, { date: '2026-07-14', trip: B })).toBe(B);
    expect(tripOfVisit(journal, { date: '2020-01-01', trip: A })).toBe(A);
    expect(tripOfVisit(journal, { date: '2026-07-14', trip: NO_TRIP })).toBeUndefined();
    expect(tripOfVisit(journal, { date: '2026-07-14', trip: UNKNOWN_TRIP })).toBe(A);
    expect(tripOfVisit(journal, { date: '2026-07-14', trip: 'constructor' })).toBe(A);
    expect(tripOfVisit(EMPTY_JOURNAL, { date: '2026-07-14', trip: A })).toBeUndefined();
  });

  it('tarihsiz ziyaret yalnızca elle bağla girer', () => {
    const journal = { trips: { [A]: trip('a', '2026-07-12', '2026-07-16') } };
    expect([{}, { trip: A }, { trip: NO_TRIP }, { trip: UNKNOWN_TRIP }].map((visit) => tripOfVisit(journal, visit))).toEqual([undefined, A, undefined, undefined]);
  });
});

describe('rastgele defterler', () => {
  it('1.000 defterde her ziyaret en çok bir gezidedir ve sayılar ayrı yazılmış yavaş hesapla aynıdır', () => {
    const random = randomOf(16);
    let placedInTrips = 0;
    for (let round = 0; round < 1000; round += 1) {
      const journal = randomTripJournal(random);
      const visits = Object.entries(journal.entries).flatMap(([key, { visits: list = [] }]) =>
        isCounted(key) ? list.map((visit) => ({ key, visit, owner: slowTripOf(journal, visit) })) : [],
      );
      let total = 0;
      for (const id of Object.keys(journal.trips ?? {})) {
        const mine = visits.filter(({ owner }) => owner === id);
        const distinct = <T,>(values: T[]) => [...new Set(values)];
        const keys = distinct(mine.map(({ key }) => key));
        const summary = tripSummary(journal, id, SOURCE);
        expect(summary).toMatchObject({
          visits: mine.length,
          records: keys.length,
          places: keys.filter((key) => key.startsWith('yer:')).length,
          foods: keys.filter((key) => key.startsWith('lezzet:')).length,
          venues: keys.filter((key) => key.startsWith('mekan:')).length,
          days: distinct(mine.flatMap(({ visit }) => visit.date ?? [])).length,
        });
        expect([...(summary?.provinces ?? [])].sort()).toEqual(distinct(keys.map((key) => Number(/:(\d+)-/.exec(key)?.[1]))).sort());
        const sections = tripSections(journal, id, SOURCE);
        expect(sections.flatMap(({ records }) => records).reduce((sum, { count }) => sum + count, 0)).toBe(mine.length);
        for (const { date, dayOfTrip, records } of sections) {
          const { start = '', end = '' } = journal.trips?.[id] ?? {};
          expect(dayOfTrip === undefined).toBe(date === undefined || start === '' || date < start || date > end);
          for (const { key, count, rating } of records) {
            const same = mine.filter((item) => item.key === key && item.visit.date === date).map(({ visit }) => visit.rating ?? 0);
            expect([count, rating ?? 0]).toEqual([same.length, Math.max(...same)]);
          }
        }
        total += mine.length;
      }
      placedInTrips += total;
      // Geri kalan her ziyaret gezisizdir; tarihli olanların günleri çizelgededir.
      const free = visits.filter(({ owner }) => owner === undefined);
      expect(total + free.length).toBe(visits.length);
      const freeDays = [...new Set(free.flatMap(({ visit }) => visit.date ?? []))].sort();
      const { loose } = tripBook(journal, SOURCE);
      expect(loose.flatMap(({ start, end }) => Array.from({ length: dayNumber(end) - dayNumber(start) + 1 }, (_, index) => dateOfDay(dayNumber(start) + index)))).toEqual(freeDays);
      for (const { start, end, records, allExcluded } of loose) {
        const inRow = free.filter(({ visit: { date } }) => date !== undefined && date >= start && date <= end);
        expect([records, allExcluded]).toEqual([new Set(inRow.map(({ key }) => key)).size, inRow.every(({ visit }) => visit.trip === NO_TRIP)]);
      }
    }
    expect(placedInTrips).toBeGreaterThan(5000);
  }, 30_000);

  it('kayıtların ve gezilerin dosyadaki sırası sonucu değiştirmez', () => {
    const random = randomOf(7);
    for (let round = 0; round < 50; round += 1) {
      const journal = randomTripJournal(random);
      const mixed = { ...shuffled(journal), ...(journal.trips && { trips: Object.fromEntries(Object.entries(journal.trips).reverse()) }) };
      expect(tripTimeline(mixed, '2027-12-25', SOURCE)).toEqual(tripTimeline(journal, '2027-12-25', SOURCE));
      expect(undatedLinks(mixed, 'gaaaa00', SOURCE)).toEqual(undatedLinks(journal, 'gaaaa00', SOURCE));
    }
  });
});

describe('gün numarası', () => {
  const numbers = (start: string, end: string, dates: string[]) =>
    tripSections(withTrips({ [place]: dates.map((date) => ({ date, trip: A })) }, { [A]: trip('a', start, end) }), A, SOURCE).map(({ dayOfTrip }) => dayOfTrip);

  it('iki uç dahildir; ay, yıl ve 29 Şubat sınırı doğru sayılır', () => {
    expect(numbers('2026-07-12', '2026-07-16', ['2026-07-11', '2026-07-12', '2026-07-16', '2026-07-17'])).toEqual([undefined, 1, 5, undefined]);
    expect(numbers('2026-12-30', '2027-01-02', ['2026-12-31', '2027-01-01', '2027-01-02'])).toEqual([2, 3, 4]);
    expect(numbers('2028-02-28', '2028-03-01', ['2028-02-28', '2028-02-29', '2028-03-01'])).toEqual([1, 2, 3]);
    expect(numbers('2027-02-28', '2027-03-01', ['2027-02-28', '2027-03-01'])).toEqual([1, 2]);
    expect(numbers('2028-01-01', '2028-12-31', ['2028-12-31'])).toEqual([366]);
  });

  it('saatlerin değiştiği günlerde de tam sayıdır', () => {
    // Avrupa ve Amerika'nın ileri ve geri alma günleri.
    expect(numbers('2015-03-01', '2015-11-30', ['2015-03-08', '2015-03-29', '2015-03-30', '2015-10-25', '2015-11-08', '2015-11-09'])).toEqual([8, 29, 30, 239, 253, 254]);
  });
});

describe('geziye bağlı olmayan günler', () => {
  it('ardışık günler tek satırdır; boş gün ayırır; ay ve yıl sonunu aşan satır ilk günün yılındadır', () => {
    const journal = journalWith({ [place]: ['2026-07-30', '2026-07-31', '2026-08-01', '2026-08-03'], [food]: ['2026-12-31'], [trabzonPlace]: ['2027-01-01'] });
    expect(outlineOf(journal, '2027-06-01')).toEqual(['2026 31.12.2026 – 01.01.2027: 2 il, 2', '2026 03.08.2026: Ankara, 1', '2026 30.07 – 01.08.2026: Ankara, 1']);
  });

  it('araya yalnızca gezili ziyaret taşıyan gün girince ayrılır', () => {
    const journal = withTrips({ [place]: ['2026-07-01', '2026-07-02', '2026-07-03'] }, { [A]: trip('Gezi', '2026-07-02') });
    expect(outlineOf(journal)).toEqual(['2026 03.07.2026: Ankara, 1', '2026 Gezi: Ankara, 1', '2026 01.07.2026: Ankara, 1']);
  });

  it('aynı günde gezili ve gezisiz ziyaret varsa gün iki yerdedir; satır yalnızca gezisizleri sayar', () => {
    const journal = withTrips(
      { [place]: ['2026-07-02'], [food]: ['2026-07-02'], [trabzonPlace]: [{ date: '2026-07-02', trip: NO_TRIP }] },
      { [A]: trip('Gezi', '2026-07-02') },
    );
    expect(outlineOf(journal)).toEqual(['2026 Gezi: Ankara, 2', '2026 02.07.2026: Trabzon, 1, hepsi hariç']);
  });

  it('yalnızca bütün ziyaretleri "none" olan satır işaretlidir; silinmiş gezi bağı elle çıkarma değildir', () => {
    const rows = (visits: Visit[]) => tripBook(journalWith({ [place]: visits }), SOURCE).loose.map(({ allExcluded }) => allExcluded);
    const none = (date: string): Visit => ({ date, trip: NO_TRIP });
    expect(rows([none('2026-07-01'), none('2026-07-02')])).toEqual([true]);
    expect(rows([none('2026-07-01'), { date: '2026-07-02' }])).toEqual([false]);
    expect(rows([none('2026-07-01'), { date: '2026-07-01', trip: UNKNOWN_TRIP }])).toEqual([false]);
  });
});

describe('çizelgenin bölümleri', () => {
  it('yarın başlayan planlanandır, bugün başlayan yılındadır', () => {
    const journal = withTrips({}, { [A]: trip('Bugün', '2026-12-23', '2026-12-25'), [B]: trip('Yarın', '2026-12-24') });
    expect(outlineOf(journal, '2026-12-23')).toEqual(['plan Yarın', '2026 Bugün']);
    expect(outlineOf(journal, '2026-12-22')).toEqual(['plan Bugün', 'plan Yarın']);
    // Aynı defter, ertesi gün.
    expect(outlineOf(journal, '2026-12-24')).toEqual(['2026 Yarın', '2026 Bugün']);
  });

  it('planlananlar yakından uzağa, tarihsiz ve ziyaretsiz geziler sonda ada göre; tarihsiz ama ziyaretli gezi en sonda', () => {
    const journal = withTrips(
      { [place]: ['2026-05-01', { trip: 'gtest07' }], ['yer:23-kaldirilan-yer']: [{ trip: 'gtest08' }] },
      {
        gtest01: trip('Çorum'),
        gtest02: trip('Uzak', '2028-01-01'),
        gtest03: trip('Yakın', '2027-01-01'),
        gtest04: trip('Artvin'),
        gtest05: trip('Aynı gün B', '2027-01-01'),
        gtest07: trip('Eski gezi'),
        gtest08: trip('Dağ'),
      },
    );
    expect(outlineOf(journal)).toEqual([
      'plan Aynı gün B',
      'plan Yakın',
      'plan Uzak',
      'plan Artvin',
      'plan Çorum',
      'plan Dağ',
      '2026 01.05.2026: Ankara, 1',
      'tarihsiz Eski gezi: Ankara, 1',
    ]);
  });

  it('elle bağlanmış ziyareti olan gelecekteki gezi de planlanandır', () => {
    const journal = withTrips({ [place]: [{ date: '2026-05-01', trip: A }] }, { [A]: trip('Yarın', '2026-12-24') });
    expect(outlineOf(journal)).toEqual(['plan Yarın: Ankara, 1']);
  });

  it('gezi başlangıç yılına yazılır; aynı gün başlayanlarda gezi önce, geziler ada göre', () => {
    const journal = withTrips(
      { [place]: [{ date: '2026-03-01', trip: NO_TRIP }] },
      { [A]: trip('Zonguldak', '2026-03-01'), [B]: trip('Çanakkale', '2026-03-01'), [C]: trip('Yılbaşı', '2025-12-30', '2026-01-02') },
    );
    expect(outlineOf(journal)).toEqual(['2026 Çanakkale', '2026 Zonguldak', '2026 01.03.2026: Ankara, 1, hepsi hariç', '2025 Yılbaşı']);
  });

  it('boş defterde ve yalnızca tarihsiz ziyaretli defterde satır yoktur', () => {
    for (const journal of [EMPTY_JOURNAL, journalWith({ [place]: [undefined] })]) {
      expect(tripTimeline(journal, SAMPLE_TODAY, SOURCE)).toEqual({ trips: 0, tripDays: 0, planned: [], years: [], undated: [] });
    }
  });

  it('rota için geziler: planlananlar önce, sonra yeniden eskiye, tarihsizler sonda', () => {
    const journal = withTrips(
      { [place]: [{ trip: C }] },
      { [A]: trip('Eski', '2025-01-01'), [B]: trip('Yeni', '2026-01-01'), [C]: trip('Tarihsiz'), gtest04: trip('Plan', '2027-01-01'), gtest05: trip('Fikir') },
    );
    expect(tripsForRoute(journal, SAMPLE_TODAY, SOURCE).map(({ trip: { name } }) => name)).toEqual(['Plan', 'Fikir', 'Yeni', 'Eski', 'Tarihsiz']);
  });

  it('atlasta karşılığı olmayan durak sayılmaz', () => {
    const journal = withTrips({}, { [A]: { name: 'Rota', route: { stops: [place, 'yer:23-kaldirilan-yer', secondPlace] } } });
    expect(tripSummary(journal, A, SOURCE)?.stops).toBe(2);
  });
});

describe('gün bölümleri', () => {
  it('iki günde gidilen kayıt iki bölümdedir, bir kayıt sayılır; aynı günün iki ziyareti tek satır, en yüksek puanladır', () => {
    const journal = withTrips(
      { [place]: [{ date: '2026-07-01', rating: 5 }, { date: '2026-07-01', rating: 3 }, { date: '2026-07-02', rating: 2 }, '2026-07-02'] },
      { [A]: trip('Gezi', '2026-07-01', '2026-07-02') },
    );
    expect(tripSections(journal, A, SOURCE).map(({ records }) => records.map(({ key, count, rating }) => [key, count, rating]))).toEqual([
      [[place, 2, 5]],
      [[place, 2, 2]],
    ]);
    expect(tripSummary(journal, A, SOURCE)).toMatchObject({ records: 1, visits: 4, days: 2 });
  });

  it('aralık dışından bağlanan gün tarih sırasındadır ve numarasızdır; tarihsizler sondadır', () => {
    const journal = withTrips(
      { [place]: ['2026-07-02', { trip: A }], [food]: [{ date: '2026-07-20', trip: A }], [trabzonPlace]: [{ date: '2026-06-01', trip: A }], [venue]: [{ date: '2026-06-01', trip: A }] },
      { [A]: trip('Gezi', '2026-07-01', '2026-07-05') },
    );
    expect(tripSections(journal, A, SOURCE).map(({ date, dayOfTrip, provinces }) => [date, dayOfTrip, provinces])).toEqual([
      ['2026-06-01', undefined, [ELAZIG, TRABZON]],
      ['2026-07-02', 2, [ANKARA]],
      ['2026-07-20', undefined, [ANKARA]],
      [undefined, undefined, [ANKARA]],
    ]);
  });

  it('tarihsiz gezide hiçbir gün numaralı değildir; ziyareti olmayan ve bilinmeyen gezide bölüm yoktur', () => {
    const journal = withTrips({ [place]: [{ date: '2026-07-02', trip: A }] }, { [A]: trip('Gezi'), [B]: trip('Boş') });
    expect(tripSections(journal, A, SOURCE).map(({ dayOfTrip }) => dayOfTrip)).toEqual([undefined]);
    expect([tripSections(journal, B, SOURCE), tripSections(journal, 'constructor', SOURCE)]).toEqual([[], []]);
  });

  it('atlastan düşmüş kayıt ve “Ne alınır” hiçbir sayıya girmez, gün açmaz', () => {
    const buy = `alinir:${atlasByPlate[ELAZIG].buys?.[0].id ?? ''}`;
    const journal = withTrips({ 'yer:23-kaldirilan-yer': ['2026-07-01', undefined], [buy]: ['2026-07-02'] }, { [A]: trip('Gezi', '2026-07-01', '2026-07-01') });
    expect(tripSummary(journal, A, SOURCE)).toMatchObject({ visits: 0, records: 0, days: 0 });
    expect(tripSections(journal, A, SOURCE)).toEqual([]);
    expect(tripTimeline(journal, SAMPLE_TODAY, SOURCE).tripDays).toBe(0);
    expect(outlineOf(journal)).toEqual(['2026 Gezi']);
    expect(calendarMonth(journal, { year: 2026, month: 7 }, SOURCE).days.filter(({ records }) => records > 0)).toEqual([]);
    expect([undatedRecordCount(journal, SOURCE), tripPreview(journal, A, { start: '2026-07-01', end: '2026-07-02' }, SOURCE)?.visits]).toEqual([0, 0]);
  });
});

describe('tarihsiz ziyaretleri bağlama', () => {
  const trips = { [A]: trip('Gezi', '2026-07-01'), [B]: trip('Öteki') };

  it('gezidekiler ve il adına göre eklenebilecekler; başka geziye bağlı olan iki listede de yoktur', () => {
    const journal = withTrips(
      {
        [venue]: [{ trip: A }],
        [trabzonPlace]: [{ trip: B }, { trip: UNKNOWN_TRIP }],
        [food]: [{ trip: NO_TRIP }],
        [place]: ['2026-07-01', { note: 'Kışın' }, {}],
      },
      trips,
    );
    const rows = (list: readonly { key: string; index: number; note: string | undefined; number: number; total: number }[]) =>
      list.map(({ key, index, note, number, total }) => [key, index, note, number, total]);
    const { linked, available } = undatedLinks(journal, A, SOURCE);
    expect(rows(linked)).toEqual([[venue, 0, undefined, 1, 1]]);
    expect(available.map(({ plate, visits }) => [plate, rows(visits)])).toEqual([
      [ANKARA, [[place, 1, 'Kışın', 1, 2], [place, 2, undefined, 2, 2], [food, 0, undefined, 1, 1]]],
      [TRABZON, [[trabzonPlace, 1, undefined, 2, 2]]],
    ]);
    expect(undatedRecordCount(journal, SOURCE)).toBe(4);
  });

  it('aynı kaydın iki tarihsiz ziyareti ayrı ayrı bağlanır; sıra numarası bağlanınca değişmez', () => {
    const id = place.slice('yer:'.length);
    const journal = withTrips({ [place]: [undefined, undefined] }, trips);
    const next = updateVisit(journal, 'yer', id, 1, { trip: A }, SAMPLE_TODAY);
    const { linked, available } = undatedLinks(next, A, SOURCE);
    expect(linked.map(({ index, number }) => [index, number])).toEqual([[1, 2]]);
    expect(available.flatMap(({ visits }) => visits.map(({ index, number }) => [index, number]))).toEqual([[0, 1]]);
    expect(tripSummary(next, A, SOURCE)).toMatchObject({ visits: 1, records: 1, days: 0 });
  });

  it('örnek defterde 16 tarihsiz kayıt vardır; hepsi başka geziye bağlıysa liste boştur', () => {
    expect(undatedRecordCount(SAMPLE_TRIP_JOURNAL, SOURCE)).toBe(16);
    expect(undatedLinks(withTrips({ [place]: [{ trip: B }] }, trips), A, SOURCE)).toEqual({ linked: [], available: [] });
  });
});

describe('ziyaret formundaki gezi seçenekleri', () => {
  const trips = {
    [A]: trip('Karadeniz', '2026-07-12', '2026-07-16'),
    [B]: trip('Kapadokya', '2026-04-22', '2026-04-26'),
    [C]: trip('Van'),
    gtest04: trip('Artvin'),
    gtest05: trip('Nemrut', '2027-04-10'),
  };
  const choice = (visit: Visit) => {
    const read = tripChoice({ trips }, visit);
    return { value: read?.value, options: read?.options.map((option) => (option.kind === 'none' ? 'hiçbiri' : `${option.kind}:${option.name}`)) };
  };

  it('tarihe göre olan, hiçbiri, öteki geziler yeniden eskiye, tarihsizler sonda ada göre', () => {
    expect(choice({ date: '2026-07-14' })).toEqual({
      value: TRIP_BY_DATE,
      options: ['date:Karadeniz', 'hiçbiri', 'trip:Nemrut', 'trip:Kapadokya', 'trip:Artvin', 'trip:Van'],
    });
  });

  it('tarihe göre gezi yoksa "hiçbiri" yalnızca zaten seçiliyse vardır', () => {
    const rest = ['trip:Nemrut', 'trip:Karadeniz', 'trip:Kapadokya', 'trip:Artvin', 'trip:Van'];
    expect(choice({ date: '2026-08-01' })).toEqual({ value: TRIP_BY_DATE, options: ['date:undefined', ...rest] });
    expect(choice({})).toEqual({ value: TRIP_BY_DATE, options: ['date:undefined', ...rest] });
    expect(choice({ trip: NO_TRIP })).toEqual({ value: NO_TRIP, options: ['date:undefined', 'hiçbiri', ...rest] });
  });

  it('elle seçim durur; bağ tarihe göre gelen ya da artık olmayan geziyi gösteriyorsa ilk seçenek seçilidir', () => {
    expect(choice({ date: '2026-07-14', trip: B }).value).toBe(B);
    expect(choice({ trip: A }).value).toBe(A);
    expect(choice({ date: '2026-07-14', trip: A }).value).toBe(TRIP_BY_DATE);
    expect(choice({ date: '2026-07-14', trip: UNKNOWN_TRIP }).value).toBe(TRIP_BY_DATE);
  });

  it('gezi yokken alan yoktur', () => {
    expect(tripChoice(EMPTY_JOURNAL, { date: '2026-07-14' })).toBeUndefined();
  });

  it('rastgele defterlerde seçili değer hep seçeneklerdedir, değerler yinelenmez ve seçmek o geziyi verir', () => {
    const random = randomOf(11);
    for (let round = 0; round < 200; round += 1) {
      const journal = randomTripJournal(random);
      const key = Object.keys(journal.entries).find((name) => name.startsWith('yer:'));
      const visit = key && journal.entries[key].visits?.[0];
      const read = visit && tripChoice(journal, visit);
      if (!visit || !read || !key) {
        continue;
      }
      const values = read.options.map(({ value }) => value);
      expect(values).toContain(read.value);
      expect(new Set(values).size).toBe(values.length);
      // Seçili çizilen seçenek, ziyaretin gerçek gezisidir.
      const real = tripOfVisit(journal, visit);
      expect(read.value).toBe(visit.trip === NO_TRIP ? NO_TRIP : real === tripOfVisit(journal, { date: visit.date }) ? TRIP_BY_DATE : real);
      for (const value of values) {
        const chosen = updateVisit(journal, 'yer', key.slice(4), 0, { trip: tripPatch(value) }, '2100-01-01');
        const after = chosen.entries[key].visits?.[0] ?? {};
        expect(tripChoice(chosen, after)?.value).toBe(value);
      }
    }
  });
});

describe('önbellek', () => {
  it('günden bağımsız hesap defter başına bir kez yapılır', () => {
    let reads = 0;
    const counting = (date: string): Visit => ({
      date,
      get trip() {
        reads += 1;
        return undefined;
      },
    });
    const journal = journalWith({}, { trips: { [A]: trip('Gezi', '2026-07-01', '2026-07-02') } });
    const watched: Journal = { ...journal, entries: { [place]: { visits: [counting('2026-07-01'), counting('2026-07-05')] } } };
    const first = tripTimeline(watched, '2026-06-30', SOURCE);
    const afterFirst = reads;
    expect(afterFirst).toBeGreaterThan(0);
    const second = tripTimeline(watched, '2026-07-01', SOURCE);
    tripSummary(watched, A, SOURCE);
    tripSections(watched, A, SOURCE);
    calendarMonth(watched, { year: 2026, month: 7 }, SOURCE);
    calendarDay(watched, '2026-07-01', SOURCE);
    calendarYears(watched, '2026-07-01', 2026, SOURCE);
    expect(reads).toBe(afterFirst);
    // Planlanan ayrımı önbellekten gelmez.
    expect([first.planned.length, second.planned.length]).toEqual([1, 0]);
  });
});
