// Rotam'ın ayar dosyasındaki hâli: hoşgörülü okuma, yazılan alanlar ve rota işlemleri.
import { describe, expect, it, vi } from 'vitest';
import { EMPTY_PREFS, addRecentSearch, parsePrefs, routeOf, serializePrefs, withAppearance, withRoute, type Prefs } from './prefs';
import {
  EMPTY_ROUTE,
  MAX_ROUTE_STOPS,
  addStop,
  canMergeRoutes,
  mergeRoutes,
  moveStop,
  removeStops,
  setStart,
  sortStops,
  type RouteContext,
  type SavedRoute,
} from './savedRoute';

const [A, B, C, D] = ['yer:a', 'yer:b', 'mekan:c', 'yer:d'];
const GONE = 'yer:artik-yok';
const others: Prefs = {
  schemaVersion: 1,
  backup: { on: '2026-12-22', fingerprint: '0a1b2c3d' },
  appearance: { theme: 'dark', textSize: 'normal', contrast: 'normal', motion: 'normal' },
  introSeen: true,
  recentSearches: ['harput'],
};
const read = (route: unknown) => parsePrefs(JSON.stringify({ ...others, route })).route;
const written = (prefs: Prefs) => JSON.parse(serializePrefs(prefs)) as Record<string, unknown>;

describe('okuma', () => {
  it('rotası olmayan eski dosya değişmeden okunur, rota boştur', () => {
    const prefs = parsePrefs(JSON.stringify(others));
    expect(prefs).toStrictEqual(others);
    expect(routeOf(prefs)).toBe(EMPTY_ROUTE);
    expect(routeOf(null)).toBe(EMPTY_ROUTE);
    expect(serializePrefs(prefs)).toBe(serializePrefs(others));
  });

  it('geçerli rota aynen okunur, öteki alanlar etkilenmez', () => {
    for (const route of [{ stops: [A, C] }, { stops: [B], start: 'first' }, { stops: [B, A], start: 'first', manual: true }] as SavedRoute[]) {
      const prefs = { ...others, route };
      expect(parsePrefs(serializePrefs(prefs))).toStrictEqual(prefs);
    }
  });

  it('anlaşılmayan alan atılır; geçersiz ve yinelenen anahtar tek başına düşer', () => {
    for (const route of [null, 1, 'yer:a', [], [A], {}, { stops: A }, { stops: { 0: A } }, { stops: [] }, { stops: [1, null], start: 'first' }]) {
      expect(parsePrefs(JSON.stringify({ ...others, route })), JSON.stringify(route)).toStrictEqual(others);
    }
    const broken = [A, 'yer:', 'yer', ':a', 'lezzet:x', 'alinir:x', 'sehir:x', '', 5, null, [B], A, C, A];
    expect(read({ stops: broken })).toStrictEqual({ stops: [A, C] });
  });

  it('30 durağı geçen kısım kesilir; yinelenenler sınırdan yemez', () => {
    const many = Array.from({ length: MAX_ROUTE_STOPS + 5 }, (_, index) => `yer:${index}`);
    expect(MAX_ROUTE_STOPS).toBe(30);
    expect(read({ stops: many })).toStrictEqual({ stops: many.slice(0, 30) });
    expect(read({ stops: [many[0], ...many] })).toStrictEqual({ stops: many.slice(0, 30) });
  });

  it('başlangıç yalnızca "first", elle işareti yalnızca true iken kalır', () => {
    for (const start of ['here', 'FIRST', true, 1, null]) {
      expect(read({ stops: [A], start }), String(start)).toStrictEqual({ stops: [A] });
    }
    for (const manual of ['true', 1, false, null]) {
      expect(read({ stops: [A], manual }), String(manual)).toStrictEqual({ stops: [A] });
    }
  });
});

describe('yazma', () => {
  it('boş rota yazılmaz; doluyken yalnızca duraklar ve gerekiyorsa başlangıç ile elle işareti yazılır', () => {
    expect(written(withRoute(others, EMPTY_ROUTE))).not.toHaveProperty('route');
    expect(withRoute({ ...others, route: { stops: [A] } }, { stops: [], start: 'first', manual: true })).toStrictEqual(others);
    expect(written(withRoute(others, { stops: [A, C] })).route).toStrictEqual({ stops: [A, C] });
    expect(written(withRoute(others, { stops: [A], start: 'first', manual: true })).route).toStrictEqual({ stops: [A], start: 'first', manual: true });
  });

  it('başka bir ayarın yazılması rotaya dokunmaz: atlasta kalmamış anahtar da durur', () => {
    const prefs = parsePrefs(JSON.stringify({ schemaVersion: 1, route: { stops: [GONE, A] } }));
    const next = addRecentSearch(withAppearance(prefs, { theme: 'dark', textSize: 'normal', contrast: 'normal', motion: 'normal' }), 'palu');
    expect(written(next).route).toStrictEqual({ stops: [GONE, A] });
  });

  it('önceki sürüm (1.11) yeni dosyayı okuyunca rota dışında aynı ayarları görür', () => {
    // O sürümün ayrıştırıcısı bildiği alanları tek tek okur, tanımadığını yok sayar.
    const oldParse = (text: string) => {
      const { schemaVersion, backup, appearance, introSeen, recentSearches } = JSON.parse(text) as Record<string, unknown>;
      return {
        schemaVersion,
        backup,
        appearance: { theme: 'light', textSize: 'normal', contrast: 'normal', ...(appearance as object) },
        introSeen,
        recentSearches,
      };
    };
    const text = serializePrefs({ ...others, route: { stops: [A, C], start: 'first' } });
    expect(JSON.parse(text).schemaVersion).toBe(1);
    // Hareket seçimini o sürüm bilmiyordu; varsayılanı dosyaya da yazılmaz.
    expect(oldParse(text)).toStrictEqual({ ...others, appearance: { theme: 'dark', textSize: 'normal', contrast: 'normal' } });
  });
});

describe('rota işlemleri', () => {
  // Sıralama yerine geçen örnek: anahtara göre; ilk durak başlangıçsa yerinde kalır.
  const context = (sort: RouteContext['sort'] = (stops, start) => (start === 'first' ? [stops[0], ...stops.slice(1).sort()] : [...stops].sort())): RouteContext => ({
    valid: new Set([A, B, C, D, ...Array.from({ length: 40 }, (_, index) => `yer:${index}`)]),
    sort,
  });

  it('eklenince rota yeniden sıralanır; elle değiştirilmişse yeni durak sona gelir', () => {
    expect(addStop({ stops: [B, D] }, A, context())).toStrictEqual({ stops: [A, B, D] });
    expect(addStop({ stops: [D, B], start: 'first' }, A, context())).toStrictEqual({ stops: [D, A, B], start: 'first' });
    const sort = vi.fn(context().sort);
    expect(addStop({ stops: [D, B], manual: true }, A, context(sort))).toStrictEqual({ stops: [D, B, A], manual: true });
    expect(sort).not.toHaveBeenCalled();
    expect(addStop(EMPTY_ROUTE, C, context())).toStrictEqual({ stops: [C] });
  });

  it('rotadaki, geçersiz ve sınırı aşan durak eklenmez; sınıra yalnızca geçerli duraklar girer', () => {
    const route: SavedRoute = { stops: [A, B] };
    expect(addStop(route, A, context())).toBe(route);
    expect(addStop(route, GONE, context())).toBe(route);
    const full = { stops: Array.from({ length: MAX_ROUTE_STOPS }, (_, index) => `yer:${index}`) };
    expect(addStop(full, A, context())).toBe(full);
    const withGone = { stops: [GONE, ...full.stops.slice(1)] };
    const added = addStop(withGone, A, context()).stops;
    expect(added).toHaveLength(MAX_ROUTE_STOPS);
    expect(added).not.toContain(GONE);
  });

  it('çıkarılınca kalanların sırası ve elle işareti değişmez', () => {
    expect(removeStops({ stops: [D, B, A], manual: true, start: 'first' }, [B], context())).toStrictEqual({ stops: [D, A], manual: true, start: 'first' });
    expect(removeStops({ stops: [D, B, A] }, [D, A], context())).toStrictEqual({ stops: [B] });
  });

  it('taşımak iki durağın yerini değiştirir ve elle işaretini koyar; uçta bir şey yapmaz', () => {
    const route: SavedRoute = { stops: [A, B, C], start: 'first' };
    expect(moveStop(route, C, -1, context())).toStrictEqual({ stops: [A, C, B], start: 'first', manual: true });
    expect(moveStop(route, A, 1, context())).toStrictEqual({ stops: [B, A, C], start: 'first', manual: true });
    expect(moveStop(route, A, -1, context())).toBe(route);
    expect(moveStop(route, C, 1, context())).toBe(route);
    expect(moveStop(route, D, 1, context())).toBe(route);
    expect(route.stops).toEqual([A, B, C]);
  });

  it('yeniden sıralamak elle işaretini kaldırır; başlangıcı değiştirmek yalnızca elle değiştirilmemiş rotayı sıralar', () => {
    expect(sortStops({ stops: [D, B, A], manual: true, start: 'first' }, context())).toStrictEqual({ stops: [D, A, B], start: 'first' });
    expect(setStart({ stops: [D, B, A], start: 'first' }, 'here', context())).toStrictEqual({ stops: [A, B, D] });
    expect(setStart({ stops: [D, B, A], manual: true }, 'first', context())).toStrictEqual({ stops: [D, B, A], start: 'first', manual: true });
  });

  it('boş hedefe rota sırası, başlangıcı ve elle işaretiyle geçer; atlasta kalmayan anahtar geçmez', () => {
    const sort = vi.fn(context().sort);
    const source: SavedRoute = { stops: [D, GONE, A, C], start: 'first', manual: true };
    expect(mergeRoutes(EMPTY_ROUTE, source, context(sort))).toStrictEqual({ stops: [D, A, C], start: 'first', manual: true });
    expect(mergeRoutes(EMPTY_ROUTE, { stops: [D, A] }, context(sort))).toStrictEqual({ stops: [D, A] });
    // Ekranda boş görünen, yalnızca karşılıksız anahtarlı rota da boştur.
    expect(mergeRoutes({ stops: [GONE], start: 'first' }, { stops: [D, A], manual: true }, context(sort))).toStrictEqual({ stops: [D, A], manual: true });
    expect(sort).not.toHaveBeenCalled();
  });

  it('dolu hedefte ortaklar yinelenmez, başlangıç ve elle işareti hedefindir; elle sıralıda yeniler sona, değilse rota yeniden dizilir', () => {
    const source: SavedRoute = { stops: [D, B, A], start: 'first', manual: true };
    expect(mergeRoutes({ stops: [C, B], manual: true }, source, context())).toStrictEqual({ stops: [C, B, D, A], manual: true });
    expect(mergeRoutes({ stops: [C, B] }, source, context())).toStrictEqual({ stops: [C, A, B, D] });
    expect(mergeRoutes({ stops: [B, C], start: 'first' }, { stops: [D, A] }, context())).toStrictEqual({ stops: [B, C, A, D], start: 'first' });
    expect(mergeRoutes({ stops: [GONE, B], manual: true }, { stops: [A] }, context())).toStrictEqual({ stops: [B, A], manual: true });
    const holdsAll: SavedRoute = { stops: [D, A, B] };
    expect(mergeRoutes(holdsAll, source, context())).toBe(holdsAll);
  });

  it('30 durağı aşacak birleştirme yapılmaz; ortaklar ve karşılıksız anahtarlar sayılmaz', () => {
    const numbered = (from: number, to: number) => Array.from({ length: to - from }, (_, index) => `yer:${from + index}`);
    const target: SavedRoute = { stops: numbered(0, 28), manual: true };
    const fits: SavedRoute = { stops: [...numbered(20, 30), GONE] };
    expect(canMergeRoutes(target, fits, context())).toBe(true);
    expect(mergeRoutes(target, fits, context()).stops).toEqual(numbered(0, 30));
    const tooMany: SavedRoute = { stops: numbered(20, 31) };
    expect(canMergeRoutes(target, tooMany, context())).toBe(false);
    expect(mergeRoutes(target, tooMany, context())).toBe(target);
  });

  it('her işlem atlasta karşılığı kalmayan anahtarı düşürür', () => {
    const route: SavedRoute = { stops: [B, GONE, D], manual: true };
    expect(addStop(route, A, context()).stops).toEqual([B, D, A]);
    expect(removeStops(route, [B], context()).stops).toEqual([D]);
    expect(moveStop(route, D, -1, context()).stops).toEqual([D, B]);
    expect(sortStops(route, context()).stops).toEqual([B, D]);
    expect(setStart(route, 'first', context()).stops).toEqual([B, D]);
  });
});

it('boş ayarda rota alanı yoktur', () => {
  expect(written(EMPTY_PREFS)).toStrictEqual({ schemaVersion: 1 });
});
