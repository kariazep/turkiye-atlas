import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { emptyZoom } from './map/zoom';
import { INITIAL_MAP_VIEW, MapViewProvider, createMapViewStore, useMapView } from './mapViewState';

describe('harita görünümü deposu', () => {
  it('yaklaşmayı harita kimliğine göre tutar; aynı durum yeniden yazılınca haber vermez', () => {
    const store = createMapViewStore();
    const listener = vi.fn();
    const unsubscribe = store.subscribe(listener);
    const [one, two] = [emptyZoom('a'), emptyZoom('b')];
    store.setZoom('bir', one);
    store.setZoom('iki', two);
    store.setZoom('bir', one);
    expect(store.getState().zooms).toEqual({ bir: one, iki: two });
    expect(listener).toHaveBeenCalledTimes(2);
    unsubscribe();
    store.setZoom('bir', two);
    expect(listener).toHaveBeenCalledTimes(2);
    expect(INITIAL_MAP_VIEW).toMatchObject({ zooms: {}, sectionViews: {}, nearbyView: 'list', itineraryView: 'list', mapProvince: null });
    expect(createMapViewStore().getState()).toEqual(INITIAL_MAP_VIEW);
  });

  it('görünüm seçimi bölüme göre ayrıdır; Yakınımda, Rotam ve seçili il kendi alanındadır, değişmeyen yazım haber vermez', () => {
    const store = createMapViewStore();
    const listener = vi.fn();
    store.subscribe(listener);
    store.setSectionView('gezilecek', 'list');
    store.setNearbyView('list');
    store.setItineraryView('list');
    store.setMapProvince(null);
    expect(listener).not.toHaveBeenCalled();
    expect(store.getState()).toEqual(INITIAL_MAP_VIEW);
    for (let time = 0; time < 2; time += 1) {
      store.setSectionView('gezilecek', 'map');
      store.setNearbyView('map');
      store.setItineraryView('map');
      store.setMapProvince(23);
    }
    expect(listener).toHaveBeenCalledTimes(4);
    expect(store.getState()).toEqual({ ...INITIAL_MAP_VIEW, sectionViews: { gezilecek: 'map' }, nearbyView: 'map', itineraryView: 'map', mapProvince: 23 });
    store.setSectionView('mekanlar', 'map');
    store.setSectionView('gezilecek', 'list');
    store.setMapProvince(null);
    expect(store.getState()).toMatchObject({ sectionViews: { gezilecek: 'list', mekanlar: 'map' }, mapProvince: null });
  });

  it('bölümün görünümünü ve Harita sekmesinde seçili ili tutar; aynı seçim yeniden yazılınca haber vermez', () => {
    const store = createMapViewStore();
    const listener = vi.fn();
    store.subscribe(listener);
    store.setSectionView('gezilecek', 'map');
    store.setSectionView('gezilecek', 'map');
    store.setMapProvince(23);
    store.setMapProvince(23);
    expect(store.getState()).toEqual({ ...INITIAL_MAP_VIEW, sectionViews: { gezilecek: 'map' }, mapProvince: 23 });
    expect(listener).toHaveBeenCalledTimes(2);
    store.setSectionView('gezilecek', 'list');
    store.setMapProvince(null);
    expect(store.getState()).toEqual({ ...INITIAL_MAP_VIEW, sectionViews: { gezilecek: 'list' } });
  });

  it('Yakınımda\'nın görünümü açılışta listedir; aynı seçim yeniden yazılınca haber vermez, yaklaşmaya dokunmaz', () => {
    const store = createMapViewStore();
    const listener = vi.fn();
    const zoom = emptyZoom('a');
    store.setZoom('bir', zoom);
    store.subscribe(listener);
    store.setNearbyView('list');
    expect(listener).not.toHaveBeenCalled();
    store.setNearbyView('map');
    store.setNearbyView('map');
    expect(listener).toHaveBeenCalledTimes(1);
    expect(store.getState()).toEqual({ ...INITIAL_MAP_VIEW, zooms: { bir: zoom }, nearbyView: 'map' });
    expect(createMapViewStore().getState().nearbyView).toBe('list');
  });

  it("Yol üstü'nün seçimleri boş, 25 km ve süzgeçsiz başlar; yalnızca yazılan alan değişir, yeni depoya geçmez", () => {
    const store = createMapViewStore();
    const { corridor } = store.getState();
    expect(corridor).toEqual({
      from: undefined,
      to: null,
      chain: [],
      nearKm: 25,
      filters: { kind: 'all', status: 'all' },
      view: 'list',
      rowLimit: 60,
    });
    store.setCorridor({ from: 23, nearKm: 50 });
    expect(store.getState()).toEqual({ ...INITIAL_MAP_VIEW, corridor: { ...corridor, from: 23, nearKm: 50 } });
    expect(createMapViewStore().getState().corridor).toEqual(corridor);
  });

  it('sağlayıcı olmadan boş depo gibi çalışır', () => {
    const Names = () => <p>{Object.keys(useMapView().zooms).join(' ')}</p>;
    expect(renderToStaticMarkup(<Names />)).toBe('<p></p>');
    const store = createMapViewStore();
    store.setZoom('bir', emptyZoom('a'));
    expect(renderToStaticMarkup(<MapViewProvider store={store}><Names /></MapViewProvider>)).toBe('<p>bir</p>');
  });
});
