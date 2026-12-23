import { describe, expect, it } from 'vitest';
import { atlasByPlate } from '../../data/atlas';
import { createTrip, newId, updateTrip, type Journal, type Trip } from './model';
import { SAMPLE_JOURNAL, SAMPLE_TRIP_IDS, SAMPLE_TRIP_JOURNAL, deepFreeze, journalWith, recordKeys } from './sampleJournal.testHelper';
import { tripRange } from './sections';
import { tripDatesProblem, tripPreview } from './tripForm';
import { isCounted, randomOf, randomRange, randomTripJournal, slowTripOf } from './tripJournals.testHelper';
import { tripBook } from './trips';

const SOURCE = atlasByPlate;
const NOW = Date.UTC(2026, 11, 23);
const [A, B, C] = ['gtest01', 'gtest02', 'gtest03'];
const [place, secondPlace] = recordKeys(6, 'yer');
const trip = (name: string, start: string, end: string): Trip => ({ name, start, end });
const preview = (journal: Journal, id: string | undefined, start: string, end: string) => tripPreview(journal, id, { start, end }, SOURCE);

describe('tarih aralığının uygunluğu', () => {
  it.each([
    ['', '', undefined],
    ['2026-07-12', '2026-07-12', undefined],
    ['2028-01-01', '2028-12-31', undefined],
    ['2026-07-12', '', 'incomplete'],
    ['', '2026-07-12', 'incomplete'],
    ['2026-07-12', '2026-07-11', 'reversed'],
    ['2026-07-12', '0202-07-13', 'reversed'],
    ['2026-01-01', '2027-01-02', 'too-long'],
    ['0026-07-12', '2026-07-12', 'too-long'],
    ['1899-12-30', '1900-01-02', 'outside'],
    ['2100-12-31', '2101-01-01', 'outside'],
    ['2026-02-29', '2026-03-01', 'outside'],
  ])('%j – %j: %s', (start, end, problem) => {
    expect(tripDatesProblem({ start, end })).toBe(problem);
    // Defterin kabul ettiği aralıkla aynı kural.
    expect(tripRange(start || undefined, end || undefined) !== undefined).toBe(problem === undefined);
  });
});

describe('kaydedilince girecek ziyaretler', () => {
  it('örnek defterde yeni gezi ve düzenlenen gezi', () => {
    expect(preview(SAMPLE_JOURNAL, undefined, '2026-07-12', '2026-07-16')).toEqual({ visits: 18, overlaps: [] });
    expect(preview(SAMPLE_TRIP_JOURNAL, undefined, '2026-11-14', '2026-11-15')?.visits).toBe(13);
    expect(preview(SAMPLE_TRIP_JOURNAL, SAMPLE_TRIP_IDS.karadeniz, '2026-07-12', '2026-07-14')).toEqual({ visits: 15, overlaps: [] });
    expect(preview(SAMPLE_TRIP_JOURNAL, undefined, '2024-01-01', '2024-01-05')).toEqual({ visits: 0, overlaps: [] });
  });

  it('tarihler boşken ya da uygunsuzken yoktur', () => {
    expect([preview(SAMPLE_JOURNAL, undefined, '', ''), preview(SAMPLE_JOURNAL, undefined, '2026-07-12', ''), preview(SAMPLE_JOURNAL, undefined, '2026-07-12', '2026-07-01')]).toEqual([undefined, undefined, undefined]);
  });

  it('ziyaret sayılır, kayıt değil; elle başka yere bağlı ve tarihsiz ziyaretler sayılmaz', () => {
    const journal = deepFreeze(
      journalWith(
        {
          [place]: ['2026-07-01', '2026-07-01', { date: '2026-07-01', trip: 'none' }, { date: '2026-07-01', trip: B }, { trip: A }],
          [secondPlace]: [{ date: '2026-07-01', trip: A }, { date: '2020-01-01', trip: A }],
        },
        { trips: { [A]: trip('a', '2026-01-01', '2026-01-02'), [B]: trip('b', '2026-02-01', '2026-02-02') } },
      ),
    );
    expect(preview(journal, undefined, '2026-07-01', '2026-07-01')?.visits).toBe(2);
    expect(preview(journal, A, '2026-07-01', '2026-07-01')?.visits).toBe(3);
  });

  it('rastgele defterlerde gerçekten kaydedildikten sonraki sayı ve gün dağılımıyla aynıdır', () => {
    const random = randomOf(41);
    let overlapping = 0;
    for (let round = 0; round < 1000; round += 1) {
      const journal = deepFreeze(randomTripJournal(random));
      const range = randomRange(random);
      const ids = Object.keys(journal.trips ?? {});
      const edited = random() < 0.5 ? ids[Math.floor(random() * ids.length)] : undefined;
      const id = edited ?? newId(journal, 'g', NOW);
      const saved = edited ? updateTrip(journal, id, { name: 'Form', ...range }) : createTrip(journal, id, { name: 'Form', ...range });
      const inRange = (date: string | undefined) => date !== undefined && date >= range.start && date <= range.end;
      const read = tripPreview(journal, edited, range, SOURCE);
      expect(read?.visits).toBe((tripBook(saved, SOURCE).byTrip.get(id) ?? []).filter(({ visit }) => inRange(visit.date)).length);
      // Aynı sayı, yavaş hesapla.
      const slow = Object.entries(saved.entries).flatMap(([key, { visits = [] }]) => (isCounted(key) ? visits : []));
      expect(read?.visits).toBe(slow.filter((visit) => inRange(visit.date) && slowTripOf(saved, visit) === id).length);
      // Ortak günler gün gün sayılır; kazanan kaydedilmiş defterdeki gezidir.
      const days = Array.from({ length: 9 }, (_, index) => new Date(Date.parse(range.start) + index * 86_400_000).toISOString().slice(0, 10)).filter(inRange);
      const expected = ids
        .filter((other) => other !== id)
        .flatMap((other) => {
          const { name, start = '9999', end = '' } = saved.trips?.[other] ?? { name: '' };
          const shared = days.filter((date) => date >= start && date <= end);
          const winners = [...new Set(shared.map((date) => slowTripOf(saved, { date })))];
          return shared.length === 0
            ? []
            : [{ id: other, name, days: shared.length, winners: winners.map((winner) => (winner === id ? null : saved.trips?.[winner ?? '']?.name)) }];
        });
      const byId = <T extends { id: string }>(list: readonly T[] = []) => [...list].sort((a, b) => (a.id < b.id ? -1 : 1));
      expect(byId(read?.overlaps)).toEqual(byId(expected));
      overlapping += expected.length;
    }
    expect(overlapping).toBeGreaterThan(200);
  });
});

describe('çakışan geziler', () => {
  const kapadokya = trip('Kapadokya', '2026-04-22', '2026-04-26');

  it('ortak gün sayısı ve o günleri alacak gezi', () => {
    const journal = journalWith({}, { trips: { [A]: kapadokya } });
    // Sonra başlayan form gezisi alır.
    expect(preview(journal, undefined, '2026-04-25', '2026-04-30')?.overlaps).toEqual([{ id: A, name: 'Kapadokya', days: 2, winners: [null] }]);
    // Önce başlayan form gezisi veremez.
    expect(preview(journal, undefined, '2026-04-20', '2026-04-30')?.overlaps).toEqual([{ id: A, name: 'Kapadokya', days: 5, winners: ['Kapadokya'] }]);
    // Ortak uç gün.
    expect(preview(journal, undefined, '2026-04-26', '2026-04-27')?.overlaps).toMatchObject([{ days: 1 }]);
    expect(preview(journal, undefined, '2026-04-27', '2026-04-28')?.overlaps).toEqual([]);
  });

  it('aynı gün başlayanlarda erken biten; aralık aynıysa eski gezi alır', () => {
    const journal = journalWith({}, { trips: { gmja3k2x1: kapadokya } });
    expect(preview(journal, undefined, '2026-04-22', '2026-04-24')?.overlaps).toMatchObject([{ days: 3, winners: [null] }]);
    expect(preview(journal, undefined, '2026-04-22', '2026-04-28')?.overlaps).toMatchObject([{ days: 5, winners: ['Kapadokya'] }]);
    expect(preview(journal, undefined, '2026-04-22', '2026-04-26')?.overlaps).toMatchObject([{ days: 5, winners: ['Kapadokya'] }]);
  });

  it('üç gezide ortak günler iki geziye dağılabilir; geziler başlangıç, kazananlar gün sırasındadır', () => {
    const journal = journalWith({}, { trips: { [C]: trip('Geç', '2026-07-08', '2026-07-12'), [B]: trip('Uzun', '2026-07-01', '2026-07-31') } });
    expect(preview(journal, undefined, '2026-07-05', '2026-07-10')?.overlaps).toEqual([
      { id: B, name: 'Uzun', days: 6, winners: [null, 'Geç'] },
      { id: C, name: 'Geç', days: 3, winners: ['Geç'] },
    ]);
  });

  it('düzenlenen gezinin eski aralığı çakışma sayılmaz', () => {
    const journal = journalWith({}, { trips: { [A]: kapadokya } });
    expect(preview(journal, A, '2026-04-22', '2026-04-27')?.overlaps).toEqual([]);
  });
});
