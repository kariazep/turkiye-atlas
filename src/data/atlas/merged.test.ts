// Birleşik dizin: kendi yeri yokken atlasın kendisi, varken yalnızca o ilin yeni nesnesi; önbellek ve değişmezlik.
import { describe, expect, it } from 'vitest';
import { createJournalController, readyState } from '../../lib/journal/controller';
import { EMPTY_JOURNAL, type Journal, type OwnPlace } from '../../lib/journal/model';
import { createJournalStorage, createMemoryAdapter } from '../../lib/journal/storage';
import { atlasByPlate } from './index';
import { findRecord } from './lookup';
import { atlasFor } from './merged';
import type { AtlasPlace, AtlasVenue } from './types';

// Bütün atlas dondurulur: dizin kurulurken bir nesnesi bile değişse katı kipte hata çıkar.
function deepFreeze(value: unknown): void {
  if (value !== null && typeof value === 'object' && !Object.isFrozen(value)) {
    Object.freeze(value);
    Object.values(value).forEach(deepFreeze);
  }
}
Object.values(atlasByPlate).forEach(deepFreeze);

const [YER, MEKAN, MALATYA] = ['yer:kmja3kb12', 'mekan:kmja3kb13', 'yer:kmja3kb14'];
const own: Record<string, OwnPlace> = {
  [YER]: { name: 'Dedemin bağı', province: 23, district: 'Sivrice', kind: 'doga', lat: 38.5, lon: 39.25, note: 'Anahtar komşuda.' },
  [MEKAN]: { name: 'Köşedeki fırın', province: 23 },
  [MALATYA]: { name: 'Kayısı bahçesi', province: 44 },
};
const journal: Journal = { ...EMPTY_JOURNAL, own };

describe('birleşik dizin', () => {
  it('kendi yeri ve kapandı notu olmayan defterde atlasın kendisidir; yalnızca bilinmeyen kaydın notu da bunu değiştirmez', () => {
    expect(atlasFor(EMPTY_JOURNAL)).toBe(atlasByPlate);
    expect(atlasFor({ closed: ['mekan:23-sonraki-surumde', YER] })).toBe(atlasByPlate);
  });

  it('aynı own nesnesiyle aynı dizin döner, araya başka defter girse de; başka own yeni dizindir', () => {
    const first = atlasFor(journal);
    const other = atlasFor({ own: { ...own } });
    expect(other).not.toBe(first);
    const marked: Journal = { ...journal, entries: { [YER]: { wish: '2026-12-23' } } };
    expect(atlasFor(marked)).toBe(first);
  });

  it('işaret dokunuşu ve geri al dizini yeniden kurdurmaz', () => {
    const controller = createJournalController({ storage: createJournalStorage(createMemoryAdapter()), initialState: readyState(journal) });
    const first = atlasFor(controller.getState().journal);
    controller.addVisit('yer', '23-harput-kalesi');
    controller.setWish('yer', 'kmja3kb14', true);
    controller.undo();
    expect(controller.getState().journal).not.toBe(journal);
    expect(atlasFor(controller.getState().journal)).toBe(first);
    controller.dispose();
  });

  it('yalnızca kendi yeri olan illerin nesneleri yenidir; atlas kayıtları aynı nesnelerdir', () => {
    const merged = atlasFor(journal);
    expect(Object.keys(merged)).toEqual(Object.keys(atlasByPlate));
    for (const [plate, file] of Object.entries(atlasByPlate)) {
      const mine = merged[Number(plate)];
      if (plate === '23' || plate === '44') {
        const { places, venues, ...rest } = mine;
        expect(places.slice(0, file.places.length)).toEqual(file.places);
        expect(places.every((place, index) => index >= file.places.length || place === file.places[index])).toBe(true);
        expect(venues.slice(0, file.venues.length)).toEqual(file.venues);
        expect({ ...file, ...rest }).toEqual(file);
        expect(mine.foods).toBe(file.foods);
      } else {
        expect(mine, plate).toBe(file);
      }
    }
    expect(merged[23].places).toHaveLength(atlasByPlate[23].places.length + 1);
    expect(merged[23].venues).toHaveLength(atlasByPlate[23].venues.length + 1);
    expect(merged[44].places).toHaveLength(atlasByPlate[44].places.length + 1);
  });

  it('kendi kaydı ayırt edilir; yazılmamış bilgi uydurulmaz, konumsuz yerin konumu null’dur', () => {
    const merged = atlasFor(journal);
    expect(findRecord(merged[23], 'yer', 'kmja3kb12')?.record).toStrictEqual({
      own: true,
      id: 'kmja3kb12',
      name: 'Dedemin bağı',
      kind: 'doga',
      district: 'Sivrice',
      why: 'Anahtar komşuda.',
      lat: 38.5,
      lon: 39.25,
    });
    expect(findRecord(merged[44], 'yer', 'kmja3kb14')?.record).toEqual({ own: true, id: 'kmja3kb14', name: 'Kayısı bahçesi', kind: 'diger', lat: null, lon: null });
    expect(findRecord(merged[23], 'mekan', 'kmja3kb13')?.record).toEqual({ own: true, id: 'kmja3kb13', name: 'Köşedeki fırın', foods: [], lat: null, lon: null });
    const atlasRecords: (AtlasPlace | AtlasVenue)[] = Object.values(atlasByPlate).flatMap(({ places, venues }) => [...places, ...venues]);
    expect(atlasRecords.some((record) => 'own' in record)).toBe(false);
  });

  it('formun ilçe adı atlasınkiyle birleşir: “Elâzığ Merkez” atlasta “Merkez”dir; öteki adlar olduğu gibi kalır', () => {
    const districtOf = (province: number, district: string) =>
      atlasFor({ own: { [YER]: { name: 'Yer', province, district } } })[province].places.at(-1)?.district;
    expect(districtOf(23, 'Elâzığ Merkez')).toBe('Merkez');
    expect(districtOf(12, 'Bingöl Merkez')).toBe('Merkez');
    expect(districtOf(23, 'Sivrice')).toBe('Sivrice');
    expect(districtOf(23, 'Bingöl Merkez')).toBe('Bingöl Merkez');
  });
});

describe('kapandı notları', () => {
  const PLACE = 'yer:23-harput-kalesi';
  const venue = atlasByPlate[44].venues[0];

  it('kaydı atlasın kapandı dediği gibi gösterir, notun sahibini ayrı yazar; yalnızca o illerin nesneleri yenidir', () => {
    const merged = atlasFor({ closed: [`mekan:${venue.id}`, PLACE] });
    const original = atlasByPlate[23].places.find(({ id }) => `yer:${id}` === PLACE);
    expect(merged[23].places.find(({ id }) => `yer:${id}` === PLACE)).toEqual({ ...original, status: 'kapandi', userClosed: true });
    expect(merged[44].venues[0]).toEqual({ ...venue, status: 'kapandi', userClosed: true });
    expect(original).not.toHaveProperty('status');
    for (const [plate, file] of Object.entries(atlasByPlate)) {
      const mine = merged[Number(plate)];
      expect(mine === file, plate).toBe(plate !== '23' && plate !== '44');
      expect(mine.places.filter((place, index) => place !== file.places[index]).length, plate).toBe(plate === '23' ? 1 : 0);
      expect(mine.foods).toBe(file.foods);
    }
  });

  it('kendi yerine de konur; own ve closed aynıyken aynı dizindir, biri değişince yenidir', () => {
    const closed = [YER];
    const merged = atlasFor({ own, closed });
    expect(findRecord(merged[23], 'yer', YER.slice(4))?.record).toMatchObject({ own: true, status: 'kapandi', userClosed: true });
    expect(atlasFor({ own, closed })).toBe(merged);
    expect(atlasFor({ own, closed: [MEKAN] })).not.toBe(merged);
    expect(atlasFor({ own: { ...own }, closed })).not.toBe(merged);
    expect(atlasFor({ own })).not.toBe(merged);
    expect(findRecord(atlasFor({ own })[23], 'yer', YER.slice(4))?.record).not.toHaveProperty('status');
  });
});
