// Komutun tamamı, ağ taklidiyle: gerçek atlas ve kaynak kütüğü, küçük bir kimlik dosyası, sahte Overpass ve sahte siteler.
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { getSourceRegistry } from '../../src/data/sources.ts';
import { turkeyDate } from './clock.mjs';
import { fakeClock } from './fakeClock.testHelper.mjs';
import { fakeOverpass, osmElement } from './fakeOverpass.testHelper.mjs';
import { RESULT_FILE, runMonthlyCheck } from './run.mjs';
import { countBy, firstToExpire, quietMonth, staleBy } from './shelf.testHelper.mjs';
import { shortKey, writeStateLine } from './state.mjs';

const POINT = { lat: 38.7, lon: 39.25 };
const row = (key, osm, name, extra = {}) => ({ key, osm, fetchedOn: '2026-12-12', name, ...POINT, nameMatches: true, shared: false, ...extra });
const CASTLE = row('yer:23-harput-kalesi', 'way/97700117', 'Harput Kalesi');
const FILLER = ['yer:1-taskopru', 'yer:23-harput-ulu-camii', 'mekan:23-balakgazi-tesisleri'].map((key, index) => row(key, `node/${index + 1}`, 'Ad', { nameMatches: false }));
const CANDIDATES = [CASTLE, ...FILLER];
const SAME = CANDIDATES.map(({ osm, name }) => osmElement(osm, { ...POINT, tags: { name } }));
const CASTLE_CLOSED = [osmElement(CASTLE.osm, { ...POINT, tags: { name: 'Harput Kalesi', 'disused:tourism': 'attraction' } }), ...SAME.slice(1)];

const urls = [...new Set([...getSourceRegistry().values()].flatMap(({ url }) => url ?? []))];
const [DEAD, BLOCKED] = urls;

let dir;
beforeAll(() => {
  dir = mkdtempSync(join(tmpdir(), 'kontrol-'));
});
afterAll(() => rmSync(dir, { recursive: true, force: true }));

// Bir çalışma. input: --state dosyasının içeriği; sites: adres → durum kodu, yanıt ya da hata kodu (kalanı 200); message:
// site hatalarının metni.
async function run(day, { input = { state: null, checked: [] }, candidates = CANDIDATES, elements = SAME, sites = {}, overpass, message = 'ağ' } = {}) {
  const { clock, run: play } = fakeClock(`${day}T05:17:00Z`);
  const server = fakeOverpass(elements, { answer: overpass });
  const out = mkdtempSync(join(dir, 'cikti-'));
  const stateFile = join(out, 'girdi.json');
  writeFileSync(stateFile, JSON.stringify(input));
  const candidatesPath = join(out, 'kimlik.json');
  writeFileSync(candidatesPath, JSON.stringify({ records: candidates }));
  const request = async ({ url }) => {
    const answer = sites[url] ?? sites.all ?? 200;
    if (typeof answer === 'string') throw Object.assign(new Error(message), { code: answer });
    return typeof answer === 'number' ? { status: answer } : answer;
  };
  const args = ['--out', out, '--state', stateFile];
  const lines = [];
  await play(
    runMonthlyCheck(args, { clock, fetchImpl: server.fetchImpl, request, candidatesPath, log: (line) => lines.push(line) }),
  );
  return { result: JSON.parse(readFileSync(join(out, RESULT_FILE), 'utf8')), files: readdirSync(out).sort(), calls: server.calls, lines };
}

// Sonraki çalışmanın girdisi: önceki sonucun durum satırı ve işaretlenen bulguların özetleri.
const after = ({ result }, checked = []) => ({ state: writeStateLine(result.state.next), checked });

describe('aylık kontrol komutu', () => {
  it('bulguları, sayıları ve yeni durumu tek dosyaya yazar', async () => {
    const { result, files } = await run('2027-02-03', { elements: CASTLE_CLOSED, sites: { [DEAD]: 404, [BLOCKED]: 403 } });
    expect(files).toEqual(['girdi.json', 'kimlik.json', 'sonuc.json']);
    expect(result).toMatchObject({
      version: 1,
      today: '2027-02-03',
      month: '2027-02',
      totals: { new: 1, ongoing: 0, fixed: 0, checked: 0 },
      nothingAnswered: false,
    });
    expect(result.checks.osm).toMatchObject({ status: 'read', reason: null, counts: { records: 4, elements: 4, recordsWithFindings: 1 } });
    expect(result.checks.links).toMatchObject({
      status: 'read',
      counts: { addresses: urls.length, ok: urls.length - 2, gone: 1, unreachable: 1, unreachableBy: { refused: 1 }, refusedHosts: 1 },
    });
    expect(result.checks.shelf).toMatchObject({ counts: { stale: 0 }, next: firstToExpire('2027-02-03') });
    const key = 'osm|closed:disused|yer:23-harput-kalesi';
    expect(result.findings).toEqual([
      {
        key,
        short: shortKey(key),
        check: 'osm',
        status: 'new',
        since: '2027-02',
        unread: false,
        reason: 'closed',
        record: 'yer:23-harput-kalesi',
        name: 'Harput Kalesi',
        plate: 23,
        province: 'Elazığ',
        osm: 'way/97700117',
        tag: 'disused',
        meters: null,
      },
    ]);
    expect(result.pending).toHaveLength(1);
    expect(result.pending[0]).toMatchObject({ url: DEAD, firstOn: '2027-02-03', month: '2027-02', code: 404 });
    expect(result.pending[0].sources.length).toBeGreaterThan(0);
    expect(result.pending[0].recordCount).toBeGreaterThan(0);
    expect(result.state).toMatchObject({ reset: 'missing', next: { month: '2027-02', commented: null } });
  });

  it('aydan aya: bekleyen adres bulgu olur, bakılan listeden çıkar, düzelen bildirilir', async () => {
    const february = await run('2027-02-03', { elements: CASTLE_CLOSED, sites: { [DEAD]: 404 } });
    const march = await run('2027-03-03', { input: after(february), elements: CASTLE_CLOSED, sites: { [DEAD]: 'ENOTFOUND' } });
    expect(march.result.state.reset).toBeNull();
    expect(march.result.totals).toEqual({ new: 1, ongoing: 1, fixed: 0, checked: 0 });
    expect(march.result.pending).toEqual([]);
    expect(march.result.findings[1]).toMatchObject({ check: 'links', reason: 'gone', url: DEAD, code: 'ENOTFOUND', status: 'new' });

    const april = await run('2027-04-03', { input: after(march, [march.result.findings[0].short]), elements: CASTLE_CLOSED });
    expect(april.result.totals).toEqual({ new: 0, ongoing: 0, fixed: 1, checked: 1 });
    expect(april.result.findings).toMatchObject([{ check: 'links', url: DEAD, status: 'fixed', code: null }]);

    const may = await run('2027-05-03', { input: after(april), elements: CASTLE_CLOSED });
    expect(may.result.findings).toEqual([]);
    expect(may.result.totals.checked).toBe(1);
  });

  it('raf ömrü il başına tek satırdır: sayı, en çok beş ad ve kayıtlar', async () => {
    // İki çalışmanın arasında yeni dolan kayıt yoktur: ikincisi birincinin satırlarını görür.
    const [first, second] = quietMonth('2027-07-01');
    const { result } = await run(first);
    const rows = result.findings.filter(({ check }) => check === 'shelf');
    expect(Object.fromEntries(rows.map(({ plate, recordCount }) => [plate, recordCount]))).toEqual(countBy(staleBy(first), 'plate'));
    expect(new Set(rows.map(({ plate }) => plate)).size).toBe(rows.length);
    expect(rows.map(({ plate }) => plate)).toEqual(rows.map(({ plate }) => plate).sort((a, b) => a - b));
    const crowded = rows.find(({ recordCount }) => recordCount > 5);
    expect(crowded.names).toHaveLength(5);
    expect(crowded.records).toHaveLength(crowded.recordCount);
    expect(result.totals.new).toBe(rows.length);

    const later = await run(second, { input: after({ result }, [crowded.short]) });
    expect(later.result.findings.some(({ plate }) => plate === crowded.plate)).toBe(false);
    expect(later.result.totals).toMatchObject({ new: 0, ongoing: rows.length - 1, checked: 1 });
  });

  it('OpenStreetMap yanıt vermezse eski bulguları notuyla durur, bağlantı sonucu yine yazılır', async () => {
    const february = await run('2027-02-03', { elements: CASTLE_CLOSED, sites: { [DEAD]: 404 } });
    const march = await run('2027-03-03', { input: after(february), sites: { [DEAD]: 404 }, overpass: () => ({ status: 504, body: 'yoğun' }) });
    expect(march.result.checks.osm).toMatchObject({ status: 'unread', reason: 'request-failed', answered: false, counts: { recordsWithFindings: null } });
    expect(march.result.findings).toMatchObject([
      { check: 'osm', status: 'ongoing', unread: true, name: 'Harput Kalesi' },
      { check: 'links', status: 'new', unread: false, url: DEAD },
    ]);
    expect(march.result.nothingAnswered).toBe(false);
  });

  it('bağlantı denetimi okunamazsa bekleyen adresler korunur; ikisi de yanıtsızsa sonuç bunu söyler', async () => {
    const february = await run('2027-02-03', { sites: { [DEAD]: 404 } });
    const march = await run('2027-03-03', { input: after(february), sites: { all: 'ENOTFOUND' } });
    expect(march.result.checks.links).toMatchObject({ status: 'unread', reason: 'no-response' });
    expect(march.result.pending).toMatchObject([{ url: DEAD, firstOn: '2027-02-03' }]);
    expect(march.result.findings).toEqual([]);
    const silent = await run('2027-03-03', { sites: { all: 'ECONNREFUSED' }, overpass: () => ({ status: 504, body: '' }) });
    expect(silent.result.nothingAnswered).toBe(true);
  });

  describe('artık izlenmeyen hedefin eski bulgusu', () => {
    const KEY = `osm|closed:disused|${CASTLE.key}`;
    const nothingLeft = ({ result }) => {
      expect(result.findings).toEqual([]);
      expect(result.pending).toEqual([]);
      expect(result.totals).toEqual({ new: 0, ongoing: 0, fixed: 0, checked: 0 });
      expect(result.state.next).toMatchObject({ findings: [], gone: [] });
    };

    it.each([
      ['kapalı işaretlenen aday', [{ ...CASTLE, kapali: true }, ...FILLER]],
      ['kimlik dosyasından çıkan kayıt', FILLER],
    ])('%s: düzeldi yazılmaz, sayılmaz', async (_, candidates) => {
      const february = await run('2027-02-03', { elements: CASTLE_CLOSED });
      expect(february.result.totals.new).toBe(1);
      nothingLeft(await run('2027-03-03', { input: after(february), candidates }));
      // Bakılmış bulgu ve okunamayan denetim de fark etmez.
      nothingLeft(await run('2027-03-03', { input: after(february, [shortKey(KEY)]), candidates }));
      nothingLeft(await run('2027-03-03', { input: after(february), candidates, overpass: () => ({ status: 504, body: '' }) }));
    });

    it('atlastan çıkan kayıt ve kütükten çıkan adres: düzeldi yazılmaz, sayılmaz', async () => {
      const entry = (key) => ({ key, since: '2027-02', fixed: null, checked: false, meters: null });
      const row = (url, confirmed) => ({ url, firstOn: '2027-01-03', code: 404, confirmed });
      const state = writeStateLine({
        month: '2027-02',
        commented: '2027-02',
        findings: ['osm|missing|yer:23-silinen-kayit', 'shelf|stale|mekan:23-silinen-kayit', 'links|gone|https://eski.example/'].map(entry),
        gone: [row('https://eski.example/', true), row('https://bekleyen.example/', false)],
      });
      const input = { state, checked: [] };
      nothingLeft(await run('2027-03-03', { input }));
      nothingLeft(await run('2027-03-03', { input, sites: { all: 'ECONNREFUSED' } }));
    });

    it('izlenen öğenin kalkan etiketi düzelendir', async () => {
      const february = await run('2027-02-03', { elements: CASTLE_CLOSED });
      const { result } = await run('2027-03-03', { input: after(february) });
      expect(result.findings).toMatchObject([{ key: KEY, status: 'fixed' }]);
    });
  });

  it('bozuk durum satırı sıfırdan başlatır ve bunu yazar', async () => {
    const { result } = await run('2027-03-03', { input: { state: '<!-- aylik-kontrol-durum:1 bozuk -->', checked: [] } });
    expect(result.state.reset).toBe('broken');
  });

  it('haritanın ve sunucunun metni sonuca girmez', async () => {
    const evil = 'KOTU-METIN';
    const elements = [osmElement(CASTLE.osm, { ...POINT, tags: { name: evil, 'was:tourism': evil, note: evil } }), ...SAME.slice(1)];
    const { result, lines } = await run('2027-02-03', { elements });
    expect(result.findings.map(({ reason }) => reason)).toEqual(['closed', 'renamed']);
    expect(JSON.stringify([result, lines])).not.toContain(evil);
  });

  it('günlüğe Overpass hatasının ve sitelerin metni girmez', async () => {
    const evil = 'KOTU-METIN';
    const sites = { [DEAD]: 'ENOTFOUND', [BLOCKED]: { status: 302, location: `http://${evil}.example/` }, [`http://${evil.toLowerCase()}.example/`]: 'ECONNRESET' };
    const { lines, calls } = await run('2027-02-03', { sites, message: evil, overpass: () => ({ status: 504, body: evil }) });
    // Yedek sunucuya geçiş ve son hata da yazılmıştır.
    expect(calls.length).toBeGreaterThan(1);
    expect(lines.join('\n')).toMatch(/HTTP 504/);
    expect(lines.join('\n')).not.toMatch(/kotu/i);
  });

  it('gün Türkiye saatine göredir', () => {
    expect(turkeyDate(Date.parse('2027-01-31T21:30:00Z'))).toBe('2027-02-01');
  });

  it('depodaki hiçbir dosya değişmez', async () => {
    const status = () => execFileSync('git', ['--no-optional-locks', 'status', '--porcelain'], { encoding: 'utf8' });
    const before = status();
    await run('2027-02-03', { elements: CASTLE_CLOSED });
    expect(status()).toBe(before);
  });
});

describe('komutun girdisi', () => {
  const tryRun = (args) => runMonthlyCheck(args, { log: () => {} });

  it('klasör ya da durum dosyası verilmezse, dosya bozuksa hata verir; boş durum saymaz', async () => {
    await expect(tryRun([])).rejects.toThrow(/--out/);
    await expect(tryRun(['--out', dir])).rejects.toThrow(/--state/);
    await expect(tryRun(['--out', dir, '--state', join(dir, 'yok.json')])).rejects.toThrow(/ENOENT/);
    writeFileSync(join(dir, 'bozuk.json'), '{"state": 5}');
    await expect(tryRun(['--out', dir, '--state', join(dir, 'bozuk.json')])).rejects.toThrow(/--state dosyası/);
  });

  // Süreç başlatır; yük altında saniyeler sürebilir. Ağa çıkmadan, girdi hatasında biter.
  it('komut satırından hata iletisi ve 1 koduyla biter', { timeout: 30_000 }, () => {
    expect(() => execFileSync(process.execPath, ['scripts/kontrol/run.mjs'], { encoding: 'utf8', stdio: 'pipe' })).toThrow(/Hata: --out/);
  });
});
