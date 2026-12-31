// Dosyadaki noktanın ili, ilçesi ve benzer kaydı. İl, noktayı içeren ilçe çiziminden bulunur; gerçek atlas ve gerçek
// çizimlerle sınanır.
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { LOCATED_ROWS } from '../../data/atlas/atlasCount.testHelper';
import { atlasByPlate } from '../../data/atlas/index';
import { atlasFor } from '../../data/atlas/merged';
import { loadDistricts } from '../../data/districts';
import { provinces } from '../../data/provinces';
import { parseRings, ringsContain } from '../../data/provinceGeometry';
import { isInShape, kmToEdge } from '../../data/shapeCheck.testHelper';
import { provinceAt, provinceContains, toMapPoint } from '../../data/turkeyMap';
import { strings } from '../../strings';
import { KM_PER_DEGREE, distanceKm, type Coordinates } from '../distance';
import { recordIndex } from '../journal/derived';
import { EMPTY_JOURNAL, MAX_DISTRICT_LENGTH, MAX_OWN_PLACES, createOwn, createOwnMany, parseJournalFile, serializeJournal, setClosed, type Journal } from '../journal/model';
import { randomOf } from '../journal/tripJournals.testHelper';
import { readGpx, type GpxPoint } from './gpx';
import { encode, ourFile } from './gpx.testHelper';
import { BATCH_SIZE, isAtBorder, ownInfoOf, placePoints, similarFinder, type ImportPoint } from './points';

const at = (lat: number, lon: number, name = 'Nokta'): GpxPoint => ({ name, lat, lon });
const provinceName = (plate: number | null) => (plate === null ? null : provinces[plate - 1].name);
const place = async (points: readonly GpxPoint[], journal: Pick<Journal, 'own' | 'closed'> = EMPTY_JOURNAL) => placePoints(points, atlasFor(journal));
// "Van, Bahçesaray"; ilçesiz nokta "Muğla, sınırda", eklenemeyen "dışarıda".
const where = (point: ImportPoint) =>
  point.province === null ? 'dışarıda' : `${provinceName(point.province)}, ${isAtBorder(point) ? 'sınırda' : point.district}`;
const locate = async (lat: number, lon: number) => where((await place([at(lat, lon)]))[0]);

// Atlasın konumlu yerleri ve mekânları.
const located = [...recordIndex(atlasByPlate)].flatMap(([key, { type, plate, record }]) =>
  type === 'lezzet' || record.lat === null || record.lon === null ? [] : [{ key, plate, record, name: record.name, lat: record.lat, lon: record.lon }],
);
const KALE = 'yer:23-harput-kalesi';
const castle = located.find(({ key }) => key === KALE) ?? located[0];

// Bütün illerin ilçe çizimleri.
const drawings = Object.values(
  import.meta.glob<{ plate: number; districts: { d: string }[] }>('../../data/districts/*.json', { eager: true, import: 'default' }),
);
// Noktayı içeren ilçe çiziminin ili; hiçbiri içermiyorsa undefined.
const drawnIn = (lat: number, lon: number) => drawings.find(({ districts }) => districts.some(({ d }) => isInShape(d, lat, lon)))?.plate;
const kmToProvince = (plate: number, lat: number, lon: number) =>
  Math.min(...(drawings.find((drawing) => drawing.plate === plate)?.districts ?? []).map(({ d }) => kmToEdge(d, lat, lon)));

describe('ilin bulunması', () => {
  let placed: ImportPoint[];
  beforeAll(async () => {
    placed = await place(located.map(({ name, lat, lon }) => at(lat, lon, name)));
  });

  it('atlasın konumlu bütün kayıtlarında yalnızca il sınırında olup çizimi öteki ilde kalan kaydın ili başkadır', () => {
    expect(located).toHaveLength(LOCATED_ROWS.length);
    const wrong = located.filter(({ plate }, index) => placed[index].province !== plate);
    expect(wrong.map(({ name }) => name)).toContain('Ağrı Dağı');
    expect(wrong).toEqual(located.filter(({ plate, lat, lon }) => ![plate, undefined].includes(drawnIn(lat, lon))));
    // Daha uzaktaki kaydın konumu ya da ili yanlış yazılmıştır.
    expect(wrong.filter(({ plate, lat, lon }) => kmToProvince(plate, lat, lon) > 3)).toEqual([]);
    const underground = located.findIndex(({ name }) => name.startsWith('Derinkuyu'));
    expect(where(placed[underground])).toBe('Nevşehir, Derinkuyu');
  });

  it('hiçbir ilçe çizimine düşmeyen kayıtların (kıyı, ada) ili doğrudur ve sınırda sayılır', () => {
    const border = located.filter((_, index) => isAtBorder(placed[index]));
    expect(border.length).toBeGreaterThan(0);
    expect(border.map(({ key }) => key)).toEqual(located.filter(({ lat, lon }) => drawnIn(lat, lon) === undefined).map(({ key }) => key));
    for (const { plate, lat, lon, name } of border) {
      expect(provinceAt(lat, lon), name).toBe(plate);
    }
  });

  it('büyük haritanın yanlış bildiği iç noktalar doğru il ve ilçeyle gelir', async () => {
    expect(await locate(38.0892, 42.717)).toBe('Van, Bahçesaray');
    expect(await locate(39.7581, 30.1)).toBe('Eskişehir, İnönü');
    expect(await locate(38.0957, 33.8441)).toBe('Konya, Emirgazi');
    expect(await locate(41.518, 41.548)).toBe('Artvin, Kemalpaşa');
    expect([provinceAt(38.0892, 42.717), provinceAt(39.7581, 30.1), provinceAt(38.0957, 33.8441)]).toEqual([13, 11, 68]);
  });

  it('Türkiye’nin dışındaki nokta eklenemez', async () => {
    const outside = [at(41.6168, 41.6367, 'Batum'), at(36.2021, 37.1343, 'Halep'), at(39.1067, 26.5547, 'Midilli'), at(35.1856, 33.3823, 'Lefkoşa'), at(48.8566, 2.3522, 'Paris'), at(0, 0, 'Sıfır')];
    for (const point of await place(outside)) {
      expect(point, point.name).toMatchObject({ province: null, district: null, similar: null });
      expect(isAtBorder(point), point.name).toBe(false);
      expect(ownInfoOf(point), point.name).toBeUndefined();
    }
  });

  it('sınıra yakın yabancı yerleşim komşu ilde ve sınırda gelir', async () => {
    const near: [name: string, lat: number, lon: number, province: string][] = [
      ['Meis', 36.15, 29.59, 'Antalya'],
      ['İstanköy', 36.893, 27.288, 'Muğla'],
      ['Kobani', 36.89, 38.353, 'Şanlıurfa'],
      ['Kamışlı', 37.0522, 41.2317, 'Mardin'],
      ['Azez', 36.586, 37.044, 'Kilis'],
      ['Zaho', 37.144, 42.682, 'Şırnak'],
      ['Kapıkule', 41.7167, 26.35, 'Edirne'],
    ];
    const placedNear = await place(near.map(([name, lat, lon]) => at(lat, lon, name)));
    expect(placedNear.map(where)).toEqual(near.map(([, , , province]) => `${province}, sınırda`));
  });

  it('ilçe dosyası yüklenemeyen ilde nokta ilçesiz ve sınırda gelir; öteki iller etkilenmez', async () => {
    const load = vi.fn(async (plate: number) => (plate === 23 ? null : loadDistricts(plate)));
    const points = [at(castle.lat, castle.lon), at(38.35, 38.31), at(castle.lat, castle.lon, 'İkinci')];
    const result = await placePoints(points, atlasByPlate, { loadDistricts: load });
    expect(result.map(where)).toEqual(['Elazığ, sınırda', 'Malatya, Battalgazi', 'Elazığ, sınırda']);
    // Her ilin çizimi bir kez istenir, uzak illerinki hiç istenmez.
    const asked = load.mock.calls.map(([plate]) => plate);
    expect(new Set(asked).size).toBe(asked.length);
    expect(asked.length).toBeLessThan(15);
  });

  it('ilçe adlarının hepsi defterin sınırına sığar', async () => {
    const maps = await Promise.all(provinces.map(({ plate }) => loadDistricts(plate)));
    const names = maps.flatMap((map) => map?.districts.map(({ name }) => name) ?? []);
    expect(names.length).toBeGreaterThan(900);
    expect(Math.max(...names.map(({ length }) => length))).toBeLessThanOrEqual(MAX_DISTRICT_LENGTH);
  });
});

describe('benzer kayıt', () => {
  const similarTo = async (point: GpxPoint, journal: Pick<Journal, 'own' | 'closed'> = EMPTY_JOURNAL) => (await place([point], journal))[0].similar;
  // Noktanın m metre kuzeyi.
  const north = ({ lat, lon }: Coordinates, m: number) => ({ lat: lat + m / 1000 / KM_PER_DEGREE, lon });
  const own = (name: string, point: Coordinates, key = 'yer:kmja3kb12', journal: Journal = EMPTY_JOURNAL) =>
    createOwn(journal, key, { name, province: 23, lat: Number(point.lat.toFixed(5)), lon: Number(point.lon.toFixed(5)) });
  // Elazığ'da, 200 metre içinde atlas kaydı olmayan bir nokta.
  const EMPTY_SPOT = { lat: 38.6, lon: 39.6 };

  it('aynı ilde katlanmış adı aynı atlas kaydı, uzakta da olsa benzerdir', async () => {
    expect(await similarTo({ name: ' HARPUT  kalesi', ...EMPTY_SPOT })).toEqual({ by: 'name', isOwn: false, key: KALE, name: 'Harput Kalesi' });
    // Lezzet de atlas kaydıdır.
    const food = atlasByPlate[23].foods[0];
    expect(await similarTo({ name: food.name, ...EMPTY_SPOT })).toEqual({ by: 'name', isOwn: false, key: `lezzet:${food.id}`, name: food.name });
    // Aynı ad başka ilde benzer sayılmaz.
    expect(await similarTo(at(39.6, 32.6, 'Harput Kalesi'))).toBeNull();
    expect(await similarTo({ name: 'Bambaşka', ...EMPTY_SPOT })).toBeNull();
    expect(await similarTo({ name: "'", ...EMPTY_SPOT }, own("'", { lat: 38.4, lon: 39.4 }))).toBeNull();
  });

  it('kendi yerin atlas kaydından ayrı söylenir; aynı adda en yakını yazılır', async () => {
    const mine = own('harput kalesi', EMPTY_SPOT);
    expect(await similarTo({ name: 'Harput Kalesi', ...EMPTY_SPOT }, mine)).toEqual({ by: 'name', isOwn: true, key: 'yer:kmja3kb12', name: 'harput kalesi' });
    expect(await similarTo(at(castle.lat, castle.lon, 'Harput Kalesi'), mine)).toMatchObject({ by: 'name', isOwn: false, key: KALE });
    // Konumu olmayan aynı adlı kayıt da benzerdir, ama konumlu olan öne geçer.
    const plain = createOwn(EMPTY_JOURNAL, 'mekan:kmja3kb13', { name: 'Bizim Fırın', province: 23 });
    expect(await similarTo({ name: 'Bizim Fırın', ...EMPTY_SPOT }, plain)).toMatchObject({ by: 'name', isOwn: true, key: 'mekan:kmja3kb13' });
    const both = own('Bizim fırın', { lat: 38.3, lon: 39.9 }, 'yer:kmja3kb14', plain);
    expect(await similarTo({ name: 'Bizim Fırın', ...EMPTY_SPOT }, both)).toMatchObject({ key: 'yer:kmja3kb14' });
  });

  it('atlastaki yer alınmışsa ikisi aynı uzaklıktadır; kendi yerin yazılır', async () => {
    const [point] = await place([at(castle.lat, castle.lon, 'Harput Kalesi')]);
    const taken = createOwnMany(EMPTY_JOURNAL, [{ key: 'yer:kmja3kb12', info: ownInfoOf(point) ?? { name: '', province: 0 } }]);
    expect(await similarTo(point, taken)).toMatchObject({ by: 'name', isOwn: true, key: 'yer:kmja3kb12' });
    expect(await similarTo({ ...point, name: 'Başka' }, taken)).toMatchObject({ by: 'near', isOwn: true, distanceKm: 0 });
  });

  it('199 metredeki kayıt benzerdir, 201 metredeki değildir; her yönde', async () => {
    const mine = own('Bağ', EMPTY_SPOT);
    for (const [m, expected] of [[199, 'Bağ'], [201, undefined]] as const) {
      const lonStep = m / 1000 / (KM_PER_DEGREE * Math.cos((EMPTY_SPOT.lat * Math.PI) / 180));
      const around = [north(EMPTY_SPOT, m), north(EMPTY_SPOT, -m), { lat: EMPTY_SPOT.lat, lon: EMPTY_SPOT.lon + lonStep }, { lat: EMPTY_SPOT.lat, lon: EMPTY_SPOT.lon - lonStep }];
      for (const point of around) {
        expect(distanceKm(point, EMPTY_SPOT) * 1000).toBeCloseTo(m, 0);
        const similar = await similarTo({ name: 'Başka', ...point }, mine);
        expect(similar?.name, `${m} m`).toBe(expected);
        if (similar?.by === 'near') {
          expect(similar.isOwn).toBe(true);
          expect(similar.distanceKm * 1000).toBeCloseTo(m, 0);
        }
      }
    }
  });

  it('yakındakilerin en yakını yazılır; ad eşleşmesi yakınlıktan önce gelir; komşu ilin kaydı da yakındır', async () => {
    let journal = own('Uzak', north(EMPTY_SPOT, 150));
    journal = own('Yakın', north(EMPTY_SPOT, -60), 'mekan:kmja3kb13', journal);
    expect(await similarTo({ name: 'Başka', ...EMPTY_SPOT }, journal)).toMatchObject({ by: 'near', key: 'mekan:kmja3kb13', name: 'Yakın' });
    expect(await similarTo({ name: 'Uzak', ...EMPTY_SPOT }, journal)).toMatchObject({ by: 'name', key: 'yer:kmja3kb12' });
    expect(await similarTo({ name: 'Harput Kalesi', ...EMPTY_SPOT }, journal)).toMatchObject({ by: 'name', key: KALE });
    const neighbour = createOwn(EMPTY_JOURNAL, 'yer:kmja3kb12', { name: 'Komşu', province: 44, ...EMPTY_SPOT });
    expect(await similarTo({ name: 'Başka', ...EMPTY_SPOT }, neighbour)).toMatchObject({ by: 'near', name: 'Komşu' });
  });

  it('adı olmayan noktanın yer tutucusu ad değildir: uzaktaki başka bir adsız yer benzer sayılmaz, yakındaki sayılır', async () => {
    const result = readGpx(encode(`<gpx><wpt lat="${EMPTY_SPOT.lat}" lon="${EMPTY_SPOT.lon}"/></gpx>`));
    const [nameless] = result.ok ? result.points : [];
    expect(nameless.name).toBe(strings.importPlaces.unnamed);
    expect(await similarTo(nameless, own(nameless.name, { lat: 38.4, lon: 39.4 }))).toBeNull();
    const near = own(nameless.name, north(EMPTY_SPOT, 60));
    expect(await similarTo(nameless, near)).toMatchObject({ by: 'near', isOwn: true, key: 'yer:kmja3kb12' });
    // Adı olan nokta, adsız alınmış yerin yanında da yakınlıkla bulunur.
    expect(await similarTo({ name: 'Bağ', ...EMPTY_SPOT }, near)).toMatchObject({ by: 'near', name: nameless.name });
  });

  it('kapandı denmiş kayıt da benzer sayılır', async () => {
    const closed = setClosed(EMPTY_JOURNAL, KALE, true);
    expect(recordIndex(atlasFor(closed)).get(KALE)?.record).toMatchObject({ status: 'kapandi' });
    expect(await similarTo(at(castle.lat, castle.lon, 'Harput Kalesi'), closed)).toMatchObject({ by: 'name', key: KALE });
    expect(await similarTo(at(castle.lat, castle.lon, 'Başka'), closed)).toMatchObject({ by: 'near', key: KALE });
  });

  it('defter değişince yalnızca benzerlik yeniden hesaplanabilir', async () => {
    const [point] = await place([{ name: 'Bağ', ...EMPTY_SPOT }]);
    expect(point.similar).toBeNull();
    const mine = own('Bağ', EMPTY_SPOT);
    expect(similarFinder(atlasFor(mine))(point, 23)).toMatchObject({ by: 'name', isOwn: true });
  });

  it('kendi dosyamız geri okununca bütün atlas noktaları benzer gelir; adları rotada numaralıyken de', async () => {
    const points = located.map(({ name, lat, lon }) => at(lat, lon, name));
    for (const isRoute of [false, true]) {
      const result = readGpx(encode(ourFile(points, isRoute)));
      expect(result.ok).toBe(true);
      const placed = await place(result.ok ? result.points : []);
      expect(placed).toHaveLength(points.length);
      expect(placed.filter(({ similar }) => similar === null)).toEqual([]);
      if (!isRoute) {
        // Ad eşleşmeyenler, çizimi öteki ilde kalan sınırdaki kayıtlardır; onlar da yakınlıkla bulunur.
        const elsewhere = located.filter(({ plate, lat, lon }) => ![plate, undefined].includes(drawnIn(lat, lon)));
        expect(located.filter((_, index) => placed[index].similar?.by !== 'name')).toEqual(elsewhere);
      }
    }
  });
});

describe('deftere yazılacak bilgi', () => {
  it('yalnızca ad, il, ilçe ve noktadır; katı okuyucudan geçer', async () => {
    const result = readGpx(encode(ourFile([{ name: 'a'.repeat(200), lat: 38.6, lon: 39.6 }, { name: 'Ada', lat: 36.15, lon: 29.59 }])));
    const infos = (await place(result.ok ? result.points : [])).map(ownInfoOf);
    expect(infos).toStrictEqual([
      { name: 'a'.repeat(80), province: 23, district: 'Elâzığ Merkez', lat: 38.6, lon: 39.6 },
      { name: 'Ada', province: 7, lat: 36.15, lon: 29.59 },
    ]);
    const entries = infos.flatMap((info, index) => (info ? [{ key: `yer:kmja3k${100 + index}`, info }] : []));
    const journal = createOwnMany(EMPTY_JOURNAL, entries);
    // Hiçbir alan kaydedilirken değişmez.
    expect(Object.values(journal.own ?? {})).toStrictEqual(infos);
    expect(parseJournalFile(serializeJournal(journal)).journal).toStrictEqual(journal);
  });

  it('eklenebilir görünen her nokta deftere yazılabilir: tek bir geçersiz nokta hepsini durdururdu', async () => {
    const names = ['Bağ', ' a'.repeat(90), '😀'.repeat(60), '\u200bx', '<b>', "'", '\u0301', ''];
    const points = Array.from({ length: 1500 }, (_, index) => `<wpt lat="${34.9 + random() * 8.2}" lon="${24.9 + random() * 21.2}"><name><![CDATA[${names[index % names.length]}]]></name></wpt>`);
    const result = readGpx(encode(`<gpx>${points.join('')}</gpx>`));
    const infos = (await place(result.ok ? result.points : [])).flatMap((point) => ownInfoOf(point) ?? []);
    expect(infos.length).toBeGreaterThan(MAX_OWN_PLACES);
    for (let start = 0; start < infos.length; start += MAX_OWN_PLACES) {
      const part = infos.slice(start, start + MAX_OWN_PLACES);
      const journal = createOwnMany(EMPTY_JOURNAL, part.map((info, index) => ({ key: `yer:kmja3k${100 + index}`, info })));
      expect(Object.values(journal.own ?? {})).toStrictEqual(part);
      expect(parseJournalFile(serializeJournal(journal)).journal).toStrictEqual(journal);
    }
  });
});

const random = randomOf(17);

describe('parçalı iş', () => {
  const spread = Array.from({ length: 2000 }, (_, index) => at(Number((36.2 + random() * 5.6).toFixed(5)), Number((26.5 + random() * 17.5).toFixed(5)), `Yer ${index}`));

  it('200 noktada bir ara verir; sonuç verilen sıradadır ve parçaya bölünmekten etkilenmez', async () => {
    const steps: string[] = [];
    const pause = vi.fn(async () => {
      steps.push('ara');
    });
    const points = spread.slice(0, 401);
    const result = await placePoints(points, atlasByPlate, { pause });
    expect(BATCH_SIZE).toBe(200);
    expect(pause).toHaveBeenCalledTimes(2);
    expect(result.map(({ name }) => name)).toEqual(points.map(({ name }) => name));
    expect(result.slice(200, 210)).toEqual(await place(points.slice(200, 210)));
    pause.mockClear();
    expect(await placePoints(spread.slice(0, 200), atlasByPlate, { pause })).toHaveLength(200);
    expect(await placePoints([], atlasByPlate, { pause })).toEqual([]);
    expect(pause).not.toHaveBeenCalled();
  });

  it('kutuyla eleme sonucu değiştirmez: 14 birim payla içeren illerin ilçe çizimlerine tek tek bakmakla aynıdır', async () => {
    const points = spread.slice(0, 300);
    const maps = await Promise.all(provinces.map(({ plate }) => loadDistricts(plate)));
    const expected = points.map(({ lat, lon }) => {
      const found = provinces
        .filter(({ plate }) => provinceContains(plate, lat, lon, 14))
        .flatMap(({ plate }) => maps[plate - 1]?.districts.map(({ name, d }) => ({ plate, name, d })) ?? [])
        .find(({ d }) => ringsContain(parseRings(d), toMapPoint(lat, lon)));
      return found ? [found.plate, found.name] : [provinceAt(lat, lon), null];
    });
    expect((await place(points)).map(({ province, district }) => [province, district])).toEqual(expected);
    expect(expected.filter(([, district]) => district !== null).length).toBeGreaterThan(150);
  });

  it('500 noktalık dosya 300 ms’nin, 2.000 noktalık dosya 1.200 ms’nin altında okunup işlenir', async () => {
    for (const [count, limit] of [[500, 300], [2000, 1200]] as const) {
      const bytes = encode(ourFile(spread.slice(0, count)));
      let fastest = Infinity;
      // Yavaş çıkarsa yeniden ölçülür: makine o an yüklüyse tek ölçüm yanıltırdı.
      for (let attempt = 0; attempt < 10 && fastest >= limit; attempt += 1) {
        const start = performance.now();
        const result = readGpx(bytes);
        const placed = await place(result.ok ? result.points : []);
        fastest = Math.min(fastest, performance.now() - start);
        expect(placed).toHaveLength(count);
      }
      expect(fastest, `${count} nokta`).toBeLessThan(limit);
    }
  });
});

describe('yaklaşık konumlu mekân', () => {
  it('konumsuz sayılır: noktasındaki başka adlı nokta ona yakın sayılmaz', () => {
    const [venue] = atlasByPlate[23].venues;
    const spot = { lat: 38.68, lon: 39.22 };
    const finderOf = (patch: object) => similarFinder({ 23: { ...atlasByPlate[23], places: [], venues: [{ ...venue, ...patch }] } });
    const point = at(spot.lat, spot.lon, 'Bambaşka');
    expect(finderOf({ lat: null, lon: null, approx: { ...spot, radius: 100 } })(point, 23)).toBeNull();
    // Aynı nokta kesin koordinat olsaydı yakınlıkla eşleşirdi.
    expect(finderOf(spot)(point, 23)).toMatchObject({ by: 'near', key: `mekan:${venue.id}` });
  });
});
