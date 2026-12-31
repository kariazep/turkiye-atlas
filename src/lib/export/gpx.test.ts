// GPX yazıcısı: düzgün XML, şemanın alan sırası, kaçış, atıf ve telif, rota; kişisel bilginin dosyaya girmemesi.
import { describe, expect, it } from 'vitest';
import notice from '../../../NOTICE.md?raw';
import { atlasByPlate } from '../../data/atlas/index.ts';
import { atlasFor } from '../../data/atlas/merged';
import { EMPTY_JOURNAL, type Journal, type OwnPlace } from '../journal/model';
import { SAMPLE_JOURNAL, SAMPLE_TRIP_IDS, SAMPLE_TRIP_JOURNAL, fullJournal, recordKeys } from '../journal/sampleJournal.testHelper';
import { gpxText } from './gpx';
import { pointSets, selectPoints, type MapPoint } from './pointSets';
import { childText, childrenNamed, readXml, type XmlElement } from './xml.testHelper';

const point = (part: Partial<MapPoint> = {}): MapPoint => ({
  type: 'yer', name: 'Sümela Manastırı', plate: 61, district: 'Maçka', lat: 40.69011, lon: 39.65839, own: false, ...part,
});
const LIST = { name: 'Gittiklerim', route: false };
const ROUTE = { name: 'Karadeniz 2026: rota', route: true };

// Kümenin dosyası, ekranın üreteceği gibi.
function fileOf(journal: Journal, id: string, withOwn = false, stops: readonly string[] = []): string {
  const set = pointSets(journal, stops).find((item) => item.id === id);
  if (!set) {
    throw new Error(`Küme yok: ${id}`);
  }
  return gpxText(set, selectPoints(set, atlasFor(journal), withOwn).points);
}

const waypoints = (gpx: XmlElement) => childrenNamed(gpx, 'wpt');
const [metadataOf, routeOf] = ['metadata', 'rte'].map((name) => (gpx: XmlElement) => childrenNamed(gpx, name)[0]);

// GPX 1.1 şema açıklamasındaki (topografix.com) alan sırası.
const POINT_FIELDS = [
  'ele', 'time', 'magvar', 'geoidheight', 'name', 'cmt', 'desc', 'src', 'link', 'sym', 'type',
  'fix', 'sat', 'hdop', 'vdop', 'pdop', 'ageofdgpsdata', 'dgpsid', 'extensions',
];
const FIELDS: Readonly<Record<string, readonly string[]>> = {
  gpx: ['metadata', 'wpt', 'rte', 'trk', 'extensions'],
  metadata: ['name', 'desc', 'author', 'copyright', 'link', 'time', 'keywords', 'bounds', 'extensions'],
  copyright: ['year', 'license'],
  wpt: POINT_FIELDS,
  rtept: POINT_FIELDS,
  rte: ['name', 'cmt', 'desc', 'src', 'link', 'number', 'type', 'extensions', 'rtept'],
};
const REPEATABLE = ['wpt', 'rte', 'rtept'];

function expectSchemaOrder(element: XmlElement) {
  const order = FIELDS[element.name] ?? [];
  const places = element.children.map(({ name }) => order.indexOf(name));
  expect(places, element.name).not.toContain(-1);
  expect(places, element.name).toEqual([...places].sort((a, b) => a - b));
  for (const { name } of element.children.filter((child) => !REPEATABLE.includes(child.name))) {
    expect(childrenNamed(element, name), name).toHaveLength(1);
  }
  element.children.forEach(expectSchemaOrder);
}

describe('dosyanın biçimi', () => {
  it('kökte sürüm, üreten ve ad alanı vardır; alanlar şemanın sırasındadır', () => {
    const files = [
      fileOf(SAMPLE_JOURNAL, 'gittiklerim'),
      fileOf(SAMPLE_TRIP_JOURNAL, `rota-${SAMPLE_TRIP_IDS.nemrut}`),
      gpxText(LIST, [point({ own: true })]),
    ];
    for (const file of files) {
      const gpx = readXml(file);
      expect(gpx.name).toBe('gpx');
      expect(gpx.attributes).toEqual({ version: '1.1', creator: 'Türkiye Atlası', xmlns: 'http://www.topografix.com/GPX/1/1' });
      expectSchemaOrder(gpx);
    }
  });

  it('nokta; beş ondalıklı konum, ad, il ve ilçe, tür taşır', () => {
    const gpx = readXml(gpxText(LIST, [point(), point({ type: 'mekan', name: 'Fırın', plate: 23, district: undefined, lat: 39.0625, lon: 39.123456789 })]));
    expect(waypoints(gpx).map(({ attributes, children }) => [attributes, children.map(({ name, text }) => [name, text])])).toEqual([
      [{ lat: '40.69011', lon: '39.65839' }, [['name', 'Sümela Manastırı'], ['desc', 'Trabzon, Maçka'], ['type', 'Yer']]],
      [{ lat: '39.06250', lon: '39.12346' }, [['name', 'Fırın'], ['desc', 'Elazığ'], ['type', 'Mekân']]],
    ]);
    expect(childrenNamed(gpx, 'rte')).toEqual([]);
    expect(childText(metadataOf(gpx), 'name')).toBe('Gittiklerim');
  });

  it('örnek defterin dosyası atlasın noktalarını yinelemeden, defterin sırasıyla taşır', () => {
    const gpx = readXml(fileOf(SAMPLE_JOURNAL, 'gittiklerim'));
    expect(waypoints(gpx)).toHaveLength(69);
    const [first] = atlasByPlate[23].places;
    expect(waypoints(gpx)[0].attributes).toEqual({ lat: first.lat.toFixed(5), lon: first.lon.toFixed(5) });
    expect(childText(waypoints(gpx)[0], 'name')).toBe(first.name);
  });
});

describe('metnin kaçışı', () => {
  const kept = `Ali & Veli <b>"Han"</b> 'a' ]]> &amp; &#65; 😀 ğĞıİ\u00a0\u0085\u2028\tsekme\nsatır\r\nson`;
  const dropped = '\u0000\u0001\u0008\u000b\u000c\u001f\ufffe\uffff\ud83d';

  it('ayrılmış karakterler ve emoji aynen geri okunur; geçersiz karakterler ve tek kalmış vekil harfler atılır', () => {
    for (const name of [kept, `${dropped}${kept}`, [...kept].join(dropped), `${kept}\ud83d`, `\ude00${kept}`]) {
      const gpx = readXml(gpxText({ name, route: true }, [point({ name, district: name })]));
      expect(childText(metadataOf(gpx), 'name')).toBe(kept);
      expect(childText(waypoints(gpx)[0], 'name')).toBe(`1. ${kept}`);
      expect(childText(waypoints(gpx)[0], 'desc')).toBe(`Trabzon, ${kept}`);
      expect(childText(routeOf(gpx), 'name')).toBe(kept);
    }
  });

  it('satır sonuyla başlayan ve biten ad da aynen okunur', () => {
    for (const name of ['\nBağ\n', '\u2028', '\r', ' iki boşluk ', '\n\n']) {
      expect(childText(waypoints(readXml(gpxText(LIST, [point({ name })])))[0], 'name')).toBe(name);
    }
  });

  it('adın içindeki etiket yeni öğe açmaz', () => {
    const name = '</name><time>2026-07-12</time><name>';
    const gpx = readXml(gpxText(LIST, [point({ name })]));
    expect(childText(waypoints(gpx)[0], 'name')).toBe(name);
    expectSchemaOrder(gpx);
  });
});

describe('rota', () => {
  it('ad sırasıyla numaralanır; aynı noktalar rte içinde de aynı sırayla yazılır', () => {
    const gpx = readXml(gpxText(ROUTE, [point(), point({ name: 'Uzungöl', district: 'Çaykara', lat: 40.6, lon: 40.2 })]));
    expect(waypoints(gpx).map((item) => childText(item, 'name'))).toEqual(['1. Sümela Manastırı', '2. Uzungöl']);
    expect(childText(routeOf(gpx), 'name')).toBe(ROUTE.name);
    const same = ({ attributes, children }: XmlElement) => ({ attributes, children });
    expect(childrenNamed(routeOf(gpx), 'rtept').map(same)).toEqual(waypoints(gpx).map(same));
  });

  it('atlanan durak numara almaz', () => {
    const [first, closed, last] = recordKeys(23, 'yer');
    const [nameOfFirst, , nameOfLast] = atlasByPlate[23].places.map(({ name }) => name);
    const own = 'yer:kmja3kb12';
    const journal: Journal = { ...EMPTY_JOURNAL, closed: [closed], own: { [own]: { name: 'Bağ', province: 23, lat: 38.5, lon: 39.5 } } };
    const names = (withOwn: boolean) =>
      waypoints(readXml(fileOf(journal, 'rotam', withOwn, [first, closed, 'yer:23-dusmus', own, last]))).map((item) => childText(item, 'name'));
    expect(names(false)).toEqual([`1. ${nameOfFirst}`, `2. ${nameOfLast}`]);
    expect(names(true)).toEqual([`1. ${nameOfFirst}`, '2. Bağ', `3. ${nameOfLast}`]);
  });
});

describe('atıf ve telif', () => {
  const ATLAS = "Türkiye Atlası'ndan. Konumlar: © OpenStreetMap katkıda bulunanlar (ODbL 1.0), Wikidata ve Vikipedi. Bir kısmı tam yeri göstermez.";
  const descOf = (points: readonly MapPoint[]) => childText(metadataOf(readXml(gpxText(LIST, points))), 'desc');
  const copyrightOf = (points: readonly MapPoint[]) => childrenNamed(metadataOf(readXml(gpxText(LIST, points))), 'copyright')[0];

  it('atlas noktası taşıyan dosyada atıf ve ODbL telifi vardır; noktaların bir kısmının tam yeri göstermediği yazar', () => {
    expect(descOf([point()])).toBe(ATLAS);
    const copyright = copyrightOf([point()]);
    expect(copyright.attributes).toEqual({ author: 'OpenStreetMap katkıda bulunanlar' });
    expect(childText(copyright, 'license')).toBe('https://opendatacommons.org/licenses/odbl/1-0/');
  });

  it('atıfın sözü ve lisansın adresi NOTICE.md’dekidir', () => {
    expect(notice).toContain('© OpenStreetMap katkıda bulunanlar, ODbL 1.0 (lisans metni: <https://opendatacommons.org/licenses/odbl/1-0/>)');
  });

  it('kendi yerin de girdiyse konumunun o kaynaklardan olmadığı yazar, telif durur', () => {
    const mixed = [point(), point({ own: true })];
    expect(descOf(mixed)).toBe(`${ATLAS} Kendi eklediğim yerlerin konumu bu kaynaklardan değildir.`);
    expect(copyrightOf(mixed)).toBeDefined();
  });

  it('yalnızca kendi yerleri taşıyan dosyada telif yoktur', () => {
    expect(descOf([point({ own: true })])).toBe("Türkiye Atlası'nda kendi eklediğim yerler.");
    expect(copyrightOf([point({ own: true })])).toBeUndefined();
    expect(gpxText(LIST, [point({ own: true })])).not.toMatch(/OpenStreetMap|ODbL|odbl/);
  });
});

describe('dosyaya girmeyenler', () => {
  // Her kişisel alan, başka hiçbir yerde geçmeyen bir işaretle yazılır.
  const [KALE, CAMI] = recordKeys(23, 'yer');
  const [FOOD] = recordKeys(23, 'lezzet');
  const OWN: Readonly<Record<string, OwnPlace>> = {
    'yer:kmja3kb12': { name: 'ZZADBIR', province: 7, district: 'ZZILCEBIR', kind: 'baraj', lat: 36.98761, lon: 30.12349, note: 'ZZKENDINOTBIR' },
    'mekan:kmja3kb13': { name: 'ZZADIKI', province: 7, lat: 36.55557, lon: 31.77773, note: 'ZZKENDINOTIKI' },
  };
  const OWN_KEYS = Object.keys(OWN);
  const visit = { date: '2026-07-12', rating: 5, with: 'ZZKIMINLE', where: { text: 'ZZNEREDE' }, note: 'ZZNOT' } as const;
  const TRIP = 'gmja3k2x1';
  const journal: Journal = {
    ...EMPTY_JOURNAL,
    trips: {
      [TRIP]: { name: 'Karadeniz', start: '2026-07-10', end: '2026-07-19', note: 'ZZGEZINOTU', route: { stops: [KALE, ...OWN_KEYS, CAMI] } },
    },
    lists: { lmja3k9z0: { name: 'Çocuklarla', color: 'teal', items: [...OWN_KEYS, KALE, FOOD] } },
    own: OWN,
    goals: { 2026: { provinces: 77 } },
    entries: Object.fromEntries([KALE, FOOD, ...OWN_KEYS].map((key) => [key, { again: true, visits: [visit] }])),
  };
  const stops = [...OWN_KEYS, KALE];
  const sets = pointSets(journal, stops);
  const files = (withOwn: boolean) => sets.map((set) => [set.id, gpxText(set, selectPoints(set, atlasFor(journal), withOwn).points)] as const);

  it('anahtar kapalıyken hiçbir kümenin dosyasında kendi yerin adı, ilçesi, ili ve konumu yoktur', () => {
    expect(sets.map(({ id }) => id)).toEqual([
      'gittiklerim', 'rotam', 'yil-2026', `gezi-${TRIP}`, `rota-${TRIP}`, 'liste-lmja3k9z0', 'liste-tekrar', 'liste-kendi-yerlerin',
    ]);
    for (const [id, file] of files(false)) {
      expect(file, id).not.toMatch(/ZZ|kmja3k|Antalya|36[.,]98|30[.,]12|36[.,]55|31[.,]77/);
      expect(file, id).not.toContain('Kendi eklediğim');
    }
  });

  it('anahtar açıkken kendi yerin adı ve konumu girer', () => {
    for (const [id, file] of files(true)) {
      const points = waypoints(readXml(file)).filter((item) => childText(item, 'name')?.includes('ZZAD'));
      expect(points.map(({ attributes }) => attributes), id).toEqual([
        { lat: '36.98761', lon: '30.12349' },
        { lat: '36.55557', lon: '31.77773' },
      ]);
      expect(points.map((item) => childText(item, 'desc')), id).toEqual(['Antalya, ZZILCEBIR', 'Antalya']);
    }
  });

  it('kendi yerin notu, ziyaretin notu, kiminle, nerede, puan, tarih ve gezinin notu hiçbir hâlde girmez', () => {
    for (const [id, file] of [...files(false), ...files(true)]) {
      expect(file, id).not.toMatch(/ZZKENDINOT|ZZNOT|ZZKIMINLE|ZZNEREDE|ZZGEZINOTU|2026-07|12\.07|<time|Baraj|baraj/);
      const text = id === 'yil-2026' ? file.replaceAll("2026'da gittiklerim", '') : file;
      expect(text, id).not.toMatch(/2026/);
      // Öğeler yalnızca bunlardır: puan ya da not için alan yoktur.
      const names = [...file.matchAll(/<([a-z]+)/gi)].map(([, name]) => name);
      expect([...new Set(names)].filter((name) => !['xml', 'gpx', 'metadata', 'name', 'desc', 'copyright', 'license', 'wpt', 'type', 'rte', 'rtept'].includes(name))).toEqual([]);
    }
  });

  it('atlasın anlatımı, adresi ve kaynağı girmez', () => {
    const file = fileOf(SAMPLE_JOURNAL, 'gittiklerim');
    const [{ why, sources }] = atlasByPlate[23].places;
    expect(file).not.toContain(why);
    expect(file).not.toContain(sources[0]);
    expect(file).not.toMatch(/https?:(?!\/\/(?:www\.topografix\.com\/GPX\/1\/1"|opendatacommons\.org\/licenses\/odbl\/1-0\/<))/);
  });
});

describe('en kalabalık dosya', () => {
  it('atlasın bütün konumlu kayıtları 100 ms’nin altında yazılır', () => {
    const journal = fullJournal(() => ['2026-07-12']);
    const source = atlasFor(journal);
    const located = Object.values(atlasByPlate).flatMap(({ places, venues }) => [...places, ...venues]).filter(({ lat }) => lat !== null).length;
    const measure = () => {
      const start = performance.now();
      const [set] = pointSets({ ...journal }, []);
      const file = gpxText(set, selectPoints(set, source, false).points);
      return { ms: performance.now() - start, file };
    };
    const runs = Array.from({ length: 5 }, measure);
    expect(located).toBeGreaterThan(1200);
    expect(waypoints(readXml(runs[0].file))).toHaveLength(located);
    // Yük altında tek ölçüm sıçrayabilir: en iyisine bakılır.
    expect(Math.min(...runs.map(({ ms }) => ms))).toBeLessThan(100);
  });
});
