// İçe almanın bellekteki durumu: yeni dosya her şeyi sıfırlar, geri yükleme siler, dosya yokken değişiklik olmaz.
import { describe, expect, it, vi } from 'vitest';
import { atlasByPlate } from '../data/atlas/index';
import { createImportStore, type ImportState } from './importState';
import type { ImportFile } from './import/selection';
import { ROW_STEP } from './searchState';

const file = (name: string): ImportFile => ({
  name,
  source: atlasByPlate,
  points: [{ name: 'Bağ', lat: 38.6, lon: 39.6, province: 23, district: 'Sivrice', similar: null }],
});
const EMPTY: ImportState = { file: null, type: 'yer', selected: new Set(), rowLimit: ROW_STEP, added: null, undone: null };
const added = [{ key: 'yer:kmja3kb12', info: { name: 'Bağ', province: 23 }, index: 0 }];

describe('içe almanın durumu', () => {
  it('yeni dosya öncekinin türünü, satır sınırını, sonucunu ve geri alınanını sıfırlar', () => {
    const store = createImportStore();
    expect(store.getState()).toEqual(EMPTY);
    store.open(file('a.gpx'), new Set([0]));
    store.change({ type: 'mekan', rowLimit: 120, added, undone: { removed: 1, kept: 0 } });
    expect(store.getState()).toMatchObject({ type: 'mekan', rowLimit: 120, added });
    const next = file('b.gpx');
    store.open(next, new Set());
    expect(store.getState()).toEqual({ ...EMPTY, file: next });
  });

  it('silinince boştur; dosya yokken değişiklik bir şey yapmaz', () => {
    const store = createImportStore();
    store.open(file('a.gpx'), new Set([0]));
    store.clear();
    expect(store.getState()).toEqual(EMPTY);
    store.change({ added });
    expect(store.getState()).toEqual(EMPTY);
  });

  it('yalnızca değişiklikte haber verir', () => {
    const store = createImportStore();
    const listener = vi.fn();
    const stop = store.subscribe(listener);
    store.clear();
    expect(listener).not.toHaveBeenCalled();
    store.open(file('a.gpx'), new Set([0]));
    const { selected } = store.getState();
    store.change({ type: 'yer', selected });
    expect(listener).toHaveBeenCalledTimes(1);
    store.change({ type: 'mekan' });
    expect(listener).toHaveBeenCalledTimes(2);
    stop();
    store.clear();
    expect(listener).toHaveBeenCalledTimes(2);
  });
});
