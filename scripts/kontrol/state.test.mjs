import { deflateRawSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { getSourceRegistry } from '../../src/data/sources.ts';
import { readAtlasDir } from '../lib/atlas-dir.ts';
import { atlasRecords } from './records.ts';
import { advanceFindings, emptyState, findStateLine, findingRows, readStateLine, shortKey, statusOf, writeStateLine } from './state.mjs';

const CLOSED = 'osm|closed:disused|yer:23-harput-kalesi';
const MOVED = 'osm|moved|yer:23-harput-kalesi';
const LINK = 'links|gone|https://a.example/sayfa?x=1';
const shelf = (...ids) => ids.map((id) => ({ key: `shelf|stale|mekan:${id}` }));

const SAMPLE = {
  month: '2027-02',
  commented: '2027-01',
  findings: [
    { key: CLOSED, since: '2027-01', fixed: null, checked: true, meters: null },
    { key: MOVED, since: '2027-02', fixed: null, checked: false, meters: 350 },
    { key: LINK, since: '2027-01', fixed: '2027-02', checked: false, meters: null },
    { key: 'shelf|stale|mekan:23-lokanta', since: '2027-02', fixed: null, checked: false, meters: null },
  ],
  gone: [
    { url: 'https://a.example/', firstOn: '2027-01-03', code: 404, confirmed: true },
    { url: 'https://b.example/', firstOn: '2027-02-03', code: 'ENOTFOUND', confirmed: false },
  ],
};
const pack = (rows) => `<!-- aylik-kontrol-durum:1 ${deflateRawSync(JSON.stringify(rows)).toString('base64')} -->`;

describe('durum satırı', () => {
  it('yazılan durum tek satırdır ve aynen geri okunur', () => {
    const line = writeStateLine(SAMPLE);
    expect(line).toMatch(/^<!-- aylik-kontrol-durum:1 [A-Za-z0-9+/=]+ -->$/);
    expect(readStateLine(line)).toEqual({ state: SAMPLE, reset: null });
    expect(readStateLine(writeStateLine(emptyState()))).toEqual({ state: emptyState(), reset: null });
  });

  it('gövdeden bulunur; web arayüzünün satır sonları okumayı bozmaz', () => {
    const line = writeStateLine(SAMPLE);
    expect(findStateLine(`# Başlık\r\n- [x] bulgu\r\n${line}\r\n`)).toBe(line);
    expect(findStateLine('# Başlık\nmetin')).toBeNull();
  });

  it('satır yoksa ya da bozuksa sıfırdan başlar ve nedenini söyler', () => {
    expect(readStateLine(null)).toEqual({ state: emptyState(), reset: 'missing' });
    const line = writeStateLine(SAMPLE);
    for (const broken of [line.slice(0, -10), line.replace(':1 ', ':2 '), line.replace(/ [A-Za-z0-9+/]{8}/, ' AAAAAAAA'), '<!-- aylik-kontrol-durum:', pack('metin'), pack([])]) {
      expect(readStateLine(findStateLine(`gövde\n${broken}`))).toEqual({ state: emptyState(), reset: 'broken' });
    }
  });

  it.each([
    ['tanınmayan bulgu', [null, null, [['osm|closed:<b>|yer:23-x', '2027-01', 0, 0, 0]], []]],
    ['kayıt anahtarı olmayan hedef', [null, null, [['osm|missing|@biri', '2027-01', 0, 0, 0]], []]],
    ['http olmayan adres', [null, null, [], [['javascript:alert(1)', '2027-01-03', 404, 0]]]],
    ['satır taşıyan adres', [null, null, [['links|gone|https://a.example/ <!--', '2027-01', 0, 0, 0]], []]],
    ['bozuk ay', ['2027-13', null, [], []]],
    ['yinelenen bulgu', [null, null, [[MOVED, '2027-01', 0, 0, 350], [MOVED, '2027-01', 0, 0, 350]], []]],
    ['tanınmayan kod', [null, null, [], [['https://a.example/', '2027-01-03', 'metin', 0]]]],
  ])('elle değiştirilmiş durum (%s) bozuk sayılır', (_, rows) => {
    expect(readStateLine(pack(rows)).reset).toBe('broken');
  });

  // Biçimi doğru ama alanları birbirini tutmayan satır: kabul edilseydi bulgunun cümlesi kurulamazdı.
  const GONE_ROW = ['https://a.example/sayfa?x=1', '2027-01-03', 404, 1];
  it.each([
    ['kaymanın metresi yok', [[MOVED, '2027-01', 0, 0, 0]], []],
    ['kaymanın metresi eşiği aşmıyor', [[MOVED, '2027-01', 0, 0, 200]], []],
    ['düzelen kaymanın metresi yok', [[MOVED, '2027-01', '2027-02', 0, 0]], []],
    ['kayma olmayan bulguda metre var', [[CLOSED, '2027-01', 0, 0, 350]], []],
    ['süren bağlantı bulgusunun adresi yok', [[LINK, '2027-01', 0, 0, 0]], []],
    ['bakılan bağlantı bulgusunun adresi yok', [[LINK, '2027-01', 0, 1, 0]], []],
    ['bağlantı bulgusunun adresi hâlâ bekliyor', [[LINK, '2027-01', 0, 0, 0]], [[...GONE_ROW.slice(0, 3), 0]]],
    ['bağlantı bulgusunun yalnızca başka adresi var', [[LINK, '2027-01', 0, 0, 0]], [['https://a.example/', ...GONE_ROW.slice(1)]]],
  ])('içeriği tutarsız durum (%s) bozuk sayılır', (_, findings, gone) => {
    expect(readStateLine(pack(['2027-02', null, findings, gone]))).toEqual({ state: emptyState(), reset: 'broken' });
  });

  it.each([
    ['eşiği aşan kayma', [[MOVED, '2027-01', 0, 0, 201]], []],
    ['iki ayda da açılmayan adresin bulgusu', [[LINK, '2027-01', 0, 1, 0]], [GONE_ROW]],
    ['düzelen bağlantı bulgusunun adresi kalmaz', [[LINK, '2027-01', '2027-02', 0, 0]], []],
  ])('tutarlı durum okunur: %s', (_, findings, gone) => {
    expect(readStateLine(pack(['2027-02', null, findings, gone])).reset).toBeNull();
  });

  it('küçük satırdan açılan dev veri okunmaz', () => {
    // Biçimi düzgündür; yalnızca boyutu yüzünden okunmaz.
    const text = `[null,null,[],[]${' '.repeat(50_000_000)}]`;
    const bomb = `<!-- aylik-kontrol-durum:1 ${deflateRawSync(text).toString('base64')} -->`;
    expect(bomb.length).toBeLessThan(100_000);
    expect(readStateLine(bomb)).toEqual({ state: emptyState(), reset: 'broken' });
  });

  it('bütün kayıtlar ve adresler durumdayken de geri okunur, konunun harf sınırına sığar', () => {
    const findings = atlasRecords(readAtlasDir('src/data/atlas')).map(({ key }, index) => ({
      key: `shelf|stale|${key}`,
      since: '2028-12',
      fixed: null,
      checked: index % 2 === 0,
      meters: null,
    }));
    const urls = new Set([...getSourceRegistry().values()].flatMap(({ url }) => url ?? []));
    const gone = [...urls].map((url) => ({ url, firstOn: '2028-12-03', code: 404, confirmed: false }));
    const state = { month: '2028-12', commented: null, findings, gone };
    const line = writeStateLine(state);
    expect(readStateLine(line).state).toEqual(state);
    expect(line.length).toBeLessThan(45_000);
  });

  it('geri okunamayacak durum yazılmaz', () => {
    expect(() => writeStateLine({ ...SAMPLE, findings: [{ ...SAMPLE.findings[0], key: 'osm|missing|Yer' }] })).toThrow(/geri okunamıyor/);
  });
});

describe('bulgunun ömrü', () => {
  // Çalışmaları sırayla uygular. Her çalışma: ay, bugünkü bulgular (null: okunamadı) ve gövdedeki işaretli satırlar.
  // Sonuç: çalışma başına anahtar → durum; bakılanlar "bakıldı".
  function play(...runs) {
    let findings = [];
    return runs.map(([month, current, { ticked = [], reset = null } = {}]) => {
      const marks = new Set(findingRows(findings).filter(({ entries }) => entries.some(({ key }) => ticked.includes(key))).map(({ short }) => short));
      if (reset !== null) findings = [];
      findings = advanceFindings({ findings, marks, reset, month, current: { osm: [], links: [], shelf: [], ...current } });
      return Object.fromEntries(findings.map((entry) => [entry.key, entry.checked ? 'checked' : statusOf(entry, month)]));
    });
  }
  const osm = (...keys) => ({ osm: keys.map((key) => ({ key })) });

  it('ilk görüldüğü ay yeni, sonraki aylarda süren, kaybolduğu ay düzelendir; sonra listeden çıkar', () => {
    expect(play(['2027-02', osm(CLOSED)], ['2027-03', osm(CLOSED)], ['2027-04', osm(CLOSED)], ['2027-05', {}], ['2027-06', {}])).toEqual([
      { [CLOSED]: 'new' },
      { [CLOSED]: 'ongoing' },
      { [CLOSED]: 'ongoing' },
      { [CLOSED]: 'fixed' },
      {},
    ]);
  });

  it('aynı ay ikinci çalışma yeniyi sürene çevirmez, düzeleni düşürmez', () => {
    const [, second, third] = play(['2027-02', osm(CLOSED)], ['2027-03', osm(MOVED)], ['2027-03', osm(MOVED)]);
    expect(second).toEqual({ [CLOSED]: 'fixed', [MOVED]: 'new' });
    expect(third).toEqual(second);
  });

  it('aynı ay içinde görünüp kaybolan bulgu düzelen sayılmaz; düzelip geri gelen süren olur', () => {
    expect(play(['2027-03', osm(MOVED)], ['2027-03', {}])).toEqual([{ [MOVED]: 'new' }, {}]);
    expect(play(['2027-02', osm(MOVED)], ['2027-03', {}], ['2027-03', osm(MOVED)]).at(-1)).toEqual({ [MOVED]: 'ongoing' });
  });

  it('bakılan bulgu üçüncü ve sonraki çalışmalarda da listelenmez', () => {
    const runs = play(['2027-02', osm(CLOSED)], ['2027-03', osm(CLOSED), { ticked: [CLOSED] }], ['2027-04', osm(CLOSED)], ['2027-05', osm(CLOSED)]);
    expect(runs.map((run) => run[CLOSED])).toEqual(['new', 'checked', 'checked', 'checked']);
  });

  it('nedeni değişen bulgu yeniden çıkar', () => {
    const demolished = CLOSED.replace('disused', 'demolished');
    const runs = play(['2027-02', osm(CLOSED)], ['2027-03', osm(demolished), { ticked: [CLOSED] }]);
    expect(runs[1]).toMatchObject({ [demolished]: 'new' });
  });

  it('okunamayan denetimin bulguları olduğu gibi kalır, öteki denetim ilerler', () => {
    const runs = play(
      ['2027-02', { ...osm(CLOSED, MOVED), links: [{ key: LINK }] }],
      ['2027-03', { osm: null }, { ticked: [MOVED] }],
      ['2027-04', osm(CLOSED, MOVED)],
    );
    expect(runs[1]).toEqual({ [CLOSED]: 'ongoing', [MOVED]: 'checked', [LINK]: 'fixed' });
    expect(runs[2]).toEqual({ [CLOSED]: 'ongoing', [MOVED]: 'checked' });
  });

  it('okunamayan ayda da geçen ay düzelen artık listelenmez', () => {
    expect(play(['2027-02', osm(CLOSED)], ['2027-03', {}], ['2027-04', { osm: null }]).at(-1)).toEqual({});
  });

  describe('artık izlenmeyen hedef', () => {
    const OTHER = 'osm|missing|yer:23-baska';
    const advance = (findings, { marks = [], ...current }) =>
      advanceFindings({
        findings,
        marks: new Set(marks),
        reset: null,
        month: '2027-03',
        current: { osm: [], links: [], shelf: [], ...current },
        isTracked: (check, target) => !['osm yer:23-harput-kalesi', 'links https://a.example/sayfa?x=1', 'shelf mekan:23-a'].includes(`${check} ${target}`),
      });
    const entry = (key, extra = {}) => ({ key, since: '2027-02', fixed: null, checked: false, meters: null, ...extra });

    it('eski bulgusu durumdan düşer, düzelen sayılmaz; izlenen hedefin kaybolan bulgusu düzelir', () => {
      const before = [entry(CLOSED), entry(LINK, { checked: true }), entry(OTHER)];
      expect(advance(before, {})).toEqual([entry(OTHER, { fixed: '2027-03' })]);
    });

    it('denetim o ay okunamadıysa ya da bulgu bu ay düzelmişse de düşer', () => {
      expect(advance([entry(CLOSED), entry(OTHER)], { osm: null })).toEqual([entry(OTHER)]);
      expect(advance([entry(CLOSED, { fixed: '2027-03' })], {})).toEqual([]);
    });

    it('raf ömrü satırının işareti, satırdan çıkan kayda karşın kalanları kapsar', () => {
      const [a, b] = ['shelf|stale|mekan:23-a', 'shelf|stale|mekan:23-b'];
      const before = [entry(a), entry(b)];
      const [{ short }] = findingRows(before);
      expect(advance(before, { marks: [short], shelf: [{ key: b }] })).toEqual([entry(b, { checked: true })]);
    });
  });

  it('kaymanın metresi son okunan değerdir', () => {
    const run = (findings, meters, month) =>
      advanceFindings({ findings, marks: new Set(), reset: null, month, current: { osm: [{ key: MOVED, meters }], links: [], shelf: [] } });
    const [entry] = run(run([], 350, '2027-02'), 420, '2027-03');
    expect(entry).toMatchObject({ since: '2027-02', meters: 420 });
  });

  it('durum satırı kaybolduysa gövdedeki işaretler yine uygulanır', () => {
    const marks = new Set([shortKey(CLOSED)]);
    const input = { findings: [], marks, month: '2027-03', current: osm(CLOSED, MOVED) };
    const checked = (reset) => advanceFindings({ ...input, reset }).filter((entry) => entry.checked).map(({ key }) => key);
    expect(checked('broken')).toEqual([CLOSED]);
    // Durum sağlamsa işaret yalnızca önceki listenin satırlarına aittir.
    expect(checked(null)).toEqual([]);
  });

  describe('raf ömrü il satırı', () => {
    const [a, b, c, other] = ['23-a', '23-b', '23-c', '44-a'];
    const key = (id) => `shelf|stale|mekan:${id}`;

    it('il başına tek satırdır ve bakılmamış kayıtları kapsar', () => {
      const findings = advanceFindings({ findings: [], marks: new Set(), reset: null, month: '2027-06', current: { osm: [], links: [], shelf: shelf(a, b, other) } });
      expect(findingRows(findings).map(({ entries }) => entries.map((entry) => entry.key))).toEqual([[key(a), key(b)], [key(other)]]);
    });

    it('kutu o an satırda sayılan kayıtları kapsar; sonradan dolan kayıt yeni satır olur, düzeltilen kayıt satırı geri getirmez', () => {
      const runs = play(
        ['2027-06', { shelf: shelf(a, b) }],
        ['2027-07', { shelf: shelf(a, b, c) }, { ticked: [key(a)] }],
        ['2027-08', { shelf: shelf(b, c) }],
      );
      expect(runs[1]).toEqual({ [key(a)]: 'checked', [key(b)]: 'checked', [key(c)]: 'new' });
      expect(runs[2]).toMatchObject({ [key(b)]: 'checked', [key(c)]: 'ongoing' });
    });

    it('bir bölümü düzeltilen satır kalanları kapsar; hepsi düzeltildiyse düzelenleri', () => {
      const entries = (...fixed) => [a, b].map((id, index) => ({ key: key(id), since: '2027-06', fixed: fixed[index], checked: false }));
      const covered = (list) => findingRows(list).map((item) => item.entries.map((entry) => entry.key));
      expect(covered(entries('2027-07', null))).toEqual([[key(b)]]);
      expect(covered(entries('2027-07', '2027-07'))).toEqual([[key(a), key(b)]]);
    });

    it('satırın kısa özeti kapsadığı kayıtlarla değişir', () => {
      const shorts = [shelf(a), shelf(a, b)].map((list) => findingRows(list.map((item) => ({ ...item, fixed: null, checked: false })))[0].short);
      expect(shorts[0]).toMatch(/^[0-9a-f]{12}$/);
      expect(shorts[0]).not.toBe(shorts[1]);
    });
  });
});
