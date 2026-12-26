// Tür simgeleri: her türün kendi çizimi var mı, bileşen ekran okuyucuya ne söylüyor.
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { BUY_KINDS, FOOD_CATEGORIES, PLACE_KINDS, VENUE_KINDS, VENUE_ROLES } from '../data/atlas/types';
import type { AtlasRecordRef } from '../data/atlas/lookup';
import { strings } from '../strings';
import { KindIcon } from './KindIcon';
import { BUY_ICON_PATHS, FOOD_ICON_PATHS, PLACE_ICON_PATHS, VENUE_ICON_PATHS } from './kindIconPaths';
import { RecordIcon, recordKindName } from './RecordIcon';

const families = [
  { name: 'yer', kinds: PLACE_KINDS, paths: PLACE_ICON_PATHS },
  { name: 'lezzet', kinds: FOOD_CATEGORIES, paths: FOOD_ICON_PATHS },
  { name: 'mekân', kinds: VENUE_ROLES, paths: VENUE_ICON_PATHS },
  { name: 'ne alınır', kinds: BUY_KINDS, paths: BUY_ICON_PATHS },
];
const allPaths = families.flatMap(({ name, paths }) => Object.entries(paths).map(([kind, d]) => ({ id: `${name} ${kind}`, d })));

// SVG yolunun dilbilgisi: her komut kendi sayı takımını bir ya da daha çok kez alır. Yay bayrakları (0 ya da 1)
// sonraki sayıya bitişik yazılabilir: "a2 2 0 014 0".
const NUMBER = String.raw`[\s,]*-?(?:\d+(?:\.\d+)?|\.\d+)`;
const FLAG = String.raw`[\s,]*[01]`;
const numbers = (count: number) => `(?:(?:${NUMBER}){${count}})+`;
const COMMAND = [
  `[MmLlTt]${numbers(2)}`,
  `[HhVv]${numbers(1)}`,
  `[Cc]${numbers(6)}`,
  `[SsQq]${numbers(4)}`,
  `[Aa](?:(?:${NUMBER}){3}(?:${FLAG}){2}(?:${NUMBER}){2})+`,
  '[Zz]',
].join('|');
const VALID_PATH = new RegExp(`^(?=M)(?:(?:${COMMAND})\\s*)+$`);

describe('tür çizimleri', () => {
  it.each(families)('$name ailesindeki her türün simgesi vardır, fazlası yoktur', ({ kinds, paths }) => {
    expect(Object.keys(paths).toSorted()).toEqual([...kinds].toSorted());
  });

  it('37 çizimin hepsi dolu ve birbirinden farklıdır', () => {
    expect(allPaths).toHaveLength(37);
    expect(allPaths.filter(({ d }) => d.trim() === '')).toEqual([]);
    expect(new Set(allPaths.map(({ d }) => d)).size).toBe(37);
  });

  it.each(allPaths)('$id çizimi M ile başlayan geçerli bir yoldur', ({ d }) => {
    expect(d).toMatch(VALID_PATH);
  });
});

describe('tasarımda hazır verilen beş çizim', () => {
  // Tasarımdaki dizgiler, birebir.
  it.each([
    ['kale', PLACE_ICON_PATHS.kale, 'M3 17V7h2.5v2h2V7h5v2h2V7H17v10zM8.5 17v-4a1.5 1.5 0 013 0v4'],
    ['gol', PLACE_ICON_PATHS.gol, 'M3 8c1.6-1.5 3.2-1.5 4.7 0s3.1 1.5 4.6 0 3.1-1.5 4.7 0M3 13c1.6-1.5 3.2-1.5 4.7 0s3.1 1.5 4.6 0 3.1-1.5 4.7 0'],
    ['magara', PLACE_ICON_PATHS.magara, 'M2.5 17c1-7 4-11 7.5-11s6.5 4 7.5 11zM8 17v-3a2 2 0 014 0v3'],
    ['yemek', FOOD_ICON_PATHS.yemek, 'M3 10h14a7 7 0 01-14 0zM7 7c0-1 1-1 1-2M10 7c0-1 1-1 1-2M13 7c0-1 1-1 1-2'],
    ['tatli', FOOD_ICON_PATHS.tatli, 'M5.5 11.5h9l-1 5.5h-7zM5 11.5a5 4.5 0 0110 0M10 7V5'],
  ])('%s olduğu gibi kullanılır', (_kind, d, expected) => {
    expect(d).toBe(expected);
  });
});

describe('KindIcon', () => {
  it('20 piksellik, soluk mürekkepli, daralmayan ve dolgusuz bir çizim üretir', () => {
    const markup = renderToStaticMarkup(<KindIcon family="place" kind="kale" />);
    expect(markup).toMatch(/^<svg [^>]*><path d="[^"]+"><\/path><\/svg>$/);
    for (const attribute of [
      'viewBox="0 0 20 20"',
      'width="20"',
      'height="20"',
      'fill="none"',
      'stroke="currentColor"',
      'stroke-width="1.5"',
      'stroke-linecap="round"',
      'stroke-linejoin="round"',
    ]) {
      expect(markup).toContain(attribute);
    }
    expect(/class="([^"]*)"/.exec(markup)?.[1].split(' ').toSorted()).toEqual(['shrink-0', 'text-ink-muted']);
  });

  it('ad verilmezse ekran okuyucudan gizlenir', () => {
    const markup = renderToStaticMarkup(<KindIcon family="food" kind="corba" />);
    expect(markup).toContain('aria-hidden="true"');
    expect(markup).not.toContain('role=');
    expect(markup).not.toContain('aria-label');
  });

  it('ad verilirse ekran okuyucuya o adla bildirilir', () => {
    const markup = renderToStaticMarkup(<KindIcon family="venue" kind="satis" label={strings.venueRoles.satis} />);
    expect(markup).toContain('role="img"');
    expect(markup).toContain('aria-label="Satış"');
    expect(markup).not.toContain('aria-hidden');
  });

  it('dört ailede de türün kendi çizimini kullanır; aynı anahtar aileye göre ayrılır', () => {
    const cases = [
      [<KindIcon family="place" kind="diger" />, PLACE_ICON_PATHS.diger],
      [<KindIcon family="food" kind="diger" />, FOOD_ICON_PATHS.diger],
      [<KindIcon family="venue" kind="yeme-icme" />, VENUE_ICON_PATHS['yeme-icme']],
      [<KindIcon family="buy" kind="hediyelik" />, BUY_ICON_PATHS.hediyelik],
    ] as const;
    for (const [icon, d] of cases) expect(renderToStaticMarkup(icon)).toContain(` d="${d}"`);
  });
});

it('ekranda yazan tür adı mekânda türden, yoksa rolden gelir; simgenin adı hep roldür', () => {
  const venue = { id: 'x', name: 'X', lat: null, lon: null, foods: [] };
  const cases = [
    [{ ...venue, kind: 'kebap' }, 'Kebapçı', 'Yeme içme'],
    [{ ...venue, kind: 'urun', role: 'satis' }, 'Yöresel ürün', 'Satış'],
    [venue, 'Yeme içme', 'Yeme içme'],
    [{ ...venue, role: 'satis' }, 'Satış', 'Satış'],
  ] as const;
  for (const [record, name, iconName] of cases) {
    const found: AtlasRecordRef = { type: 'mekan', record: { ...record, foods: [] } };
    expect(recordKindName(found)).toBe(name);
    expect(renderToStaticMarkup(<RecordIcon found={found} kindInText />)).toContain(`aria-label="${iconName}"`);
  }
});

it('mekân türlerinin adları, types.ts ile aynı sıradadır', () => {
  expect(Object.keys(strings.venueKinds)).toEqual([...VENUE_KINDS]);
  expect(Object.values(strings.venueKinds)).toEqual([
    'Kebapçı', 'Lokanta', 'Köfteci', 'Dönerci', 'Pide ve börek', 'Çorbacı', 'Balık lokantası', 'Tatlıcı', 'Fırın',
    'Kahvaltı salonu', 'Meyhane', 'Kahve ve çay', 'Yöresel ürün',
  ]);
});

it('mekân rollerinin adı vardır', () => {
  expect(strings.venueRoles).toEqual({ 'yeme-icme': 'Yeme içme', satis: 'Satış' });
});
