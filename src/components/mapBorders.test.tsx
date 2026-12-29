// Harita il sınırı: her il dolgusunun sınır rengini alır; gidilmiş illerin sınır rengi en üstte kalır.
import type { ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { turkeyMap } from '../data/turkeyMap';
import { readyState } from '../lib/journal/controller';
import { addVisit, EMPTY_JOURNAL } from '../lib/journal/model';
import { JournalProvider } from '../lib/journal/react';
import { createMapViewStore, MapViewProvider } from '../lib/mapViewState';
import { descendants, parseMarkup, type Element } from '../screens/a11yRules.testHelper';
import { MapScreen } from '../screens/MapScreen';
import { PaintedMap } from './PaintedMap';

const journal = addVisit(addVisit(EMPTY_JOURNAL, 'yer', '23-harput-kalesi', '2026-10-01'), 'lezzet', '23-harput-koftesi', '2026-10-05');

const draw = (node: ReactNode) => parseMarkup(renderToStaticMarkup(node));
const paths = (root: Element) => descendants(root).filter(({ tag }) => tag === 'path');
const classes = ({ attrs }: Element) => (attrs.class ?? '').split(' ').sort().join(' ');
const UNVISITED = 'fill-paper-alt stroke-1 stroke-map-border';
const VISITED = 'fill-accent stroke-1 stroke-map-border-visited';
const OVERLAY = 'fill-none pointer-events-none stroke-1 stroke-map-border-visited';

const provinceShapes = (all: readonly Element[]) => all.filter(({ attrs }) => attrs['data-plate'] !== undefined);

function expectClasses(all: readonly Element[], visited: readonly number[]) {
  const provinces = provinceShapes(all);
  expect(provinces.length).toBeGreaterThan(visited.length);
  for (const path of provinces) {
    expect(classes(path), path.attrs['data-plate']).toBe(visited.includes(Number(path.attrs['data-plate'])) ? VISITED : UNVISITED);
  }
}

describe('harita il sınırı', () => {
  it('boyalı Türkiye haritası: boyalı iller en son çizilir', () => {
    const all = paths(draw(<PaintedMap label="harita" provinces={[6, 23]} />));
    expectClasses(all, [6, 23]);
    expect(all).toHaveLength(81);
    expect(all.slice(-2).map(({ attrs }) => attrs['data-plate'])).toEqual(['6', '23']);
  });

  it.each([null, 23, 44])('Harita ekranı, seçili il %s: gidilmiş ilin sınırı bütün illerin üstünde bir kez daha çizilir', (selected) => {
    const store = createMapViewStore();
    store.setMapProvince(selected);
    const root = draw(
      <JournalProvider initialState={readyState(journal)}>
        <MapViewProvider store={store}>
          <MapScreen />
        </MapViewProvider>
      </JournalProvider>,
    );
    const all = paths(root);
    expectClasses(all, [23]);
    const overlay = all.filter((path) => classes(path) === OVERLAY);
    expect(overlay.map(({ attrs }) => attrs.d)).toEqual([turkeyMap.provinces[22].d]);
    expect(all.indexOf(overlay[0])).toBeGreaterThan(all.indexOf(provinceShapes(all).at(-1) as Element));
  });
});
