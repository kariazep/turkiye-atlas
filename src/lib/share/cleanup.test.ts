// Temizlik: gerçek yükleyici, eklentinin Android davranışını taklit eden sahte dosya sistemi üstünde çalışır.
// Silinenler dosya sisteminin çağrı kaydıyla birebir karşılaştırılır.
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { backupFileName } from '../backup/backup';
import { loadCacheFiles } from './cacheFiles';
import { cleanUpCopies } from './cleanup';
import { createFakeFilesystem, type FakeCall, type FakeFilesystem } from './fakeFilesystem.testHelper';

const current = vi.hoisted(() => ({ fake: null as unknown as FakeFilesystem }));

vi.mock('@capacitor/filesystem', async (importOriginal) => {
  const { asPlugin } = await import('./fakeFilesystem.testHelper');
  return { ...(await importOriginal<typeof import('@capacitor/filesystem')>()), Filesystem: asPlugin(() => current.fake.plugin) };
});

const NOW = Date.UTC(2026, 11, 23, 12, 0);
const MINUTE = 60 * 1000;
const DAY = 24 * 60 * MINUTE;
const OLD = NOW - DAY - 1;
const BACKUP = backupFileName('2026-12-14');

let fake: FakeFilesystem;

beforeEach(() => {
  fake = createFakeFilesystem();
  current.fake = fake;
});

const cleanUp = async (now = NOW) => cleanUpCopies(await loadCacheFiles(), now);

const removals = (): FakeCall[] => fake.calls.filter(({ method }) => method === 'rmdir' || method === 'deleteFile');

describe('paylaşma klasörleri', () => {
  it('yalnızca 24 saatten eski bir anın klasörü silinir, içindekiyle birlikte', async () => {
    fake.seedFile('CACHE', `paylas/${OLD}/turkiye-atlasi-2026.png`);
    fake.seedFile('CACHE', `paylas/${NOW - 30 * DAY}/turkiye-atlasi-2026.png`);
    const kept = [NOW - DAY, NOW - DAY + MINUTE, NOW, NOW + MINUTE, NOW + 400 * DAY];
    kept.forEach((moment) => fake.seedFile('CACHE', `paylas/${moment}/turkiye-atlasi-2026.png`));
    await cleanUp();
    expect(removals()).toEqual([
      { method: 'rmdir', directory: 'CACHE', path: `paylas/${OLD}` },
      { method: 'rmdir', directory: 'CACHE', path: `paylas/${NOW - 30 * DAY}` },
    ]);
    expect(fake.has('CACHE', `paylas/${OLD}`)).toBe(false);
    for (const moment of kept) {
      expect(fake.has('CACHE', `paylas/${moment}/turkiye-atlasi-2026.png`), String(moment)).toBe(true);
    }
  });

  it('adı yalnızca rakam olmayan klasöre dokunulmaz', async () => {
    const names = ['eski', `${OLD}-2`, `-${OLD}`, `${OLD}.0`, ` ${OLD}`, `${OLD}\n`, '1e3', '0x10', '١٢٣', `${OLD}a`, '...'];
    names.forEach((name) => fake.seedFolder('CACHE', `paylas/${name}`, 1));
    const before = fake.paths();
    await cleanUp();
    expect(removals()).toEqual([]);
    expect(fake.paths()).toEqual(before);
  });

  it('paylaşma klasöründe doğrudan duran dosyaya, adı eski bir an olsa da dokunulmaz', async () => {
    fake.seedFile('CACHE', `paylas/${OLD}`, 1);
    fake.seedFile('CACHE', 'paylas/turkiye-atlasi-2026.png', 1);
    fake.seedFile('CACHE', `paylas/${BACKUP}`, 1);
    const before = fake.paths();
    await cleanUp();
    expect(removals()).toEqual([]);
    expect(fake.paths()).toEqual(before);
  });

  it('klasörler boşalsa da paylaşma klasörünün kendisi ve önbellek kalır', async () => {
    fake.seedFile('CACHE', `paylas/${OLD}/a.png`);
    await cleanUp();
    expect(fake.has('CACHE', 'paylas')).toBe(true);
    expect(fake.has('CACHE', '')).toBe(true);
  });

  it('önbelleğin kökünde duran, adı eski bir an olan klasöre dokunulmaz', async () => {
    fake.seedFile('CACHE', `${OLD}/a.png`, 1);
    await cleanUp();
    expect(removals()).toEqual([]);
  });
});

describe('eski yedek kopyaları', () => {
  it('yalnızca 24 saatten eski kopya silinir', async () => {
    const at = (day: string, mtime: number) => {
      fake.seedFile('CACHE', backupFileName(day), mtime);
      return backupFileName(day);
    };
    const old = [at('2026-12-01', OLD), at('2025-01-31', NOW - 300 * DAY)];
    // Son: değişme zamanı okunamamış (Android 0 döndürür).
    const kept = [
      at('2026-12-02', NOW - DAY),
      at('2026-12-03', NOW - DAY + MINUTE),
      at('2026-12-04', NOW),
      at('2026-12-05', NOW + MINUTE),
      at('2026-12-06', 0),
    ];
    await cleanUp();
    expect(removals()).toEqual(old.map((path) => ({ method: 'deleteFile', directory: 'CACHE', path })));
    kept.forEach((name) => expect(fake.has('CACHE', name), name).toBe(true));
  });

  it('benzer adlı yedeğe, başka dosyaya ve aynı adlı klasöre dokunulmaz', async () => {
    const files = [
      'turkiye-atlasi-yedek-2026-12-1.json',
      'turkiye-atlasi-yedek-2026-12-140.json',
      'turkiye-atlasi-yedek-2026-12-14 (1).json',
      'turkiye-atlasi-yedek-2026-12-14.json.tmp',
      'turkiye-atlasi-yedek-2026-12-14.json\n',
      'turkiye-atlasi-yedek-2026-12-14xjson',
      'turkiye-atlasi-yedek-14.12.2026.json',
      'eski-turkiye-atlasi-yedek-2026-12-14.json',
      'Turkiye-Atlasi-Yedek-2026-12-14.json',
      'turkiye-atlasi-2026.png',
      'defter.json',
      'defter.onceki.json',
    ];
    files.forEach((name) => fake.seedFile('CACHE', name, 1));
    fake.seedFolder('CACHE', BACKUP, 1);
    fake.seedFile('CACHE', `WebView/${BACKUP}`, 1);
    const before = fake.paths();
    await cleanUp();
    expect(removals()).toEqual([]);
    expect(fake.paths()).toEqual(before);
  });

  it('paylaşma klasörü hiç yokken de temizlenir', async () => {
    fake.seedFile('CACHE', BACKUP, OLD);
    await cleanUp();
    expect(fake.has('CACHE', BACKUP)).toBe(false);
  });
});

describe('dokunulmayanlar ve hatalar', () => {
  it('defterin klasörüne hiçbir çağrı yapılmaz', async () => {
    for (const path of ['defter.json', 'defter.onceki.json', BACKUP, `paylas/${OLD}/a.png`]) {
      fake.seedFile('DATA', path, 1);
      fake.seedFile('CACHE', path, 1);
    }
    const journalFiles = () => fake.paths().filter((path) => path.includes('/files'));
    const before = journalFiles();
    await cleanUp();
    expect(removals()).toHaveLength(2);
    expect(fake.calls.filter(({ directory }) => directory !== 'CACHE')).toEqual([]);
    expect(journalFiles()).toEqual(before);
  });

  it('bir silme hata verirse ötekiler sürer, hata dışarı çıkmaz', async () => {
    fake.seedFile('CACHE', `paylas/${OLD - 1}/a.png`);
    fake.seedFile('CACHE', `paylas/${OLD}/a.png`);
    fake.seedFile('CACHE', BACKUP, OLD);
    fake.failWhen(({ path }) => path === `paylas/${OLD - 1}`);
    await cleanUp();
    expect(removals()).toHaveLength(3);
    expect(fake.has('CACHE', `paylas/${OLD - 1}`)).toBe(true);
    expect(fake.has('CACHE', `paylas/${OLD}`)).toBe(false);
    expect(fake.has('CACHE', BACKUP)).toBe(false);
  });

  it('klasörlerden biri okunamazsa öteki yine temizlenir', async () => {
    fake.seedFile('CACHE', `paylas/${OLD}/a.png`);
    fake.seedFile('CACHE', BACKUP, OLD);
    fake.failWhen(({ method, path }) => method === 'readdir' && path === '');
    await cleanUp();
    expect(fake.has('CACHE', `paylas/${OLD}`)).toBe(false);
    expect(fake.has('CACHE', BACKUP)).toBe(true);
    fake.failWhen(({ method, path }) => method === 'readdir' && path === 'paylas');
    await cleanUp();
    expect(fake.has('CACHE', BACKUP)).toBe(false);
  });
});
