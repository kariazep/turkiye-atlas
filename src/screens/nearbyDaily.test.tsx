// Yakınımda'nın "Günün kaydı": yeri (konum yokken üstte, varken sonuçların altında), satırı, konumun her durumunda
// görünmesi, sayıya girmemesi.
import { act } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { mount, page } from './dom.testHelper';
import { MarkSheetActionsContext } from '../components/markSheetContext';
import { atlasByPlate } from '../data/atlas/index.ts';
import { nearbyRecords } from '../data/atlas/nearby';
import { provinces } from '../data/provinces';
import * as discover from '../lib/discover';
import type { DiscoverRecord } from '../lib/discover';
import { readyState } from '../lib/journal/controller';
import { EMPTY_JOURNAL, addVisit, type Journal } from '../lib/journal/model';
import { JournalProvider } from '../lib/journal/react';
import { IDLE_STATE, createLocationController, type LocationState } from '../lib/location/controller';
import { LocationProvider } from '../lib/location/react';
import type { LocationSource } from '../lib/location/source';
import { formatRoute } from '../lib/route';
import { strings } from '../strings';
import { descendants, parseMarkup, textOf, textProblems, touchProblems, type Element } from './a11yRules.testHelper';
import { NearbyScreen } from './NearbyScreen';

vi.mock('../lib/discover', async (importOriginal) => {
  const original = await importOriginal<typeof discover>();
  return { ...original, recordOfTheDay: vi.fn(original.recordOfTheDay) };
});

const TODAY = '2026-12-22';
const CENTER = { lat: 38.6748, lon: 39.2225 };
const LOCATED: LocationState = { ...IDLE_STATE, status: 'ready', position: { ...CENTER, accuracy: 12, at: 0 } };
const openRecord = vi.fn();

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(2026, 11, 22, 12));
});

afterEach(() => {
  vi.useRealTimers();
  vi.clearAllMocks();
});

const daily = (day = TODAY) => discover.recordOfTheDay(day, atlasByPlate) as DiscoverRecord;
const [firstPlace, firstFood] = (['yer', 'lezzet'] as const).map(
  (type) => discover.discoverCandidates(atlasByPlate).find((item) => item.type === type) as DiscoverRecord,
);

const tree = (location: LocationState, journal: Journal = EMPTY_JOURNAL) => (
  <JournalProvider initialState={readyState(journal)}>
    <LocationProvider initialState={location}>
      <MarkSheetActionsContext.Provider value={{ openRecord, openNewVisit: vi.fn(), openVisit: vi.fn() }}>
        <NearbyScreen />
      </MarkSheetActionsContext.Provider>
    </LocationProvider>
  </JournalProvider>
);
const draw = (location: LocationState = LOCATED, journal?: Journal) => renderToStaticMarkup(tree(location, journal));

function dailyList(markup: string): Element | undefined {
  return descendants(parseMarkup(markup)).find((item) => item.attrs['aria-label'] === strings.discover.dailyListLabel);
}

function expectRow(markup: string, { type, plate, record }: DiscoverRecord) {
  const list = dailyList(markup) as Element;
  expect(list.tag).toBe('ul');
  const inside = descendants(list);
  expect(inside.filter((item) => item.tag === 'li')).toHaveLength(1);
  const [link, ...otherLinks] = inside.filter((item) => item.tag === 'a');
  expect(otherLinks).toEqual([]);
  expect(link.attrs.href).toBe(formatRoute({ name: 'record', plate, type, id: record.id }));
  const spans = inside.filter((item) => item.tag === 'span').map(textOf);
  expect(spans).toContain(record.name);
  const province = provinces.find((item) => item.plate === plate)?.name;
  expect(spans).toContain(`${type === 'yer' ? 'Gezilecek' : 'Lezzetler'} · ${province}`);
  const kind = type === 'yer' ? strings.placeKinds[record.kind] : strings.foodCategories[record.category];
  expect(inside.filter((item) => item.tag === 'svg').map((item) => item.attrs['aria-label'])).toContain(kind);
  expect(inside.filter((item) => item.tag === 'button')).toHaveLength(1);
}

describe('Yakınımda: günün kaydı', () => {
  const states = (['idle', 'prompt', 'locating', 'denied', 'off', 'error'] as const).map(
    (status): [string, LocationState] => [status, { ...IDLE_STATE, status }],
  );
  const located: [string, LocationState][] = [
    ['hazır', LOCATED],
    ['yenileniyor', { ...LOCATED, status: 'locating' }],
  ];

  it.each(states)('konum %s: etiket ve tek satır başlığın hemen altındadır', (_name, location) => {
    const markup = draw(location);
    expect(markup.match(/>GÜNÜN KAYDI</g)).toHaveLength(1);
    expectRow(markup, daily());
    const at = (text: string) => markup.indexOf(text);
    expect(at('</h1>')).toBeLessThan(at('GÜNÜN KAYDI'));
    expect(at('GÜNÜN KAYDI')).toBeLessThan(at('aria-label="Günün kaydı"'));
    const afterList = markup.slice(at('aria-label="Günün kaydı"'));
    // Sonrakiler: durumun başlığı ya da satırı.
    for (const next of ['role="group"', '<h2', 'role="status"']) {
      expect(markup.split(next).length).toBe(afterList.split(next).length);
    }
  });

  it.each(located)('konum %s: etiket ve tek satır sonuçların ve mesafe notunun altındadır', (_name, location) => {
    const markup = draw(location);
    expect(markup.match(/>GÜNÜN KAYDI</g)).toHaveLength(1);
    expectRow(markup, daily());
    const at = (text: string) => markup.indexOf(text);
    expect(at(`aria-label="${strings.nearby.listLabel}"`)).toBeGreaterThan(0);
    expect(at(`aria-label="${strings.nearby.listLabel}"`)).toBeLessThan(at(strings.nearby.straightLine));
    expect(at(strings.nearby.straightLine)).toBeLessThan(at('GÜNÜN KAYDI'));
    expect(at('GÜNÜN KAYDI')).toBeLessThan(at('aria-label="Günün kaydı"'));
    // Günün kaydından sonra ekranın başka bölümü yoktur.
    const afterList = markup.slice(at('aria-label="Günün kaydı"'), at('</main>'));
    for (const next of ['role="group"', '<h2', 'role="status"', '<footer']) {
      expect(afterList, next).not.toContain(next);
    }
  });

  it('yerde "Gezilecek", lezzette "Lezzetler" yazar', () => {
    for (const record of [firstPlace, firstFood]) {
      vi.mocked(discover.recordOfTheDay).mockReturnValueOnce(record);
      expectRow(draw(), record);
    }
  });

  it('telefonun bugünkü tarihinden seçilir; gün değişince sonraki çizimde yenilenir', () => {
    const next = daily('2026-12-23');
    expect(next).not.toBe(daily());
    expectRow(draw(), daily());
    vi.setSystemTime(new Date(2026, 11, 23, 0, 1));
    expectRow(draw(), next);
  });

  it('gidilmiş kayıt da çıkar; ek bilgisi değişmez, dairesi doludur', () => {
    const { type, record } = daily();
    const once = addVisit(EMPTY_JOURNAL, type, record.id, '2026-12-01');
    const markup = draw(IDLE_STATE, addVisit(once, type, record.id, '2026-12-02'));
    expectRow(markup, daily());
    const button = descendants(dailyList(markup) as Element).find((item) => item.tag === 'button');
    expect(button?.attrs['aria-label']).toBe(strings.mark.markedLabel(record.name, type));
    expect(markup).not.toContain(' kez');
  });

  it('aday yoksa etiket ve satır çizilmez', () => {
    vi.mocked(discover.recordOfTheDay).mockReturnValueOnce(undefined);
    const markup = draw();
    expect(markup).not.toContain('GÜNÜN KAYDI');
    expect(dailyList(markup)).toBeUndefined();
  });

  it('sonuç sayısına ve duyuru bölgesine girmez', () => {
    const count = nearbyRecords(CENTER, 20, atlasByPlate).length;
    const [region, ...others] = descendants(parseMarkup(draw())).filter((item) => item.attrs['aria-live'] !== undefined);
    expect(others).toEqual([]);
    expect(textOf(region)).toBe(`20 KM İÇİNDE ${count} KAYIT`);
    const filtered = draw({ ...LOCATED, filters: { kind: 'all', status: 'wished' } });
    expect(filtered).toContain('>20 KM İÇİNDE 0 KAYIT<');
    expectRow(filtered, daily());
  });

  it('bağlantı ve daire 48\'lik hedef taşır; yazıda sabit yükseklik ve satır kırmama yok', () => {
    const list = dailyList(draw()) as Element;
    expect(touchProblems(list)).toEqual([]);
    expect(textProblems(list)).toEqual([]);
  });

  it('daireye dokununca işaret sayfası bu kayıtla açılır', async () => {
    const controller = createLocationController({ source: {} as LocationSource, initialState: IDLE_STATE });
    controller.init = () => Promise.resolve();
    const unmount = mount(
      <JournalProvider initialState={readyState(EMPTY_JOURNAL)}>
        <LocationProvider controller={controller}>
          <MarkSheetActionsContext.Provider value={{ openRecord, openNewVisit: vi.fn(), openVisit: vi.fn() }}>
            <NearbyScreen />
          </MarkSheetActionsContext.Provider>
        </LocationProvider>
      </JournalProvider>,
    );
    const { type, record } = daily();
    const button = page
      .descendants()
      .find((node) => node.attributes.get('aria-label') === strings.mark.markLabel(record.name));
    await act(async () => button?.dispatch('click'));
    expect(openRecord.mock.calls).toEqual([[type, record.id]]);
    unmount();
  });
});

describe('Yakınımda: günün kaydı Türkiye saatinde', () => {
  beforeEach(() => {
    vi.stubEnv('TZ', 'Europe/Istanbul');
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('gece yarısından hemen sonra, evrensel saatte hâlâ dünken, yeni günün kaydı çıkar', () => {
    vi.setSystemTime(new Date('2026-12-22T21:30:00Z'));
    // Saat dilimi gerçekten değişti: telefonda 23 Aralık 00.30.
    expect([new Date().getDate(), new Date().getHours()]).toEqual([23, 0]);
    expect(daily('2026-12-23')).not.toBe(daily('2026-12-22'));
    expectRow(draw(), daily('2026-12-23'));
  });
});
