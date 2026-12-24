// GitHub yüzü, yerel bir sunucuya gerçek isteklerle.
import { afterEach, describe, expect, it } from 'vitest';
import { REPOSITORY, TOKEN, botIssue, startFakeGitHub } from './fakeGitHub.testHelper.mjs';
import { createGitHub, pickIssues } from './github.mjs';

let server;
afterEach(async () => {
  await server?.stop();
  server = undefined;
});
async function open(options, client = {}) {
  server = await startFakeGitHub(options);
  return createGitHub({ apiUrl: server.apiUrl, repository: REPOSITORY, token: TOKEN, ...client });
}

describe('konunun seçimi', () => {
  it('etiket, açan bot ve durum birlikte aranır; en yeni konu seçilir', () => {
    const other = { login: 'biri', type: 'User' };
    const list = [
      botIssue(9, { user: other }),
      botIssue(8, { labels: [{ name: 'hata' }] }),
      botIssue(7, { pull_request: { url: 'x' } }),
      botIssue(6, { user: { login: 'github-actions[bot]', type: 'User' } }),
      botIssue(3),
      botIssue(5),
      botIssue(1, { state: 'closed' }),
      botIssue(4, { state: 'closed', labels: ['hata', 'Aylik-Kontrol'] }),
      botIssue(2, { user: null }),
      botIssue(10, { user: { login: 'baska-uygulama[bot]', type: 'Bot' } }),
    ];
    const picked = pickIssues(list);
    expect(picked.open.number).toBe(5);
    expect(picked.closed.number).toBe(4);
    expect(pickIssues(list.slice(0, 4))).toEqual({ open: null, closed: null });
  });
});

describe('istekler', () => {
  it('liste etiketle, bütün durumlarla ve sayfa sayfa okunur', async () => {
    const issues = [botIssue(1, { body: 'en eski' }), ...Array.from({ length: 6 }, (_, index) => botIssue(index + 2, { user: { login: 'biri', type: 'User' } }))];
    const github = await open({ issues, pageSize: 3 });
    expect(await github.findIssues()).toEqual({ open: { number: 1, body: 'en eski' }, closed: null });
    expect(server.calls).toHaveLength(3);
    const [first] = server.calls;
    expect(Object.fromEntries(first.query)).toMatchObject({ labels: 'aylik-kontrol', state: 'all', per_page: '100' });
    expect(first.headers).toMatchObject({
      authorization: `Bearer ${TOKEN}`,
      accept: 'application/vnd.github+json',
      'user-agent': 'turkiye-atlasi-veri/0.1',
      'x-github-api-version': '2022-11-28',
    });
  });

  it('boş gövde boş metindir', async () => {
    const github = await open({ issues: [botIssue(1, { body: null })] });
    expect(await github.findIssues()).toEqual({ open: { number: 1, body: '' }, closed: null });
  });

  it('sonraki sayfa başka bir sunucudaysa gidilmez', async () => {
    const github = await open({ issues: [botIssue(1), botIssue(2)], pageSize: 1, nextOrigin: 'https://kotu.example' });
    await expect(github.findIssues()).rejects.toThrow('sonraki sayfanın adresi tanınmıyor');
    expect(server.calls).toHaveLength(1);
  });

  it('bitmeyen liste hatadır', async () => {
    const github = await open({ issues: Array.from({ length: 30 }, (_, index) => botIssue(index + 1)), pageSize: 1 });
    await expect(github.findIssues()).rejects.toThrow('konu listesi bitmiyor');
    expect(server.calls).toHaveLength(20);
  });

  it.each([401, 403, 404, 410, 422, 429, 500, 502, 503])('%i hatadır; sunucunun metni ve belirteç hatada yazmaz, istek yinelenmez', async (status) => {
    const github = await open({ fail: () => status });
    const error = await github.findIssues().catch((reason) => reason);
    expect(error.message).toBe(`GitHub isteği başarısız: GET issues → ${status}`);
    expect(JSON.stringify([error.message, error.stack, error.cause ?? null, error.status])).not.toMatch(/sunucunun metni|gizli-belirtec/);
    expect(server.calls).toHaveLength(1);
  });

  it('süresi dolan istek hatadır', async () => {
    const github = await open({ fail: () => 'timeout' }, { limitMs: 100 });
    await expect(github.findIssues()).rejects.toThrow('GET issues → süre doldu');
  });

  it('yönlendirme izlenmez', async () => {
    const github = await open({ fail: ({ path }) => (path === '/issues' ? 302 : undefined) });
    await expect(github.findIssues()).rejects.toThrow('bağlantı kurulamadı ya da kesildi');
    expect(server.calls).toHaveLength(1);
  });

  it.each([
    ['JSON değil', '<html>', 'yanıt okunamadı'],
    ['liste değil', '{"message":"::error::x"}', 'yanıt konu listesi değil'],
    ['gövdesi gelmeyen konu', JSON.stringify([{ ...botIssue(1), body: undefined }]), 'konunun gövdesi okunamadı'],
    ['numarasız konu', JSON.stringify([botIssue('1 ::error::')]), 'yanıtta konu numarası yok'],
  ])('beklenmeyen yanıt hatadır: %s', async (_, text, message) => {
    const github = await open({ fail: () => text });
    const error = await github.findIssues().catch((reason) => reason);
    expect(error.message).toBe(`GitHub isteği başarısız: GET issues → ${message}`);
  });

  it('etiket varsa yazılmaz, yoksa oluşturulur; okunamadıysa oluşturulmaz', async () => {
    let github = await open();
    await github.ensureLabel();
    expect(server.writes()).toEqual([]);
    await server.stop();

    github = await open({ labels: [] });
    await github.ensureLabel();
    expect(server.writes()).toEqual(['POST /labels']);
    expect(server.calls.at(-1).payload).toMatchObject({ name: 'aylik-kontrol', color: expect.stringMatching(/^[0-9a-f]{6}$/) });
    await server.stop();

    github = await open({ labels: [], fail: () => 403 });
    await expect(github.ensureLabel()).rejects.toThrow('403');
    expect(server.writes()).toEqual([]);
  });
});

describe('ayarlar', () => {
  const valid = { apiUrl: 'https://api.example', repository: REPOSITORY, token: TOKEN };
  it.each([
    [{ apiUrl: undefined }, 'GITHUB_API_URL'],
    [{ apiUrl: 'adres' }, 'GITHUB_API_URL'],
    [{ repository: undefined }, 'GITHUB_REPOSITORY'],
    [{ repository: '../../baska' }, 'GITHUB_REPOSITORY'],
    [{ repository: 'ornek/atlas/issues?x=' }, 'GITHUB_REPOSITORY'],
    [{ token: '' }, 'GITHUB_TOKEN'],
  ])('eksik ya da bozuk ayarda istek gitmez (%#)', (change, message) => {
    expect(() => createGitHub({ ...valid, ...change })).toThrow(message);
  });
});
