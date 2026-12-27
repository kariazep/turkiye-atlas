// İş akışının adımları, yerel GitHub taklidiyle baştan sona: gerçek istekler, gerçek dosyalar.
import { execFile } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { brotliCompressSync, deflateRawSync } from 'node:zlib';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { getSourceRegistry } from '../../src/data/sources.ts';
import { fakeClock } from './fakeClock.testHelper.mjs';
import { REPOSITORY, TOKEN, botIssue, startFakeGitHub } from './fakeGitHub.testHelper.mjs';
import { fakeOverpass, osmElement } from './fakeOverpass.testHelper.mjs';
import { pickIssues } from './github.mjs';
import { resolveMode, runIssueCommand } from './issue-command.mjs';
import { issueBody, tickedMarks } from './issue.mjs';
import { runMonthlyCheck } from './run.mjs';
import { linkFinding, osmFinding, sampleResult } from './sampleResult.testHelper.mjs';
import { findStateLine, readStateLine, shortKey } from './state.mjs';

let dir;
let server;
beforeAll(() => {
  dir = mkdtempSync(join(tmpdir(), 'konu-'));
});
afterAll(() => rmSync(dir, { recursive: true, force: true }));
afterEach(async () => {
  await server?.stop();
  server = undefined;
});

const ENV = { GITHUB_EVENT_NAME: 'workflow_dispatch', MODE_INPUT: 'yaz', GITHUB_REPOSITORY: REPOSITORY, GITHUB_TOKEN: TOKEN };
let files = 0;
const newPath = () => join(dir, `cikti-${(files += 1)}`, 'dosya.json');

// Bir adım; günlük satırlarını döndürür.
async function step(args, env = {}) {
  const lines = [];
  await runIssueCommand(args, { env: { ...ENV, GITHUB_API_URL: server?.apiUrl, ...env }, log: (line) => lines.push(line) });
  return lines;
}
async function read(env) {
  const path = newPath();
  const lines = await step(['read', '--state', path], env);
  return { input: JSON.parse(readFileSync(path, 'utf8')), lines };
}
function save(data) {
  const path = join(dir, `veri-${(files += 1)}.json`);
  writeFileSync(path, JSON.stringify(data));
  return path;
}
// Okuma adımının sunucunun şimdiki hâlinde göreceği konu.
function issueNow() {
  const { open, closed } = pickIssues(server?.issues ?? []);
  const issue = open ?? closed;
  return issue === null ? null : { number: issue.number, open: open !== null };
}
const writeArgs = (result, issue = issueNow()) => ['write', '--state', save({ state: null, checked: [], issue }), '--result', save(result)];
const write = (result, env) => step(writeArgs(result), env);

const OSM = osmFinding();
const LINK = linkFinding();
const RESULT = sampleResult({ findings: [OSM, LINK] });
const commentedMonth = (body) => readStateLine(findStateLine(body)).state.commented;
// Yorumu önceden yazılmış ayın sonucu.
const withState = (extra) => ({ ...RESULT, state: { reset: null, next: { ...RESULT.state.next, ...extra } } });
// Elle kurulan durum satırları: 1. sürümün satırları, 2. sürümün sütunları.
const packV1 = (rows) => `<!-- aylik-kontrol-durum:1 ${deflateRawSync(JSON.stringify(rows)).toString('base64')} -->`;
const packV2 = (columns) => `<!-- aylik-kontrol-durum:2 ${brotliCompressSync(JSON.stringify(columns)).toString('base64')} -->`;
const tick = (body, { key }) => body.replace(new RegExp(`^- \\[ \\](.*${shortKey(key)})`, 'm'), '- [x]$1');

describe('kip', () => {
  it.each([
    ['workflow_dispatch', 'yaz', 'yaz'],
    ['workflow_dispatch', 'deneme', 'deneme'],
    ['workflow_dispatch', '', 'deneme'],
    ['workflow_dispatch', undefined, 'deneme'],
    ['workflow_dispatch', 'YAZ', 'deneme'],
    ['workflow_dispatch', 'yaz\nmode=yaz', 'deneme'],
    ['schedule', '', 'yaz'],
    ['schedule', undefined, 'yaz'],
    ['push', 'yaz', 'deneme'],
    [undefined, undefined, 'deneme'],
  ])('olay %j, girdi %j → %s', async (event, input, mode) => {
    expect(resolveMode({ event, input })).toBe(mode);
    expect(await step(['mode'], { GITHUB_EVENT_NAME: event, MODE_INPUT: input })).toEqual([`mode=${mode}`]);
  });
});

describe('konuyu okuma', () => {
  it('açık konudan durum satırını ve işaretli kutuları alır, hiçbir şey yazmaz', async () => {
    const body = tick(issueBody(RESULT), OSM);
    server = await startFakeGitHub({ issues: [botIssue(4, { body }), botIssue(5, { state: 'closed', body: 'eski' })] });
    const { input, lines } = await read();
    expect(input).toEqual({ state: findStateLine(body), checked: [shortKey(OSM.key)], issue: { number: 4, open: true } });
    expect(lines).toEqual(['Önceki durum okundu; işaretli kutu: 1']);
    expect(server.writes()).toEqual([]);
    // Yorumlar okunmaz.
    expect(server.calls.map(({ path }) => path)).toEqual(['', '/issues']);
  });

  it('açık konu yoksa en son kapatılandan okur', async () => {
    const body = tick(issueBody(RESULT), LINK);
    const closed = (number, text) => botIssue(number, { state: 'closed', body: text });
    server = await startFakeGitHub({ issues: [closed(2, 'eski'), closed(7, body), botIssue(8, { body: 'başkasının', user: { login: 'biri', type: 'User' } })] });
    expect((await read()).input).toEqual({ state: findStateLine(body), checked: [shortKey(LINK.key)], issue: { number: 7, open: false } });
  });

  it('konu yoksa boş durumla başlar', async () => {
    server = await startFakeGitHub();
    expect(await read()).toEqual({ input: { state: null, checked: [], issue: null }, lines: ['Önceki durum yok; işaretli kutu: 0'] });
  });

  it('deneme kipinde de durumu okur', async () => {
    server = await startFakeGitHub({ issues: [botIssue(4, { body: issueBody(RESULT) })] });
    expect((await read({ MODE_INPUT: 'deneme' })).input.state).toBe(findStateLine(issueBody(RESULT)));
  });

  it('depoda konular kapalıysa durur ve nasıl açılacağını söyler', async () => {
    server = await startFakeGitHub({ hasIssues: false });
    await expect(read()).rejects.toThrow('Depoda konular (Issues) kapalı. Settings → General → Features altından açılır.');
  });

  it.each([401, 403, 429, 500, 503])('liste okunamazsa (%i) durum dosyası yazılmaz, çalışma durur', async (status) => {
    server = await startFakeGitHub({ issues: [botIssue(1)], fail: ({ path }) => (path === '/issues' ? status : undefined) });
    const path = newPath();
    await expect(step(['read', '--state', path])).rejects.toThrow(String(status));
    expect(existsSync(path)).toBe(false);
    expect(server.writes()).toEqual([]);
  });
});

describe('konuyu yazma', () => {
  it('deneme kipinde GitHub’a hiç istek gitmez', async () => {
    server = await startFakeGitHub({ issues: [botIssue(4)] });
    for (const input of ['deneme', '', 'Yaz']) expect(await write(RESULT, { MODE_INPUT: input })).toEqual(['Deneme: konuya dokunulmadı.']);
    expect(server.calls).toEqual([]);
  });

  it('konu yoksa etiketi oluşturur, konuyu açar, yorumu yazar ve yorumu işaretler', async () => {
    server = await startFakeGitHub({ labels: [] });
    expect(await write(RESULT)).toEqual(['Konu açıldı: #1', 'Ayın yorumu yazıldı.']);
    expect(server.writes()).toEqual(['POST /labels', 'POST /issues', 'POST /issues/1/comments', 'PATCH /issues/1']);
    const [issue] = server.issues;
    expect(issue).toMatchObject({ title: 'Aylık kontrol: Şubat 2027', state: 'open', labels: [{ name: 'aylik-kontrol' }] });
    expect(commentedMonth(issue.body)).toBe('2027-02');
    expect(server.comments).toEqual([{ number: 1, body: 'Şubat 2027: yeni 2, düzelen 0, süren 0.' }]);
    // İlk yazılan gövdede yorum henüz işaretli değildir.
    expect(commentedMonth(server.calls.find(({ method, path }) => method === 'POST' && path === '/issues').payload.body)).toBeNull();
  });

  it('takvimli çalışmada (girdi yokken) yazar', async () => {
    server = await startFakeGitHub();
    await write(RESULT, { GITHUB_EVENT_NAME: 'schedule', MODE_INPUT: '' });
    expect(server.issues).toHaveLength(1);
  });

  it('açık konunun başlığını ve gövdesini günceller; yalnızca ona dokunur', async () => {
    const others = [
      botIssue(9, { user: { login: 'biri', type: 'User' }, title: 'Aylık kontrol: Şubat 2027', body: 'başkasının konusu' }),
      botIssue(8, { labels: [{ name: 'aylik-kontrol' }], pull_request: {}, body: 'birleştirme isteği' }),
      botIssue(7, { state: 'closed', body: 'kapalı' }),
      botIssue(5, { body: 'daha eski' }),
    ];
    const before = structuredClone(others);
    server = await startFakeGitHub({ issues: [...others, botIssue(6, { body: 'bizim' })] });
    await write(RESULT);
    expect(server.writes()).toEqual(['PATCH /issues/6', 'POST /issues/6/comments', 'PATCH /issues/6']);
    expect(server.issues.slice(0, 4)).toEqual(before);
    expect(server.issues[4].title).toBe('Aylık kontrol: Şubat 2027');
    expect(server.issues[4].body).toContain('Örnek Müzesi');
  });

  it('uygun konu kapalıysa yenisini açar, kapalı olana yazmaz', async () => {
    server = await startFakeGitHub({ issues: [botIssue(6, { state: 'closed', body: 'kapalı' })] });
    await write(RESULT);
    expect(server.writes()).toEqual(['POST /issues', 'POST /issues/7/comments', 'PATCH /issues/7']);
    expect(server.issues[0]).toEqual(botIssue(6, { state: 'closed', body: 'kapalı' }));
  });

  it('yorumu yazılmış ayda gövdeyi yeniler, ikinci yorum yazmaz', async () => {
    server = await startFakeGitHub({ issues: [botIssue(6)] });
    expect(await write(withState({ commented: '2027-02' }))).toEqual(['Konu güncellendi: #6', 'Bu ayın yorumu daha önce yazılmış.']);
    expect(server.writes()).toEqual(['PATCH /issues/6']);
    expect(commentedMonth(server.issues[0].body)).toBe('2027-02');
    expect(server.comments).toEqual([]);
  });

  it('gövde yazılamazsa yorum yazılmaz ve çalışma durur', async () => {
    server = await startFakeGitHub({ issues: [botIssue(6)], fail: ({ method }) => (method === 'PATCH' ? 502 : undefined) });
    await expect(write(RESULT)).rejects.toThrow('PATCH konu #6 → 502');
    expect(server.writes()).toEqual(['PATCH /issues/6']);
  });

  it('etiket ya da konu oluşturulamazsa sonrası yapılmaz', async () => {
    server = await startFakeGitHub({ labels: [], fail: ({ method, path }) => (method === 'POST' && path === '/labels' ? 403 : undefined) });
    await expect(write(RESULT)).rejects.toThrow('403');
    expect(server.writes()).toEqual(['POST /labels']);
    server.fail = ({ method, path }) => (method === 'POST' && path === '/issues' ? 403 : undefined);
    await expect(write(RESULT)).rejects.toThrow('POST konu → 403');
    expect(server.comments).toEqual([]);
  });

  it.each([401, 403, 429, 500, 'timeout'])('yazmadan önce konu listesi okunamazsa (%s) hiçbir şey yazılmaz', async (failure) => {
    server = await startFakeGitHub({ issues: [botIssue(6)], fail: () => failure });
    // Süre dolması beklenmez: sahte sunucu isteği yanıtsız bırakır, istek kısa sınırla kesilir.
    const fetchImpl = (url, init) => fetch(url, { ...init, signal: AbortSignal.timeout(200) });
    const run = runIssueCommand(writeArgs(RESULT), { env: { ...ENV, GITHUB_API_URL: server.apiUrl }, fetchImpl, log: () => {} });
    await expect(run).rejects.toThrow(failure === 'timeout' ? 'süre doldu' : String(failure));
    expect(server.writes()).toEqual([]);
  });

  it('gövde sığmıyorsa hiçbir şey yazılmaz', async () => {
    const gone = Array.from({ length: 2500 }, (_, index) => ({ url: `https://${shortKey(`a${index}`)}${shortKey(`b${index}`)}${shortKey(`c${index}`)}${shortKey(`d${index}`)}.example/`, firstOn: '2027-02-03', code: 404, confirmed: false }));
    server = await startFakeGitHub({ issues: [botIssue(6)] });
    await expect(write(withState({ gone }))).rejects.toThrow('sığmıyor');
    expect(server.writes()).toEqual([]);
  });

  it('denetimler sürerken işaretlenen kutu yeni gövdede de işaretlidir', async () => {
    server = await startFakeGitHub({ issues: [botIssue(6, { body: tick(issueBody(RESULT), LINK) })] });
    await write(RESULT);
    expect(tickedMarks(server.issues[0].body)).toEqual(new Set([shortKey(LINK.key)]));
  });
});

describe('okuma ile yazma arasında değişen konu', () => {
  const body = issueBody(RESULT);
  const closed = (number, text = body) => botIssue(number, { state: 'closed', body: text });

  it.each([
    ['okunmamış açık konu var', null, [botIssue(6, { body })], 'okunan: yok, şimdi: açık #6'],
    ['kapalıdan okundu, şimdi açık konu var', { number: 5, open: false }, [closed(5), botIssue(6, { body })], 'okunan: kapalı #5, şimdi: açık #6'],
    ['kapalı konu yeniden açılmış', { number: 5, open: false }, [botIssue(5, { body })], 'okunan: kapalı #5, şimdi: açık #5'],
    ['okunmamış kapalı konu var', null, [closed(5)], 'okunan: yok, şimdi: kapalı #5'],
    ['okunan açık konu kapatılmış', { number: 6, open: true }, [closed(6)], 'okunan: açık #6, şimdi: kapalı #6'],
    ['okunan açık konu listede yok', { number: 6, open: true }, [], 'okunan: açık #6, şimdi: yok'],
    ['okunan açık konunun yerinde başkası var', { number: 6, open: true }, [closed(6), botIssue(7, { body: 'boş' })], 'okunan: açık #6, şimdi: açık #7'],
  ])('%s: hiçbir şey yazılmaz, çalışma ne yapılacağını söyleyerek durur', async (_, issue, issues, what) => {
    server = await startFakeGitHub({ issues });
    await expect(step(writeArgs(RESULT, issue))).rejects.toThrow(
      `Konu, önceki durum okunduktan sonra değişti (${what}). Hiçbir şey yazılmadı. Çalışmayı yeniden başlat: durum baştan okunur.`,
    );
    expect(server.writes()).toEqual([]);
  });

  it.each([
    ['okunmamış açık konuda durum satırı yoksa ona yazılır', null, [botIssue(6, { body: 'elle silinmiş' })], 6],
    ['okunan kapalı konu artık yoksa yenisi açılır', { number: 5, open: false }, [], 1],
  ])('kaybolacak bir durum yoksa yazılır: %s', async (_, issue, issues, number) => {
    server = await startFakeGitHub({ issues });
    await step(writeArgs(RESULT, issue));
    expect(server.comments.map((comment) => comment.number)).toEqual([number]);
  });

  it.each([undefined, 6, { number: '6', open: true }, { number: 6 }])('okunan konu durum dosyasında yazmıyorsa (%j) GitHub’a istek gitmez', async (issue) => {
    server = await startFakeGitHub();
    // writeArgs undefined için sunucudaki konuyu yazardı.
    const args = ['write', '--state', save({ state: null, checked: [], issue }), '--result', save(RESULT)];
    await expect(step(args)).rejects.toThrow('--state dosyasında okunan konu yazmıyor');
    expect(server.calls).toEqual([]);
  });
});

describe('yarıda kalan çalışma', () => {
  it('yorum yazılamazsa durur; aynı ay yeniden başlatılınca yalnızca eksik yorum yazılır', async () => {
    server = await startFakeGitHub({ fail: ({ path }) => (path.endsWith('/comments') ? 503 : undefined) });
    await expect(write(RESULT)).rejects.toThrow('POST konu #1, yorum → 503');
    expect(commentedMonth(server.issues[0].body)).toBeNull();

    // Yeniden başlatma: durum konudan okunur, denetimler aynı sonucu verir.
    server.fail = () => undefined;
    const again = async () => {
      const { input } = await read();
      const { state } = readStateLine(input.state);
      await write(withState({ commented: state.commented }));
    };
    await again();
    expect(server.comments).toEqual([{ number: 1, body: 'Şubat 2027: yeni 2, düzelen 0, süren 0.' }]);
    expect(commentedMonth(server.issues[0].body)).toBe('2027-02');
    // Üçüncü çalışma yorum eklemez, yeni konu açmaz.
    await again();
    expect(server.comments).toHaveLength(1);
    expect(server.issues).toHaveLength(1);
  });

  it('yorumun işareti yazılamazsa durur', async () => {
    let patches = 0;
    server = await startFakeGitHub({ issues: [botIssue(6)], fail: ({ method }) => (method === 'PATCH' && (patches += 1) === 2 ? 500 : undefined) });
    await expect(write(RESULT)).rejects.toThrow('PATCH konu #6 → 500');
    expect(server.comments).toHaveLength(1);
    expect(commentedMonth(server.issues[0].body)).toBeNull();
  });
});

describe('hiç yanıt alınmayan çalışma', () => {
  const unread = { status: 'unread', reason: 'no-response', answered: false };
  const silent = sampleResult({
    findings: [osmFinding({ status: 'ongoing', since: '2027-01', unread: true })],
    nothingAnswered: true,
    checks: { osm: { ...unread, reason: 'request-failed' }, links: unread },
  });

  it('gövde “bu ay okunamadı” notuyla yazılır, yorum yazılmaz ve son adım çalışmayı durdurur', async () => {
    server = await startFakeGitHub({ issues: [botIssue(6)] });
    expect(await write(silent)).toEqual(['Konu güncellendi: #6', 'Hiç yanıt alınmadığı için yorum yazılmadı.']);
    expect(server.issues[0].body).toContain('`geçen aydan süren` `bu ay okunamadı`');
    expect(commentedMonth(server.issues[0].body)).toBeNull();
    expect(server.comments).toEqual([]);
    await expect(step(['check', '--result', save(silent)])).rejects.toThrow('hiç yanıt gelmedi');
  });

  it('en az biri yanıt aldıysa son adım geçer', async () => {
    expect(await step(['check', '--result', save(RESULT)])).toEqual(['En az bir ağ denetimi yanıt aldı.']);
  });
});

describe('özet adımı', () => {
  it('her kipte yazar; GitHub’a istek gitmez', async () => {
    server = await startFakeGitHub();
    const pending = [{ url: 'https://a.example/', firstOn: '2027-02-03', month: '2027-02', code: 404, sources: ['A Gazetesi'], recordCount: 1 }];
    const path = save({ ...RESULT, pending });
    const [trial] = await step(['summary', '--result', path], { MODE_INPUT: 'deneme' });
    expect(trial).toMatch(/^## Aylık kontrol: Şubat 2027 \(deneme\)\n/);
    expect(trial).toContain('[A Gazetesi](https://a.example/)');
    const [real] = await step(['summary', '--result', path]);
    expect(real).toMatch(/^## Aylık kontrol: Şubat 2027\n/);
    expect(server.calls).toEqual([]);
  });
});

describe('komut', () => {
  // Yalnız başına çalışan komutun çıkış kodu ve çıktıları.
  const run = (args, env = {}) =>
    new Promise((resolve) => {
      execFile(process.execPath, ['scripts/kontrol/issue-command.mjs', ...args], { env: { PATH: process.env.PATH, ...ENV, ...env } }, (error, stdout, stderr) =>
        resolve({ code: error?.code ?? 0, stdout, stderr }),
      );
    });

  it('okuyup yazar; belirteç hiçbir çıktıda yoktur', async () => {
    server = await startFakeGitHub();
    const path = newPath();
    const env = { GITHUB_API_URL: server.apiUrl };
    const reading = await run(['read', '--state', path], env);
    expect(reading).toMatchObject({ code: 0, stderr: '' });
    expect(readFileSync(path, 'utf8')).toBe('{"state":null,"checked":[],"issue":null}\n');
    const writing = await run(['write', '--state', path, '--result', save(RESULT)], env);
    expect(writing).toMatchObject({ code: 0, stderr: '', stdout: 'Konu açıldı: #1\nAyın yorumu yazıldı.\n' });
    expect(server.calls.every(({ headers }) => headers.authorization === `Bearer ${TOKEN}`)).toBe(true);
    expect(server.calls.map(({ payload }) => JSON.stringify(payload ?? null)).join()).not.toContain(TOKEN);
  });

  it('hata çalışmayı 1 ile bitirir; günlükte tek satırdır, sunucunun metni yoktur', async () => {
    server = await startFakeGitHub({ fail: () => 403 });
    const failed = await run(['read', '--state', newPath()], { GITHUB_API_URL: server.apiUrl });
    expect(failed).toEqual({ code: 1, stdout: '', stderr: '::error title=Aylık kontrol::GitHub isteği başarısız: GET depo → 403\n' });
  });

  it('hatanın metni günlükte yeni satır açamaz', async () => {
    const failed = await run(['summary', '--result', 'yok\n::error::sahte\u2028x.json']);
    expect(failed.code).toBe(1);
    expect(failed.stderr).toMatch(/^::error title=Aylık kontrol::[^\n\u2028]*yok ::error::sahte x\.json[^\n\u2028]*\n$/);
  });

  it('yazma adımı sonuç dosyasını da ister', async () => {
    server = await startFakeGitHub();
    await expect(step(['write', '--state', save({ state: null, checked: [], issue: null })])).rejects.toThrow('--result verilmeli');
    expect(server.calls).toEqual([]);
  });

  it.each([
    [['write'], '--state verilmeli'],
    [['read'], '--state verilmeli'],
    [['baska'], 'Adım mode, read, summary, write ya da check olmalı'],
    [[], 'Adım mode, read, summary, write ya da check olmalı'],
  ])('eksik ya da yanlış girdi hatadır (%j)', async (args, message) => {
    server = await startFakeGitHub();
    await expect(step(args)).rejects.toThrow(message);
    expect(server.writes()).toEqual([]);
  });
});

describe('aydan aya, bütün adımlar', () => {
  const POINT = { lat: 38.7, lon: 39.25 };
  // Dört aday; ilki izlenen kale. Yanıtta bir öğenin eksikliği güven sınırını aşmasın diye dolgu satırları var.
  const CASTLE = { key: 'yer:23-harput-kalesi', osm: 'way/97700117', name: 'Harput Kalesi', nameMatches: true, ...POINT };
  const FILLER = ['yer:1-taskopru', 'yer:23-harput-ulu-camii', 'mekan:23-balakgazi-tesisleri'].map((key, index) => ({ key, osm: `node/${index + 1}`, name: 'Ad', nameMatches: false, ...POINT }));
  const [DEAD, OTHER_DEAD] = [...getSourceRegistry().values()].flatMap(({ url }) => url ?? []);
  const ROW = 'Harput Kalesi';

  // İş akışının bir çalışması: oku, denetle, özetle, yaz. tags: kalenin haritadaki etiketleri; dead: DEAD'in durum kodu;
  // otherDead: OTHER_DEAD'inki; between: yazma adımından önce olan biten.
  async function month(day, { tags = {}, dead = 200, otherDead = 200, mode = 'yaz', between = () => {} } = {}) {
    const out = mkdtempSync(join(dir, 'ay-'));
    const candidatesPath = join(out, 'kimlik.json');
    writeFileSync(candidatesPath, JSON.stringify({ records: [CASTLE, ...FILLER] }));
    const env = { MODE_INPUT: mode };
    await step(['read', '--state', join(out, 'durum.json')], env);
    const { clock, run } = fakeClock(`${day}T05:17:00Z`);
    const overpass = fakeOverpass([osmElement(CASTLE.osm, { ...POINT, tags: { name: CASTLE.name, ...tags } }), ...FILLER.map(({ osm }) => osmElement(osm, POINT))]);
    const request = async ({ url }) => ({ status: { [DEAD]: dead, [OTHER_DEAD]: otherDead }[url] ?? 200 });
    await run(runMonthlyCheck(['--out', out, '--state', join(out, 'durum.json')], { clock, fetchImpl: overpass.fetchImpl, request, candidatesPath, log: () => {} }));
    const result = join(out, 'sonuc.json');
    const [summary] = await step(['summary', '--result', result], env);
    between();
    await step(['write', '--state', join(out, 'durum.json'), '--result', result], env);
    return { summary, body: server.issues.at(-1)?.body };
  }
  const tickRow = (text) => {
    const issue = server.issues.at(-1);
    const changed = issue.body.replace(new RegExp(`^- \\[ \\](.*${text})`, 'm'), '- [x]$1');
    expect(changed).not.toBe(issue.body);
    issue.body = changed.replace(/\r?\n/g, '\r\n');
  };
  const counts = (body) => /^\*\*(.*)\*\*$/m.exec(body)[1];

  it('bakılan bulgu bir daha listelenmez, nedeni değişince yeniden çıkar; konu kapatılınca durum yeni konuya geçer', async () => {
    server = await startFakeGitHub({ labels: [] });
    const february = await month('2027-02-03', { tags: { disused: 'yes' }, dead: 404 });
    expect(counts(february.body)).toBe('Bu ay yeni 1 bulgu · düzelen 0 · geçen aydan süren 0');
    expect(february.body).toContain(ROW);
    expect(february.summary).toContain('sıfırdan başladı');
    expect(february.summary).toContain(`](${DEAD}) · “sayfa yok” (404) yanıtı, ilk kez 03.02.2027`);
    expect(february.body).not.toContain(DEAD);

    tickRow(ROW);
    const march = await month('2027-03-03', { tags: { disused: 'yes' }, dead: 404 });
    expect(counts(march.body)).toBe('Bu ay yeni 1 bulgu · düzelen 0 · geçen aydan süren 0 · baktıkların 1');
    expect(march.body).not.toContain(ROW);
    expect(march.body).toContain(`](${DEAD})`);
    expect(march.summary).not.toContain('sıfırdan');

    // Kapatılan konu: yenisi açılır, "baktım" ve bağlantının durumu taşınır.
    server.issues[0].state = 'closed';
    const closed = structuredClone(server.issues[0]);
    const april = await month('2027-04-03', { tags: { disused: 'yes' }, dead: 200 });
    expect(server.issues).toHaveLength(2);
    expect(server.issues[0]).toEqual(closed);
    expect(counts(april.body)).toBe('Bu ay yeni 0 bulgu · düzelen 1 · geçen aydan süren 0 · baktıkların 1');
    expect(april.body).not.toContain(ROW);

    const may = await month('2027-05-03', { tags: { demolished: 'yes' } });
    expect(counts(may.body)).toBe('Bu ay yeni 1 bulgu · düzelen 0 · geçen aydan süren 0');
    expect(may.body).toContain('kullanım dışı etiketi var (demolished)');
    expect(server.comments.map(({ number, body }) => [number, body])).toEqual([
      [1, 'Şubat 2027: yeni 1, düzelen 0, süren 0.'],
      [1, 'Mart 2027: yeni 1, düzelen 0, süren 0.'],
      [2, 'Nisan 2027: yeni 0, düzelen 1, süren 0.'],
      [2, 'Mayıs 2027: yeni 1, düzelen 0, süren 0.'],
    ]);
  });

  it('denetimler sürerken kapatılan konu çalışmayı durdurur; yeniden başlatılınca durum kapalı konudan okunur, yenisi açılır', async () => {
    server = await startFakeGitHub();
    await month('2027-02-03', { tags: { disused: 'yes' } });
    tickRow(ROW);
    const close = () => {
      server.issues[0].state = 'closed';
    };
    await expect(month('2027-03-03', { tags: { disused: 'yes' }, between: close })).rejects.toThrow('Çalışmayı yeniden başlat');
    expect(server.issues).toHaveLength(1);
    expect(server.comments).toHaveLength(1);

    const again = await month('2027-03-03', { tags: { disused: 'yes' } });
    expect(server.issues).toHaveLength(2);
    expect(counts(again.body)).toBe('Bu ay yeni 0 bulgu · düzelen 0 · geçen aydan süren 0 · baktıkların 1');
    expect(server.comments.map(({ number }) => number)).toEqual([1, 2]);
  });

  it('GitHub okumada yanlışlıkla boş liste verirse “baktım” ezilmez', async () => {
    server = await startFakeGitHub();
    await month('2027-02-03', { tags: { disused: 'yes' } });
    tickRow(ROW);
    const before = structuredClone(server.issues);
    server.fail = ({ path }) => (path === '/issues' ? '[]' : undefined);
    const between = () => {
      server.fail = () => undefined;
    };
    await expect(month('2027-03-03', { tags: { disused: 'yes' }, between })).rejects.toThrow('okunan: yok, şimdi: açık #1');
    expect(server.issues).toEqual(before);
  });

  it('1. sürüm satırlı konu: “baktım”lar, adreslerin sayaçları ve ayın yorumu yeni sürüme aynen geçer', async () => {
    server = await startFakeGitHub();
    const tags = { name: 'Başka Ad', disused: 'yes' };
    const [closed, renamed] = ['closed:disused', 'renamed'].map((reason) => `osm|${reason}|${CASTLE.key}`);
    await month('2027-02-03', { tags, dead: 404, otherDead: 404 });
    // Eski programın bıraktığı gövde: biri önceden bakılmış üç bulgu, biri iki ayda sayılmış, biri bekleyen iki adres.
    const old = packV1([
      '2027-02',
      '2027-02',
      [[closed, '2027-01', 0, 0, 0], [renamed, '2027-02', 0, 0, 0], [`links|gone|${DEAD}`, '2027-02', 0, 1, 0]],
      [[DEAD, '2027-01-03', 404, 1], [OTHER_DEAD, '2027-02-03', 404, 0]],
    ]);
    const [issue] = server.issues;
    issue.body = issue.body.replace(findStateLine(issue.body), old);
    tickRow(shortKey(closed));
    tickRow(shortKey(renamed));

    const entry = (key, since, checked) => ({ key, since, fixed: null, checked, meters: null });
    const seen = [entry(closed, '2027-01', true), entry(renamed, '2027-02', true), entry(`links|gone|${DEAD}`, '2027-02', true)];
    const row = (url, firstOn, confirmed) => ({ url, firstOn, code: 404, confirmed });
    const stateOf = ({ body }) => readStateLine(findStateLine(body));

    // Aynı ay: durum yalnızca iki yeni "baktım" kadar değişir, ikinci yorum yazılmaz.
    const again = await month('2027-02-20', { tags, dead: 404, otherDead: 404 });
    expect(again.summary).not.toContain('sıfırdan');
    expect(findStateLine(again.body)).toMatch(/^<!-- aylik-kontrol-durum:2 /);
    expect(counts(again.body)).toBe('Bu ay yeni 0 bulgu · düzelen 0 · geçen aydan süren 0 · baktıkların 3');
    expect(stateOf(again)).toEqual({
      state: { month: '2027-02', commented: '2027-02', findings: seen, gone: [row(DEAD, '2027-01-03', true), row(OTHER_DEAD, '2027-02-03', false)] },
      reset: null,
    });
    expect(server.comments).toHaveLength(1);

    // Sonraki ay 2. sürümden okunur: bekleyen adresin ikinci ayı dolar.
    const march = await month('2027-03-03', { tags, dead: 404, otherDead: 404 });
    expect(march.summary).not.toContain('sıfırdan');
    expect(counts(march.body)).toBe('Bu ay yeni 1 bulgu · düzelen 0 · geçen aydan süren 0 · baktıkların 3');
    expect(march.body).toContain(`](${OTHER_DEAD})`);
    expect(stateOf(march)).toEqual({
      state: {
        month: '2027-03',
        commented: '2027-03',
        findings: [...seen, entry(`links|gone|${OTHER_DEAD}`, '2027-03', false)],
        gone: [row(DEAD, '2027-01-03', true), row(OTHER_DEAD, '2027-02-03', true)],
      },
      reset: null,
    });
    expect(server.comments).toHaveLength(2);
  });

  // Biçimi doğru, metresi olmayan bir kayma.
  it.each([
    ['1. sürüm', packV1(['2027-02', '2027-02', [[`osm|moved|${CASTLE.key}`, '2027-02', 0, 0, 0]], []])],
    ['2. sürüm', packV2(['2027-02', '2027-02', [['osm|moved|yer:', '2027-02', 0, 0]], [0], ['23-harput-kalesi'], [], [], [], []])],
  ])('elle bozulmuş durum satırı (%s) bir sonraki çalışmayı düşürmez: sıfırdan başlar, işaretler uygulanır, satır yenilenir', async (_, broken) => {
    server = await startFakeGitHub();
    await month('2027-02-03', { tags: { disused: 'yes' } });
    tickRow(ROW);
    const [issue] = server.issues;
    issue.body = issue.body.replace(findStateLine(issue.body), broken);
    const march = await month('2027-03-03', { tags: { disused: 'yes' } });
    expect(march.summary).toContain('durum satırı okunamadı, kontrol sıfırdan başladı');
    expect(counts(march.body)).toBe('Bu ay yeni 0 bulgu · düzelen 0 · geçen aydan süren 0 · baktıkların 1');
    const april = await month('2027-04-03', { tags: { disused: 'yes' } });
    expect(april.summary).not.toContain('sıfırdan');
    expect(counts(april.body)).toBe(counts(march.body));
  });

  it('aynı ay ikinci çalışma gövdeyi yeniler, ikinci yorum yazmaz; deneme hiçbir şeyi değiştirmez', async () => {
    server = await startFakeGitHub();
    await month('2027-02-03', { tags: { disused: 'yes' } });
    const written = server.issues[0].body;
    const trial = await month('2027-02-10', { mode: 'deneme' });
    expect(server.issues[0].body).toBe(written);
    expect(trial.summary).toContain('Bu ay yeni 0 bulgu');

    const again = await month('2027-02-20', { tags: { disused: 'yes', demolished: 'yes' } });
    expect(counts(again.body)).toBe('Bu ay yeni 1 bulgu · düzelen 0 · geçen aydan süren 0');
    expect(server.comments).toHaveLength(1);
    expect(server.issues).toHaveLength(1);
  });
});
