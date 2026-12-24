// Ara'nın "BU AY" bölümündeki "Tümünü gör (N)": N, düğmenin açtığı sonuç listesinin sayısıdır. Örnek atlasla denenir; her ay,
// durumu yazılı kayıtların ayrı bir dağılımıdır.
import { act } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { mount, page, type FakeNode } from './dom.testHelper';
import type { AtlasFile, AtlasFood, AtlasPlace, Status } from '../data/atlas/types';
import { readyState } from '../lib/journal/controller';
import { EMPTY_JOURNAL, type Journal } from '../lib/journal/model';
import { JournalProvider } from '../lib/journal/react';
import { NavigationProvider } from '../lib/navigation';
import { SearchProvider } from '../lib/searchState';
import { strings } from '../strings';
import { SearchScreen } from './SearchScreen';

const sample = vi.hoisted(() => ({ files: {} as Record<number, unknown> }));
vi.mock('../data/atlas/index.ts', () => ({ atlasByPlate: sample.files, atlasFilesByPath: {} }));

const BASE = { sources: ['Kaynak A', 'Kaynak B'], verifiedOn: '2026-12-01' };
const place = (id: string, month: number, status?: Status): AtlasPlace => ({
  ...BASE,
  id,
  name: `Yer ${id}`,
  district: 'Merkez',
  kind: 'kale',
  lat: 38.7,
  lon: 39.2,
  why: 'Yerin notu.',
  bestMonths: [month],
  ...(status && { status }),
});
const food = (id: string, month: number, status?: Status): AtlasFood => ({
  ...BASE,
  id,
  name: `Lezzet ${id}`,
  category: 'meyve',
  registered: false,
  registrationType: null,
  description: 'Lezzetin notu.',
  months: [month],
  ...(status && { status }),
});

const [ALL_OPEN, CLOSED, TEMPORARY, MIXED, THREE_OPEN, THREE_IN_ALL, NONE_OPEN] = [1, 2, 3, 4, 5, 6, 7];
const MONTHS: Record<number, (Status | undefined)[]> = {
  [ALL_OPEN]: [undefined, undefined, undefined, undefined],
  [CLOSED]: [undefined, undefined, undefined, undefined, 'kapandi'],
  [TEMPORARY]: [undefined, undefined, undefined, undefined, 'gecici-kapali'],
  [MIXED]: [undefined, undefined, undefined, undefined, 'kapandi', 'gecici-kapali', 'kapandi'],
  [THREE_OPEN]: [undefined, undefined, undefined, 'gecici-kapali'],
  [THREE_IN_ALL]: [undefined, undefined, 'kapandi'],
  [NONE_OPEN]: ['kapandi', 'gecici-kapali', 'kapandi', 'kapandi'],
};
const file: AtlasFile = {
  schemaVersion: 2,
  province: 23,
  updatedOn: '2026-12-22',
  contentLevel: 1,
  places: Object.entries(MONTHS).flatMap(([month, statuses]) => statuses.map((status, index) => place(`23-yer-${month}-${index}`, Number(month), status))),
  // Lezzet de sayılır: her ayda biri açık, karışık ayda biri de geçici kapalı.
  foods: [
    ...[ALL_OPEN, CLOSED, TEMPORARY, MIXED].map((month) => food(`23-lezzet-${month}`, month)),
    food('23-lezzet-kapali', MIXED, 'gecici-kapali'),
  ],
  venues: [],
};
sample.files[23] = file;
// Ayın bütün kayıtları, durumu ne olursa olsun.
const countIn = (month: number) => [...file.places.map((item) => item.bestMonths), ...file.foods.map((item) => item.months)].filter((months) => months?.includes(month)).length;

let unmount = () => {};

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
});

afterEach(() => {
  unmount();
  vi.useRealTimers();
});

function open(month: number, journal: Journal = EMPTY_JOURNAL) {
  vi.setSystemTime(new Date(2027, month - 1, 15, 12));
  unmount = mount(
    <JournalProvider initialState={readyState(journal)}>
      <SearchProvider>
        <NavigationProvider>
          <SearchScreen />
        </NavigationProvider>
      </SearchProvider>
    </JournalProvider>,
    '#/ara',
  );
}

const all = (tag: string) => page.descendants().filter((node) => node.nodeName === tag.toUpperCase());
const rows = (label: string) =>
  all('ul')
    .find((node) => node.attributes.get('aria-label') === label)
    ?.descendants()
    .filter((node) => node.nodeName === 'LI') ?? [];
const showAll = () => all('button').find((node) => /^Tümünü gör \(\d+\)$/.test(node.textContent));
const tap = (node: FakeNode) => act(async () => void node.dispatch('click'));

describe('“Tümünü gör (N)”', () => {
  it.each([
    ['durumu yazılı kayıt yokken', ALL_OPEN],
    ['ayın bir kaydı kapandıysa', CLOSED],
    ['ayın bir kaydı geçici kapalıysa', TEMPORARY],
    ['ikisinden de varsa, lezzet dahil', MIXED],
    ['üç kayıt açık, dördüncüsü kapalıysa', THREE_OPEN],
  ])('%s: N, açtığı süzgecin sonuç sayısıdır', async (_, month) => {
    open(month);
    expect(rows(strings.search.thisMonth)).toHaveLength(3);
    const button = showAll() as FakeNode;
    expect(button.textContent).toBe(strings.discover.showAll(countIn(month)));
    await tap(button);
    expect(page.textContent).toContain(strings.search.countLabel(countIn(month)));
    expect(rows(strings.search.recordsListLabel)).toHaveLength(countIn(month));
  });

  it('kapandı dediğin kayıt da atlasın kapandı dediği de sayılır; bölümün satırlarında ikisi de yoktur', async () => {
    open(MIXED, { ...EMPTY_JOURNAL, closed: [`yer:23-yer-${MIXED}-0`] });
    const { kapandi, 'gecici-kapali': temporary } = strings.record.statuses;
    const names = rows(strings.search.thisMonth).map((row) => row.textContent);
    expect(names).toHaveLength(3);
    expect(names.join()).not.toContain(kapandi);
    expect(names.join()).not.toContain(temporary);
    const button = showAll() as FakeNode;
    expect(button.textContent).toBe(strings.discover.showAll(countIn(MIXED)));
    await tap(button);
    const results = rows(strings.search.recordsListLabel).map((row) => row.textContent);
    expect(results).toHaveLength(countIn(MIXED));
    expect(results.filter((text) => text.includes(strings.record.closedNote.tag))).toHaveLength(1);
    expect(results.filter((text) => text.includes(kapandi))).toHaveLength(3);
  });

  it('kapalılarla birlikte üç kayıt varsa düğme yoktur; açık kayıt yoksa bölüm çizilmez', () => {
    open(THREE_IN_ALL);
    expect(rows(strings.search.thisMonth)).toHaveLength(2);
    expect(showAll()).toBeUndefined();
    unmount();
    open(NONE_OPEN);
    expect(rows(strings.search.thisMonth)).toHaveLength(0);
    expect(showAll()).toBeUndefined();
    expect(page.textContent).toContain(strings.discover.lucky);
  });
});
