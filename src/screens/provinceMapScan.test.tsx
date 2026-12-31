// 81 ilin Gezilecek ve Mekânlar haritaları gerçek kayıtlar ve (varsa) gerçek ilçe çizimleriyle, taban görünümde:
// işaretler birbirinden uzak, adlı ve hedef sınıflıdır, listedeki konumlu kayıtların hepsini taşır.
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeAll, describe, expect, it } from 'vitest';
import { WITH_APPROXIMATE } from '../data/atlas/position';
import { atlasByPlate } from '../data/atlas/index.ts';
import { getAtlas } from '../data/atlas/lookup';
import { loadDistricts } from '../data/districts';
import { provinces, type Province } from '../data/provinces';
import { readyState } from '../lib/journal/controller';
import { EMPTY_JOURNAL } from '../lib/journal/model';
import { JournalProvider } from '../lib/journal/react';
import { IDLE_STATE } from '../lib/location/controller';
import { LocationProvider } from '../lib/location/react';
import { recordPoints } from '../lib/map/items';
import { MapViewProvider, createMapViewStore } from '../lib/mapViewState';
import { kindIconProblems, mapMarks, markDistanceProblems, nameProblems, parseMarkup, textProblems, touchProblems } from './a11yRules.testHelper';
import { ProvinceScreen } from './ProvinceScreen';

const SECTIONS = ['gezilecek', 'mekanlar'] as const;
type MapSection = (typeof SECTIONS)[number];

// Çizilmiş altlıkla: dosyası olan ilin haritası yükleme bitmeden boş çerçevedir.
beforeAll(() => Promise.all(provinces.map(({ plate }) => loadDistricts(plate))));

function drawMap(province: Province, section: MapSection) {
  const store = createMapViewStore();
  store.setSectionView(section, 'map');
  return parseMarkup(
    renderToStaticMarkup(
      <JournalProvider initialState={readyState(EMPTY_JOURNAL)}>
        <LocationProvider initialState={IDLE_STATE}>
          <MapViewProvider store={store}>
            <ProvinceScreen province={province} section={section} />
          </MapViewProvider>
        </LocationProvider>
      </JournalProvider>,
    ),
  );
}

function locatedCount(plate: number, section: MapSection): number {
  const atlas = getAtlas(plate, atlasByPlate);
  const found =
    section === 'gezilecek'
      ? (atlas?.places ?? []).map((record) => ({ type: 'yer' as const, record }))
      : (atlas?.venues ?? []).map((record) => ({ type: 'mekan' as const, record }));
  return recordPoints(found, WITH_APPROXIMATE).length;
}

describe('81 ilin haritası', () => {
  it.each(SECTIONS)('%s: iki işaret 48 pikselden yakın değildir; her işaret adlı, hedef sınıflı ve eksiksizdir', { timeout: 30_000 }, (section) => {
    let drawn = 0;
    for (const province of provinces) {
      const state = `${province.name}, ${section}`;
      const root = drawMap(province, section);
      const marks = mapMarks(root);
      const names = marks.map(({ attrs }) => attrs['aria-label'] ?? '');
      expect(names.filter((name) => !/^(?:\d+ kayıt, (?:yaklaş|listele)|.+, .+, gitmedim(?:, yeri yaklaşık)?)$/.test(name)), state).toEqual([]);
      const members = names.reduce((sum, name) => sum + Number(/^(\d+) kayıt, /.exec(name)?.[1] ?? 1), 0);
      expect(members, state).toBe(locatedCount(province.plate, section));
      for (const scan of [markDistanceProblems, touchProblems, nameProblems, kindIconProblems, textProblems]) {
        expect(scan(root), `${state}: ${scan.name}`).toEqual([]);
      }
      drawn += Number(marks.length > 0);
    }
    // Gezilecek 81 ilde, Mekânlar konumlu mekânı olan illerde çizilir.
    expect(drawn).toBe(provinces.filter(({ plate }) => locatedCount(plate, section) > 0).length);
    expect(drawn).toBeGreaterThan(section === 'gezilecek' ? 80 : 10);
  });
});
