// Uygulamanın yazdığı harita dosyası geri okunur: adlar ve noktalar aynı gelir, atlasın her kaydı kendisine benzer çıkar.
import { describe, expect, it } from 'vitest';
import { LOCATED_ROWS } from '../../data/atlas/atlasCount.testHelper';
import { atlasByPlate } from '../../data/atlas/index';
import { atlasFor } from '../../data/atlas/merged';
import { gpxText } from '../export/gpx';
import { pointSets, selectPoints, type MapPoint } from '../export/pointSets';
import { recordIndex } from '../journal/derived';
import { SAMPLE_JOURNAL, SAMPLE_TRIP_IDS, SAMPLE_TRIP_JOURNAL } from '../journal/sampleJournal.testHelper';
import type { Journal } from '../journal/model';
import { readGpx, type GpxPoint } from './gpx';
import { encode } from './gpx.testHelper';
import { placePoints } from './points';

const SET = { name: 'Gittiklerim', route: false };
const ROUTE = { name: 'Karadeniz 2026: rota', route: true };

function readBack(text: string): readonly GpxPoint[] {
  const result = readGpx(encode(text));
  if (!result.ok) {
    throw new Error(`Okunamadı: ${result.error}`);
  }
  return result.points;
}
// Dosyada beş ondalık yazar; atlasın bazı noktaları daha uzundur.
const pointOf = ({ name, lat, lon }: MapPoint): GpxPoint => ({ name, lat: Number(lat.toFixed(5)), lon: Number(lon.toFixed(5)) });

// Kümenin dosyası ve içine yazılan noktalar, dışa aktarma ekranındaki gibi.
function exported(journal: Journal, id: string, withOwn = false) {
  const set = pointSets(journal, []).find((item) => item.id === id);
  if (!set) {
    throw new Error(`Küme yok: ${id}`);
  }
  const { points } = selectPoints(set, atlasFor(journal), withOwn);
  return { text: gpxText(set, points), points };
}

describe('yazılan dosyanın geri okunması', () => {
  const hard: MapPoint[] = [
    'Amca\'nın Yeri & "Şubesi" <2>',
    'Çay 👨‍👩‍👧 İĞÜŞÖÇ ığüşöç 𝄞',
    '&amp; &lt;b&gt; &#65;',
    ']]> <![CDATA[ <!-- --> </name>',
    '%41 \\u0041 {0}',
  ].map((name, index) => ({ type: 'yer', name, plate: 23, district: 'Sivrice & "Merkez"', lat: 38.5 + index / 1e5, lon: 39.25, own: index % 2 === 1 }));

  it('kaçışlı ve emojili adlar aynıdır', () => {
    expect(readBack(gpxText(SET, hard))).toEqual(hard.map(pointOf));
  });

  it('rota dosyasında adlar numarasıyla gelir; rte içindeki duraklar ikinci kez alınmaz', () => {
    expect(readBack(gpxText(ROUTE, hard))).toEqual(hard.map((point, index) => ({ ...pointOf(point), name: `${index + 1}. ${point.name}` })));
    const { text, points } = exported(SAMPLE_TRIP_JOURNAL, `rota-${SAMPLE_TRIP_IDS.nemrut}`);
    expect(points).toHaveLength(5);
    expect(readBack(text).map(({ name }) => name)).toEqual(points.map(({ name }, index) => `${index + 1}. ${name}`));
  });

  it('örnek defterin “Gittiklerim”i ve anahtarı açık kendi yerleri', () => {
    const visited = exported(SAMPLE_JOURNAL, 'gittiklerim');
    expect(visited.points).toHaveLength(69);
    expect(readBack(visited.text)).toEqual(visited.points.map(pointOf));
    const own: Journal = { ...SAMPLE_JOURNAL, own: { 'yer:kmja3kb12': { name: 'Bağ <evi>', province: 23, lat: 38.44512, lon: 39.3124, note: 'Not' } } };
    expect(readBack(exported(own, 'liste-kendi-yerlerin', true).text)).toEqual([{ name: 'Bağ <evi>', lat: 38.44512, lon: 39.3124 }]);
  });

  it('atlasın konumlu bütün kayıtları aynı ad ve noktayla gelir; her biri kendisine benzer, başka ilde görünen yalnızca yakınlıkla', async () => {
    const records = [...recordIndex(atlasByPlate)].flatMap(([key, { type, plate, record }]) =>
      type === 'lezzet' || record.lat === null || record.lon === null
        ? []
        : [{ key, point: { type, name: record.name, plate, district: record.district, lat: record.lat, lon: record.lon, own: false } satisfies MapPoint }],
    );
    expect(records.map(({ key }) => key).sort()).toEqual(LOCATED_ROWS.map(({ key }) => key).sort());
    const points = readBack(gpxText(SET, records.map(({ point }) => point)));
    expect(points).toEqual(records.map(({ point }) => pointOf(point)));
    const placed = await placePoints(points, atlasByPlate);
    expect(placed.map(({ similar }) => similar?.key)).toEqual(records.map(({ key }) => key));
    // Ad yalnızca noktanın ilinde aranır.
    const elsewhere = records.filter(({ point }, index) => placed[index].province !== point.plate);
    expect(elsewhere.length).toBeGreaterThan(0);
    expect(records.filter((_, index) => placed[index].similar?.by === 'near')).toEqual(elsewhere);
  });
});
