// Widget'ın dosya yüzü: her işlem uygulamanın özel klasöründeki widget/ altındadır, defterin dosyalarına yol kurulamaz.
// Eklentinin yerinde Android davranışını taklit eden Proxy durur.
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NEW_FILE, PREVIOUS_FILE, CURRENT_FILE } from '../journal/storage';
import { createFakeFilesystem, type FakeFilesystem } from '../share/fakeFilesystem.testHelper';
import { NEW_SUMMARY_FILE, SUMMARY_FILE, phoneWidgetFiles as files } from './files';

const current = vi.hoisted(() => ({ fake: null as unknown as FakeFilesystem }));

vi.mock('@capacitor/filesystem', async (importOriginal) => {
  const { asPlugin } = await import('../share/fakeFilesystem.testHelper');
  return { ...(await importOriginal<typeof import('@capacitor/filesystem')>()), Filesystem: asPlugin(() => current.fake.plugin) };
});

const DATA = '/data/user/0/app/files';
const MAP = 'harita-acik-0a1b2c3d.png';
const JOURNAL_FILES = [CURRENT_FILE, NEW_FILE, PREVIOUS_FILE, 'ayarlar.json', 'ayarlar.yeni.json', 'ayarlar.onceki.json'];

let fake: FakeFilesystem;

beforeEach(() => {
  current.fake = fake = createFakeFilesystem();
  JOURNAL_FILES.forEach((name) => fake.seedFile('DATA', name));
});

describe('widget klasörü', () => {
  it('klasör yokken liste boştur, silme bir şey yapmaz', async () => {
    expect(await files.list()).toEqual([]);
    await expect(files.removeFolder()).resolves.toBeUndefined();
  });

  it('metin ve resim yazılır, okunur, adı değişir ve silinir', async () => {
    const text = '{"name":"İğde Çiçeği · Muş"}';
    const png = Uint8Array.from({ length: 90_000 }, (_, index) => (index * 31) % 256);
    await files.writeImage(MAP, png);
    await files.writeText(NEW_SUMMARY_FILE, text);
    expect(fake.bytesAt(`${DATA}/widget/${MAP}`)).toEqual(png);
    await files.rename(NEW_SUMMARY_FILE, SUMMARY_FILE);
    expect(await files.readText(SUMMARY_FILE)).toBe(text);
    expect((await files.list()).sort()).toEqual([MAP, SUMMARY_FILE].sort());
    await files.remove(MAP);
    expect(await files.list()).toEqual([SUMMARY_FILE]);
    await files.removeFolder();
    expect(fake.has('DATA', 'widget')).toBe(false);
  });

  it('resmin baytları her uzunlukta aynen yazılır', async () => {
    for (const length of [0, 1, 2, 3, 0x7fff, 0x8000, 0x8001, 3 * 0x8000 + 1]) {
      const png = Uint8Array.from({ length }, (_, index) => (index * 7919 + (index >> 8)) % 256);
      await files.writeImage(MAP, png);
      expect(fake.bytesAt(`${DATA}/widget/${MAP}`), String(length)).toEqual(png);
    }
  });

  it('listede yalnızca bize ait adlar vardır', async () => {
    ['ozet.json', MAP, 'baska.txt', 'harita-acik-.png', 'defter.json'].forEach((name) => fake.seedFile('DATA', `widget/${name}`));
    expect((await files.list()).sort()).toEqual([MAP, SUMMARY_FILE]);
  });

  it('klasörün okunamaması "yok" sayılmaz; eksik dosya hatadır', async () => {
    await expect(files.readText(SUMMARY_FILE)).rejects.toThrow('does not exist');
    fake.failWhen(({ method }) => method === 'readdir' || method === 'rmdir');
    await expect(files.list()).rejects.toThrow('sahte hata');
    await expect(files.removeFolder()).rejects.toThrow('sahte hata');
  });
});

// Telefondaki dosya kitaplığının klasör işlemlerinde hangi kodu verdiği burada doğrulanamıyor: karar yalnızca koda bağlı
// kalırsa "yok" ile "okunamadı" karışabilir. Sahte hatanın kodu "yok" değildir.
describe("klasör işlemi, kodu \"yok\" olmayan bir hata verirse", () => {
  const failOnFolder = () => fake.failWhen(({ method, path }) => (method === 'readdir' || method === 'rmdir') && path === 'widget');

  it('üst klasörde widget klasörü yoksa liste boştur, silme bir şey yapmaz', async () => {
    failOnFolder();
    expect(await files.list()).toEqual([]);
    await expect(files.removeFolder()).resolves.toBeUndefined();
  });

  it('widget klasörü yerindeyse hata çağırana gider, klasör durur', async () => {
    fake.seedFile('DATA', `widget/${MAP}`);
    failOnFolder();
    await expect(files.list()).rejects.toThrow('sahte hata');
    await expect(files.removeFolder()).rejects.toThrow('sahte hata');
    expect(fake.has('DATA', `widget/${MAP}`)).toBe(true);
  });

  it('üst klasör de okunamıyorsa ilk hata çağırana gider', async () => {
    fake.failWhen(({ method }) => method === 'readdir' || method === 'rmdir');
    await expect(files.list()).rejects.toThrow("'readdir' failed with: sahte hata");
    await expect(files.removeFolder()).rejects.toThrow("'rmdir' failed with: sahte hata");
  });

  it('üst klasöre yalnızca bakılır: oradaki hiçbir dosya okunmaz, yazılmaz, silinmez', async () => {
    failOnFolder();
    await files.list();
    await files.removeFolder();
    expect(fake.calls).toEqual([
      { method: 'readdir', directory: 'DATA', path: 'widget' },
      { method: 'readdir', directory: 'DATA', path: '' },
      { method: 'rmdir', directory: 'DATA', path: 'widget' },
      { method: 'readdir', directory: 'DATA', path: '' },
    ]);
    for (const name of JOURNAL_FILES) {
      expect(new TextDecoder().decode(fake.bytesAt(`${DATA}/${name}`))).toBe(name);
    }
  });

  it('kod "yok" diyorsa üst klasöre bakılmaz', async () => {
    await files.list();
    expect(fake.calls.map(({ path }) => path)).toEqual(['widget']);
  });
});

describe('defterin ve ayarların dosyaları', () => {
  it('izinli olmayan ad, eklentiye hiç çağrı yapılmadan hata verir', async () => {
    const names = [...JOURNAL_FILES, '../defter.json', '..', '', 'ozet.json/../../defter.json', 'harita-acik-../../defter.json.png', 'harita-acik-AB.png', 'harita-mavi-1.png', 'ozet.json\n'];
    for (const name of names) {
      const attempts = [
        files.readText(name),
        files.writeText(name, ''),
        files.writeImage(name, new Uint8Array()),
        files.rename(name, SUMMARY_FILE),
        files.rename(SUMMARY_FILE, name),
        files.remove(name),
      ];
      for (const { status } of await Promise.allSettled(attempts)) {
        expect(status, JSON.stringify(name)).toBe('rejected');
      }
    }
    expect(fake.calls).toEqual([]);
  });

  it('her çağrı özel klasörde widget/ altına gider; öteki dosyalar yerinde kalır', async () => {
    await files.writeText(NEW_SUMMARY_FILE, '{}');
    await files.rename(NEW_SUMMARY_FILE, SUMMARY_FILE);
    await files.writeImage(MAP, new Uint8Array([1]));
    await files.list();
    await files.readText(SUMMARY_FILE);
    await files.remove(MAP);
    await files.removeFolder();
    expect(new Set(fake.calls.map(({ method }) => method))).toEqual(new Set(['writeFile', 'rename', 'readdir', 'readFile', 'deleteFile', 'rmdir']));
    for (const { method, directory, path } of fake.calls) {
      expect([method, directory]).toEqual([method, 'DATA']);
      expect(path, method).toMatch(/^widget(?:\/[^/]+)?$/);
    }
    for (const name of JOURNAL_FILES) {
      expect(new TextDecoder().decode(fake.bytesAt(`${DATA}/${name}`))).toBe(name);
    }
  });
});
