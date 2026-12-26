// Widget özeti: il sayısı Harita ekranınınki, günler Yakınımda'daki günün kaydıdır; dosya küçük kalır.
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { atlasByPlate } from '../../data/atlas/index.ts';
import type { AtlasFiles } from '../../data/atlas/types';
import { provinces } from '../../data/provinces.ts';
import { MapScreen } from '../../screens/MapScreen';
import { discoverCandidates, recordOfTheDay } from '../discover';
import { readyState } from '../journal/controller';
import { dateOfDay, dayNumber, daysInMonth } from '../journal/dates';
import { EMPTY_JOURNAL, entryKey, setClosed, type Journal } from '../journal/model';
import { JournalProvider } from '../journal/react';
import { SAMPLE_JOURNAL, SAMPLE_TRIP_JOURNAL, deepFreeze, fullJournal, journalWith, recordKeys } from '../journal/sampleJournal.testHelper';
import { THEMES } from '../prefs/prefs';
import { formatRoute, parseRoute } from '../route';
import { buildWidgetSummary, paintedPlates, summaryText } from './summary';
import type { WidgetDay } from './types';

afterEach(() => {
  vi.unstubAllEnvs();
});

// Özetin işlevi, atlasın yerine verilen örnekle. Özet atlası kendisi içe aktarır.
async function summaryIn(atlas: AtlasFiles) {
  vi.resetModules();
  vi.doMock('../../data/atlas/index.ts', async (importOriginal) => ({
    ...(await importOriginal<typeof import('../../data/atlas/index.ts')>()),
    atlasByPlate: atlas,
  }));
  try {
    const { buildWidgetSummary: build } = await import('./summary');
    return (journal: Journal, today = TODAY) => build({ journal, theme: 'light', today }, MAPS);
  } finally {
    vi.doUnmock('../../data/atlas/index.ts');
    vi.resetModules();
  }
}

const TODAY = '2026-12-24';
const MAPS = { light: 'harita-acik-0a1b2c3d.png', dark: 'harita-koyu-4e5f6a7b.png' };
const summaryOf = (journal: Journal, today = TODAY) => buildWidgetSummary({ journal, theme: 'light', today }, MAPS);

const OWN = 'yer:kmja3kb12';
const [castle, otherPlace] = recordKeys(23, 'yer');
const [artvinPlace] = recordKeys(8, 'yer');
const own = { [OWN]: { name: 'Dedemin bağı', province: 42 } };
const JOURNALS: Readonly<Record<string, Journal>> = {
  'boş defter': EMPTY_JOURNAL,
  'örnek defter': SAMPLE_JOURNAL,
  'gezili örnek defter': SAMPLE_TRIP_JOURNAL,
  'yalnızca istekler': { ...EMPTY_JOURNAL, entries: { [castle]: { wish: '2026-12-01' } } },
  'aynı ilde iki kayıt': journalWith({ [castle]: ['2026-12-01'], [otherPlace]: [undefined] }),
  'gidilmiş kendi yeri': journalWith({ [castle]: ['2026-12-01'], [OWN]: ['2026-12-02'] }, { own }),
  'gidilmemiş kendi yeri': journalWith({ [castle]: ['2026-12-01'] }, { own }),
  'kapandı dediğin kayıt': setClosed(journalWith({ [castle]: ['2026-12-01'], [artvinPlace]: ['2026-12-02'] }), castle, true),
  'atlastan düşmüş kayıt': journalWith({ 'yer:06-kaldirilan-yer': ['2026-12-01'], [castle]: ['2026-12-01'] }),
  'bütün atlas': fullJournal(() => ['2026-12-01']),
};

// Harita ekranının sayacı ve boyalı illeri.
function onMapScreen(journal: Journal): { count: string | undefined; plates: number[] } {
  const markup = renderToStaticMarkup(
    <JournalProvider initialState={readyState(journal)}>
      <MapScreen />
    </JournalProvider>,
  );
  return {
    count: />(\d+)\/81 İL</.exec(markup)?.[1],
    plates: [...markup.matchAll(/<path ([^>]*fill-accent[^>]*)>/g)].map(([, attributes]) => Number(/data-plate="(\d+)"/.exec(attributes)?.[1])),
  };
}

describe('il sayısı', () => {
  it.each(Object.entries(JOURNALS))('%s: Harita ekranındaki sayı ve boyalı illerle aynıdır', (_, journal) => {
    const screen = onMapScreen(journal);
    expect(summaryOf(journal).count).toBe(screen.count);
    expect(paintedPlates(journal)).toEqual(screen.plates);
  });

  it('kendi yerinin ili sayılır; kapandı dediğin kaydın ili kalır; atlastan düşmüş kayıt sayılmaz', () => {
    const counts = Object.fromEntries(Object.entries(JOURNALS).map(([name, journal]) => [name, summaryOf(journal).count]));
    expect(counts).toEqual({
      'boş defter': '0',
      'örnek defter': '15',
      'gezili örnek defter': '15',
      'yalnızca istekler': '0',
      'aynı ilde iki kayıt': '1',
      'gidilmiş kendi yeri': '2',
      'gidilmemiş kendi yeri': '1',
      'kapandı dediğin kayıt': '2',
      'atlastan düşmüş kayıt': '1',
      'bütün atlas': '81',
    });
  });
});

describe('metinler', () => {
  it('sayının çevresi ve okunuşu hazır metindir; okunuş Harita ekranının cümlesidir', () => {
    expect(buildWidgetSummary({ journal: SAMPLE_JOURNAL, theme: 'dark', today: TODAY }, MAPS)).toMatchObject({
      v: 1,
      theme: 'dark',
      count: '15',
      total: '/ 81',
      caption: 'ilde iz bıraktın',
      totalShort: '/ 81 il',
      countSpoken: '81 ilden 15 tanesinde iz bıraktın.',
      mapLight: MAPS.light,
      mapDark: MAPS.dark,
      dayLabel: 'GÜNÜN KAYDI',
    });
    expect(summaryOf(EMPTY_JOURNAL).countSpoken).toBe('81 ilden 0 tanesinde iz bıraktın.');
  });

  it('dosyada yalnızca sözleşmenin alanları vardır', () => {
    const summary = summaryOf(SAMPLE_TRIP_JOURNAL);
    expect(Object.keys(summary)).toEqual([
      'v', 'theme', 'count', 'total', 'caption', 'totalShort', 'countSpoken', 'mapLight', 'mapDark', 'dayLabel', 'days',
    ]);
    for (const day of summary.days) {
      expect(Object.keys(day)).toEqual(['date', 'name', 'meta', 'route']);
    }
    expect(JSON.parse(summaryText(summary))).toEqual(summary);
  });
});

// Takvimden, gün gün: yazılan işlevin gün hesabından bağımsız.
function calendarFrom(start: string, length: number): string[] {
  let [year, month, day] = start.split('-').map(Number);
  return Array.from({ length }, () => {
    const date = [String(year), String(month).padStart(2, '0'), String(day).padStart(2, '0')].join('-');
    day += 1;
    if (day > daysInMonth(year, month)) {
      [month, day] = [month + 1, 1];
    }
    if (month > 12) {
      [year, month] = [year + 1, 1];
    }
    return date;
  });
}

const provinceName = (plate: number) => provinces[plate - 1].name;

describe('günler', () => {
  it.each([
    ['yıl sonu', TODAY, '2027-02-21'],
    ['29 Şubat', '2028-01-15', '2028-03-14'],
    ['29 Şubatsız yıl', '2027-01-15', '2027-03-15'],
    ['yaz saatinin başlangıcı', '2027-03-01', '2027-04-29'],
    ['yaz saatinin bitişi', '2027-10-01', '2027-11-29'],
  ])('%s: bugünden başlayan 60 gün, atlamadan; her satır o günün kaydıdır', (_, today, last) => {
    const { days } = summaryOf(SAMPLE_JOURNAL, today);
    expect(days.map(({ date }) => date)).toEqual(calendarFrom(today, 60));
    expect(days.at(-1)?.date).toBe(last);
    for (const { date, name, route } of days) {
      const daily = recordOfTheDay(date, atlasByPlate);
      expect(name, date).toBe(daily?.record.name);
      expect(route.split('/').at(-1), date).toBe(daily?.record.id);
    }
  });

  it('telefonun saat dilimi günleri değiştirmez', () => {
    const offsets = new Set<number>();
    for (const zone of ['Europe/Berlin', 'America/New_York', 'Pacific/Kiritimati']) {
      vi.stubEnv('TZ', zone);
      offsets.add(new Date(2027, 2, 1).getTimezoneOffset());
      expect(summaryOf(EMPTY_JOURNAL, '2027-03-01').days.map(({ date }) => date), zone).toEqual(calendarFrom('2027-03-01', 60));
    }
    // Saat dilimi gerçekten değişti.
    expect(offsets.size).toBe(3);
  });

  // Günün kaydı aday sayısına ve durumuna bağlıdır; satırın yazımı atlas değiştikçe kaymayan, açık tek adaylı örnekle denenir.
  it('24.12.2026, tek aday Gümüşhane Kömesi: tarih, ad, türü ve ili, adres', async () => {
    const file = atlasByPlate[29];
    const foods = file.foods.filter(({ id }) => id === '29-gumushane-komesi').map((food) => ({ ...food, status: undefined }));
    const summary = await summaryIn({ 29: { ...file, places: [], foods } });
    expect(summary(EMPTY_JOURNAL).days[0]).toEqual({
      date: TODAY,
      name: 'Gümüşhane Kömesi',
      meta: 'Tatlı · Gümüşhane',
      route: 'il/29/lezzet/29-gumushane-komesi',
    });
  });

  // Kapatılan kayıt pencerede birden çok güne düşebilir; hangi günlere düştüğü aday sayısına bağlıdır.
  function expectOnlyItsDaysChange(before: readonly WidgetDay[], after: readonly WidgetDay[], closedRoute: string, atlas: AtlasFiles, closed: Journal['closed']) {
    expect(after.map(({ date }) => date)).toEqual(before.map(({ date }) => date));
    const isItsDay = (index: number) => before[index].route === closedRoute;
    for (const { date, name, route } of after.filter((_, index) => isItsDay(index))) {
      const daily = recordOfTheDay(date, atlas, closed);
      expect(name, date).toBe(daily?.record.name);
      expect(route.split('/').at(-1), date).toBe(daily?.record.id);
      expect(route, date).not.toBe(closedRoute);
    }
    expect(after.filter((_, index) => !isItsDay(index))).toEqual(before.filter((_, index) => !isItsDay(index)));
  }

  it('kapandı dediğin kaydın düştüğü her güne Yakınımda’daki kayıt gelir; öteki günler değişmez', () => {
    const before = summaryOf(EMPTY_JOURNAL).days;
    const closedRoute = before[before.findIndex(({ route }) => route.includes('/yer/'))].route;
    const { id } = parseRoute(`#/${closedRoute}`) as { id: string };
    const journal = setClosed(EMPTY_JOURNAL, entryKey('yer', id), true);
    expectOnlyItsDaysChange(before, summaryOf(journal).days, closedRoute, atlasByPlate, journal.closed);
  });

  it('60 güne yedi aday: kapandı dediğin yerin düştüğü günlerin hepsi değişir, ötekiler değişmez', async () => {
    const file = atlasByPlate[29];
    const places = file.places.slice(0, 3).map((place) => ({ ...place, status: undefined }));
    const foods = file.foods.slice(0, 4).map((food) => ({ ...food, status: undefined }));
    const atlas: AtlasFiles = { 29: { ...file, places, foods } };
    expect(discoverCandidates(atlas)).toHaveLength(7);
    const summary = await summaryIn(atlas);
    const before = summary(EMPTY_JOURNAL).days;
    // Kapandı notu yalnızca yer ve mekâna konur.
    for (const { id } of places) {
      const closedRoute = `il/29/yer/${id}`;
      expect(before.filter(({ route }) => route === closedRoute).length, id).toBeGreaterThan(1);
      const journal = setClosed(EMPTY_JOURNAL, entryKey('yer', id), true);
      expectOnlyItsDaysChange(before, summary(journal).days, closedRoute, atlas, journal.closed);
    }
  });

  it('kendi yerin günün kaydı olmaz: defter ne olursa olsun günler atlasınkidir', () => {
    expect(summaryOf(JOURNALS['gidilmiş kendi yeri']).days).toEqual(summaryOf(EMPTY_JOURNAL).days);
  });

  it('her satırın adresi kendi kaydına döner ve rotanın kendi yazımıdır; türü “diğer” olanın alt satırı yalnızca ilidir', async () => {
    // Atlasta “diğer” türünde kayıt yoktur: örnekte her ilin ilk yeri ve ilk lezzeti “diğer”dir.
    const atlas: AtlasFiles = Object.fromEntries(
      Object.entries(atlasByPlate).map(([plate, file]) => [
        plate,
        {
          ...file,
          places: file.places.map((place, index) => (index === 0 ? { ...place, kind: 'diger' as const } : place)),
          foods: file.foods.map((food, index) => (index === 0 ? { ...food, category: 'diger' as const } : food)),
        },
      ]),
    );
    const summary = await summaryIn(atlas);
    // Bütün adaylar yerine uzun bir gün aralığı: “diğer” türündeki yer ve lezzet de içinde.
    const starts = Array.from({ length: 25 }, (_, index) => dateOfDay(dayNumber(TODAY) + index * 60));
    const others = new Set<string>();
    for (const { date, name, meta, route } of starts.flatMap((start) => summary(EMPTY_JOURNAL, start).days)) {
      const parsed = parseRoute(`#/${route}`);
      const daily = recordOfTheDay(date, atlas);
      if (parsed.name !== 'record' || !daily) {
        throw new Error(`Kayıt adresi değil: ${route}`);
      }
      expect(parsed, date).toEqual({ name: 'record', plate: daily.plate, type: daily.type, id: daily.record.id });
      expect(formatRoute(parsed)).toBe(`#/${route}`);
      const kind = daily.type === 'yer' ? daily.record.kind : daily.record.category;
      if (kind === 'diger') {
        others.add(daily.type);
        expect(meta, name).toBe(provinceName(daily.plate));
      } else {
        expect(meta, name).toMatch(new RegExp(`^[^·]+ · ${provinceName(daily.plate)}$`));
        expect(meta, name).not.toContain('Diğer');
      }
    }
    expect([...others].sort()).toEqual(['lezzet', 'yer']);
  });

  it('önerilecek hiçbir kayıt kalmadıysa satır yazılmaz', () => {
    const closed = discoverCandidates(atlasByPlate).map(({ type, record }) => entryKey(type, record.id));
    expect(summaryOf({ ...EMPTY_JOURNAL, closed }).days).toEqual([]);
  });
});

// Özet her işaretten sonra yeniden kurulur; işaretin değiştirmediği günler baştan hesaplanmaz.
describe('60 günün belleği', () => {
  const marked = journalWith({ [castle]: ['2026-12-01'] });

  it('gün ve kapandı listesi aynıysa 60 günün listesi yeniden kurulmaz', () => {
    const { days } = summaryOf(EMPTY_JOURNAL);
    expect(summaryOf(marked).days).toBe(days);
    expect(buildWidgetSummary({ journal: SAMPLE_JOURNAL, theme: 'dark', today: TODAY }, { light: 'a', dark: 'b' }).days).toBe(days);
    const closed = setClosed(marked, castle, true);
    const withVisit = { ...closed, entries: SAMPLE_JOURNAL.entries };
    expect(summaryOf(withVisit).days).toBe(summaryOf(closed).days);
  });

  it('saklanan liste başka güne ya da başka kapandı listesine verilmez, hangi sırayla sorulursa sorulsun', () => {
    const [first, second] = summaryOf(EMPTY_JOURNAL).days.map(({ route }) => parseRoute(`#/${route}`) as { type: 'yer' | 'lezzet'; id: string });
    const closings = [undefined, [entryKey(first.type, first.id)], [entryKey(first.type, first.id), entryKey(second.type, second.id)], []];
    const requests = closings.flatMap((closed) => [TODAY, '2026-12-25', '2027-06-01'].map((today) => ({ closed, today })));
    for (const { closed, today } of [...requests, ...requests.toReversed(), ...requests]) {
      const journal: Journal = closed ? { ...marked, closed } : marked;
      expect(summaryOf(journal, today).days.map(({ name }) => name), `${today} ${closed}`).toEqual(
        calendarFrom(today, 60).map((date) => recordOfTheDay(date, atlasByPlate, closed)?.record.name),
      );
    }
  });

  it('saklanan liste değiştirilemez', () => {
    expect(Object.isFrozen(summaryOf(marked).days)).toBe(true);
  });
});

describe('dosyanın metni', () => {
  const sizeOf = (text: string) => new TextEncoder().encode(text).length;

  it('en uzun 60 günde 12 KB’ı aşmaz', () => {
    const start = dayNumber(TODAY);
    const rows = Array.from({ length: 20 }, (_, index) => summaryOf(EMPTY_JOURNAL, dateOfDay(start + index * 60)).days).flat();
    const sizes = rows.map((row) => sizeOf(JSON.stringify(row)));
    const windows = Array.from({ length: rows.length - 60 }, (_, index) => sizes.slice(index, index + 60).reduce((sum, size) => sum + size));
    const longest = windows.indexOf(Math.max(...windows));
    const size = sizeOf(summaryText(summaryOf(SAMPLE_JOURNAL, dateOfDay(start + longest))));
    expect(size).toBeGreaterThan(6 * 1024);
    expect(size).toBeLessThan(12 * 1024);
  });

  it('görünen bir şey değişmedikçe aynıdır: ikinci ziyaret, puan, not ve istek metni değiştirmez', () => {
    const textOf = (journal: Journal) => summaryText(summaryOf(journal));
    const once = journalWith({ [castle]: ['2026-12-01'] });
    const richer = journalWith(
      { [castle]: ['2026-12-01', { date: '2026-12-05', rating: 5, note: 'Yine geldik' }], [otherPlace]: [undefined] },
      { goals: { 2026: { provinces: 20 } } },
    );
    expect(textOf(richer)).toBe(textOf(once));
    expect(textOf(once)).not.toBe(textOf(EMPTY_JOURNAL));
  });

  it('gün, tema ve harita adı metni değiştirir', () => {
    const request = { journal: SAMPLE_JOURNAL, theme: 'light', today: TODAY } as const;
    const texts = [
      ...THEMES.map((theme) => buildWidgetSummary({ ...request, theme }, MAPS)),
      buildWidgetSummary({ ...request, today: '2026-12-25' }, MAPS),
      buildWidgetSummary(request, { ...MAPS, light: 'harita-acik-ffffffff.png' }),
    ].map(summaryText);
    expect(new Set(texts).size).toBe(THEMES.length + 2);
  });

  it('defteri değiştirmez', () => {
    const journal = deepFreeze(structuredClone(SAMPLE_TRIP_JOURNAL));
    expect(() => summaryOf(journal)).not.toThrow();
    expect(paintedPlates(journal)).toHaveLength(15);
  });
});
