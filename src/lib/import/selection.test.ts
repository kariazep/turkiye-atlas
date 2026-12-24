// İçe alınan dosyanın listesi: sırası, seçili gelenler, “Hepsini seç” ve kalan yerin seçimi durdurması.
import { describe, expect, it } from 'vitest';
import { atlasByPlate } from '../../data/atlas/index';
import { createOwn, EMPTY_JOURNAL } from '../journal/model';
import { atlasFor } from '../../data/atlas/merged';
import { encode, ourFile } from './gpx.testHelper';
import type { ImportPoint } from './points';
import { allAddable, defaultSelection, openGpxFile, toggled, within, withSimilar } from './selection';

const at = (name: string, lat: number, lon: number) => ({ name, lat, lon });
const POINTS = [
  at('Batum', 41.6168, 41.6367),
  at('Tepe çay bahçesi', 38.6, 39.6),
  at('Harput Kalesi', 38.61, 39.61),
  at('Paris', 48.85, 2.35),
  at('Meis', 36.15, 29.59),
  at('Köy pazarı', 39.05, 38.49),
];
const file = (text: string, name = 'kaydettiklerim.gpx') => ({ name, size: text.length, arrayBuffer: async () => encode(text).buffer as ArrayBuffer });
const open = async (points = POINTS) => {
  const opened = await openGpxFile(file(ourFile(points)), atlasByPlate);
  if (!opened.ok) {
    throw new Error(opened.error);
  }
  return opened.file;
};
const names = (points: readonly ImportPoint[], indexes: Iterable<number>) => [...indexes].map((index) => points[index].name);

describe('dosyanın açılması', () => {
  it('eklenebilenler dosyadaki sırayla önce gelir, eklenemeyenler sondadır', async () => {
    const { name, points, source } = await open();
    expect(points.map((point) => point.name)).toEqual(['Tepe çay bahçesi', 'Harput Kalesi', 'Meis', 'Köy pazarı', 'Batum', 'Paris']);
    expect([name, source]).toEqual(['kaydettiklerim.gpx', atlasByPlate]);
  });

  it('okunamayan dosyanın kodu olduğu gibi gelir', async () => {
    expect(await openGpxFile(file('<kml/>'), atlasByPlate)).toEqual({ ok: false, error: 'not-gpx' });
    expect(await openGpxFile({ ...file(''), size: 3e6 }, atlasByPlate)).toEqual({ ok: false, error: 'too-large' });
  });
});

describe('seçim', () => {
  it('benzer, sınırdaki ve eklenemeyen nokta seçili gelmez; “Hepsini seç” yalnızca eklenemeyenleri dışarıda bırakır', async () => {
    const { points } = await open();
    expect(names(points, defaultSelection(points))).toEqual(['Tepe çay bahçesi', 'Köy pazarı']);
    expect(names(points, allAddable(points))).toEqual(['Tepe çay bahçesi', 'Harput Kalesi', 'Meis', 'Köy pazarı']);
  });

  it('dokunuş seçer ve bırakır; verilen küme değişmez', () => {
    const selected: ReadonlySet<number> = new Set([1, 2]);
    expect([...toggled(selected, 5, 10)]).toEqual([1, 2, 5]);
    expect([...toggled(selected, 1, 10)]).toEqual([2]);
    expect([...selected]).toEqual([1, 2]);
  });

  it('kalan yer dolunca seçim durur: listede önce gelenler kalır, yeni seçim eklenmez, bırakılan yerine başkası seçilebilir', () => {
    const selected = new Set([7, 1, 5, 3]);
    expect([...within(selected, 4)]).toEqual([7, 1, 5, 3]);
    expect([...within(selected, 2)]).toEqual([1, 3]);
    expect([...within(selected, 0)]).toEqual([]);
    // Defterdeki yer sayısı sınırı aşmış olsa da.
    expect([...within(selected, -1)]).toEqual([]);
    expect([...toggled(selected, 9, 2)]).toEqual([1, 3]);
    expect([...toggled(selected, 5, 2)]).toEqual([1, 3]);
    expect([...toggled(new Set([3]), 9, 2)]).toEqual([3, 9]);
  });
});

describe('defter değişince', () => {
  it('yalnızca benzerlik yeniden bulunur; eklenemeyen nokta olduğu gibi kalır', async () => {
    const { points } = await open();
    const source = atlasFor(createOwn(EMPTY_JOURNAL, 'yer:kmja3kb12', { name: 'Köy pazarı', province: 44 }));
    const next = withSimilar(points, source);
    expect(next.map(({ similar }) => similar && [similar.by, similar.name, similar.isOwn])).toEqual([
      null, ['name', 'Harput Kalesi', false], null, ['name', 'Köy pazarı', true], null, null,
    ]);
    const places = (list: readonly ImportPoint[]) => list.map((point) => ({ ...point, similar: null }));
    expect(places(next)).toEqual(places(points));
    expect(points[3].similar).toBeNull();
  });
});
