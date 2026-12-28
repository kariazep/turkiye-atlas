import { describe, expect, it } from 'vitest';
import { matchOsm, namesMatch } from './osm-match.ts';

// Bir enlem derecesi yaklaşık 111.195 metredir.
const metersNorth = (lat, meters) => lat + meters / 111_195;

const LAT = 38.5;
const LON = 39.2;
const place = (id, name, patch = {}) => ({ id, name, lat: LAT, lon: LON, ...patch });
const element = (osm, name, patch = {}) => ({ osm, name, lat: LAT, lon: LON, tags: {}, ...patch });
const pair = (province, { places = [], venues = [], elements = [] }) => ({
  atlas: { province, places, foods: [], venues },
  extract: { fetchedOn: '2026-12-12', elements },
});
const match = (records, previous = []) => matchOsm([pair(23, records)], previous);

describe('namesMatch', () => {
  it('harf, şapka ve noktalama farkını saymaz; biri ötekinin içinde geçiyorsa uyar', () => {
    expect(namesMatch('Kâzım Efendi Türbesi', 'KAZIM EFENDİ TÜRBESİ')).toBe(true);
    expect(namesMatch('İmera Manastırı', 'İmera Manastırı- Müze')).toBe(true);
    expect(namesMatch('Kümbet Camii (Havariler Kilisesi)', 'Kümbet camii')).toBe(true);
  });

  it('ayrı adlar ve boş ad uymaz', () => {
    expect(namesMatch('Dede Korkut Kümbeti', 'Dede Korkut Türbesi')).toBe(false);
    expect(namesMatch('Kale', '')).toBe(false);
    expect(namesMatch('–', 'Kale')).toBe(false);
  });
});

describe('matchOsm: öğenin seçilmesi', () => {
  it('3 metre içindeki tek öğe adaydır; ad uymasa da yazılır ve işaretlenir', () => {
    const { candidates, skipped } = match({
      places: [place('23-a', 'Ulu Cami'), place('23-b', 'Kale', { lat: 39 })],
      elements: [
        element('way/1', 'Harput Ulu Cami', { lat: metersNorth(LAT, 2.9), tags: { wikidata: 'Q1' } }),
        element('node/2', 'Seyir Terası', { lat: 39 }),
      ],
    });
    expect(candidates).toEqual([
      {
        key: 'yer:23-a',
        osm: 'way/1',
        fetchedOn: '2026-12-12',
        name: 'Harput Ulu Cami',
        lat: metersNorth(LAT, 2.9),
        lon: LON,
        nameMatches: true,
        shared: false,
        wikidata: 'Q1',
      },
      {
        key: 'yer:23-b',
        osm: 'node/2',
        fetchedOn: '2026-12-12',
        name: 'Seyir Terası',
        lat: 39,
        lon: LON,
        nameMatches: false,
        shared: false,
      },
    ]);
    expect(skipped).toEqual([]);
  });

  it('3 metreden uzaktaki öğe adı aynı olsa da aday değildir, seçilemeyen de sayılmaz', () => {
    const result = match({
      places: [place('23-a', 'Ulu Cami')],
      elements: [element('way/1', 'Ulu Cami', { lat: metersNorth(LAT, 3.1) })],
    });
    expect(result.candidates).toEqual([]);
    expect(result.skipped).toEqual([]);
    expect(result.located).toEqual({ yer: 1, mekan: 0 });
    expect(result.near).toEqual({ yer: 0, mekan: 0 });
  });

  it('birden çok öğede adı uyan tek öğe seçilir', () => {
    const { candidates, nearMultiple } = match({
      places: [place('23-a', 'Ulu Cami')],
      elements: [element('node/1', 'Çeşme'), element('way/2', 'Ulu Cami')],
    });
    expect(candidates.map((row) => row.osm)).toEqual(['way/2']);
    expect(nearMultiple).toBe(1);
  });

  it('birden çok öğede ad hiçbirine ya da birden çoğuna uyuyorsa kayıt dışarıda kalır', () => {
    const { candidates, skipped } = match({
      places: [place('23-a', 'Ulu Cami'), place('23-b', 'Kale', { lat: 39 })],
      elements: [
        element('node/1', 'Ulu Cami'),
        element('way/2', 'Ulu Cami'),
        element('node/3', 'Çeşme', { lat: 39 }),
        element('node/4', 'Seyir Terası', { lat: 39 }),
      ],
    });
    expect(candidates).toEqual([]);
    expect(skipped.map(({ key, options }) => [key, options.map(({ osm }) => osm)])).toEqual([
      ['yer:23-a', ['node/1', 'way/2']],
      ['yer:23-b', ['node/3', 'node/4']],
    ]);
  });

  it('kayıtta yazılı kimlik, daha yakın ve adı uyan öğeye karşı da kazanır', () => {
    const { candidates } = match({
      places: [place('23-a', 'Ulu Cami', { ids: { osm: 'way/9' } })],
      elements: [element('node/1', 'Ulu Cami'), element('way/9', 'Harput', { lat: 39 })],
    });
    expect(candidates).toMatchObject([{ osm: 'way/9', name: 'Harput', nameMatches: false }]);
  });

  it('kayıtta yazılı kimlik çekimde yoksa yerine başka öğe konmaz', () => {
    const { candidates, skipped } = match({
      places: [place('23-a', 'Ulu Cami', { ids: { osm: 'way/9' } })],
      elements: [element('node/1', 'Ulu Cami')],
    });
    expect(candidates).toEqual([]);
    expect(skipped.map(({ key }) => key)).toEqual(['yer:23-a']);
  });

  it('konumsuz mekân eşlenmez ve sayılmaz', () => {
    const result = match({
      venues: [place('23-a', 'Lokanta', { lat: null, lon: null }), place('23-b', 'Fırın')],
      elements: [element('node/1', 'Fırın')],
    });
    expect(result.candidates.map((row) => row.key)).toEqual(['mekan:23-b']);
    expect(result.located).toEqual({ yer: 0, mekan: 1 });
  });

  it('aynı öğeye uyan iki kayıt ayrı satırdır, ikisi de ortak işaretlenir', () => {
    const { candidates } = match({
      places: [place('23-a', 'Kervansaray'), place('23-b', 'Kale', { lat: 39 })],
      venues: [place('23-c', 'Kervansaray Restoranı')],
      elements: [element('way/1', 'Kervansaray'), element('way/2', 'Kale', { lat: 39 })],
    });
    expect(candidates.map(({ key, osm, shared }) => [key, osm, shared])).toEqual([
      ['yer:23-a', 'way/1', true],
      ['yer:23-b', 'way/2', false],
      ['mekan:23-c', 'way/1', true],
    ]);
  });

  it('sıra plaka, tür ve kimliktir; girdinin sırasından etkilenmez ve girdi değişmez', () => {
    const elements = [element('way/1', 'Kale')];
    const pairs = [
      pair(23, { places: [place('23-b', 'B'), place('23-a', 'A')], venues: [place('23-0', 'Ö')], elements }),
      pair(4, { places: [place('4-z', 'Z')], elements }),
    ];
    const before = structuredClone(pairs);
    const { candidates } = matchOsm(pairs, []);
    expect(candidates.map((row) => row.key)).toEqual(['yer:4-z', 'yer:23-a', 'yer:23-b', 'mekan:23-0']);
    expect(pairs).toEqual(before);
    expect(matchOsm(pairs.toReversed(), [])).toEqual(matchOsm(pairs, []));
  });
});

describe('matchOsm: elle yazılan satırlar', () => {
  const records = {
    places: [place('23-a', 'Ulu Cami'), place('23-b', 'Kale', { lat: 39 })],
    venues: [place('23-c', 'Lokanta', { lat: null, lon: null })],
    elements: [element('way/1', 'Ulu Cami'), element('way/2', 'Kale', { lat: 39 })],
  };
  const { candidates } = match(records);

  it.each(['kapali', 'elle'])('%s işaretli satır olduğu gibi kalır, ötekiler yeniden hesaplanır', (mark) => {
    const marked = { ...candidates[0], osm: 'node/77', name: 'Elle yazılan ad', [mark]: true };
    const edited = { ...candidates[1], osm: 'node/88', name: 'Bozuk' };
    const result = match(records, [marked, edited]);
    expect(result.candidates).toEqual([marked, candidates[1]]);
  });

  it('işaret yalnızca true iken korur', () => {
    const edited = { ...candidates[0], osm: 'node/77', kapali: false, elle: 'evet' };
    expect(match(records, [edited, candidates[1]]).candidates).toEqual(candidates);
  });

  it('seçilemeyen ya da konumsuz kayda elle satır eklenebilir ve kayıt artık dışarıda sayılmaz', () => {
    const twin = { ...records, elements: [...records.elements, element('node/3', 'Ulu Cami')] };
    expect(match(twin).skipped).toHaveLength(1);
    const picked = { ...candidates[0], osm: 'node/3', elle: true };
    const venue = { ...candidates[0], key: 'mekan:23-c', osm: 'node/5', elle: true };
    const result = match(twin, [venue, picked]);
    expect(result.candidates).toEqual([picked, candidates[1], venue]);
    expect(result.skipped).toEqual([]);
  });

  it('atlastan düşen kaydın satırı, işaretli olsa da silinir', () => {
    const gone = { ...candidates[0], key: 'yer:23-yok', elle: true };
    expect(match(records, [gone, ...candidates]).candidates).toEqual(candidates);
  });
});

describe('matchOsm: Wikidata etiketi', () => {
  it.each(['Q1;Q2', 'Q0', 'q5', 'Q5 ', 'Harput Kalesi', ''])('biçimi bozuk "%s" adaya alınmaz, bildirilir', (value) => {
    const { candidates, invalidWikidata } = match({
      places: [place('23-a', 'Ulu Cami')],
      elements: [element('way/1', 'Ulu Cami', { tags: { wikidata: value } })],
    });
    expect(candidates.map((row) => row.osm)).toEqual(['way/1']);
    expect(candidates[0]).not.toHaveProperty('wikidata');
    expect(invalidWikidata).toEqual([{ key: 'yer:23-a', osm: 'way/1', value }]);
  });

  it('biçimi doğru etiket adaya girer, bildirilmez', () => {
    const { candidates, invalidWikidata } = match({
      places: [place('23-a', 'Ulu Cami')],
      elements: [element('way/1', 'Ulu Cami', { tags: { wikidata: 'Q924948' } })],
    });
    expect(candidates[0].wikidata).toBe('Q924948');
    expect(invalidWikidata).toEqual([]);
  });
});
