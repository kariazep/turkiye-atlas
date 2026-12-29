// Ortak paylaşım yolu: dosya önbelleğe yazılır, paylaşma menüsü onunla açılır. Yükleyiciler gerçektir; eklentilerin
// yerinde Android davranışını taklit eden Proxy'ler durur (bir promise'in çözüm değeri olurlarsa test askıda kalır).
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { backupFileName } from '../backup/backup';
import { createFakeFilesystem, type FakeFilesystem } from './fakeFilesystem.testHelper';
import { platformShareDeps, shareFile, type ShareDeps, type ShareFile } from './shareFile';
import { ExportError, type ShareRequest } from './shareMenu';

const current = vi.hoisted(() => ({
  fake: null as unknown as FakeFilesystem,
  share: null as unknown as (request: ShareRequest) => Promise<unknown>,
}));

vi.mock('@capacitor/filesystem', async (importOriginal) => {
  const { asPlugin } = await import('./fakeFilesystem.testHelper');
  return { ...(await importOriginal<typeof import('@capacitor/filesystem')>()), Filesystem: asPlugin(() => current.fake.plugin) };
});
vi.mock('@capacitor/share', async () => {
  const { asPlugin } = await import('./fakeFilesystem.testHelper');
  return { Share: asPlugin(() => ({ share: (request: ShareRequest) => current.share(request) })) };
});

const NOW = Date.UTC(2026, 11, 23, 12, 0);
const DAY = 24 * 60 * 60 * 1000;
const CACHE = 'file:///data/user/0/app/cache/';

const CARD: ShareFile = {
  name: 'turkiye-atlasi-2026.png',
  content: { kind: 'binary', bytes: new Uint8Array([1, 2, 3]), mimeType: 'image/png' },
  title: 'Türkiye Atlası: 2026',
  dialogTitle: 'Kartı nereye göndereceğini seç',
};

let fake: FakeFilesystem;
let clock: number;
let menus: ShareRequest[];
// Menü açıldığı anda dosyada duran baytlar.
let shared: (Uint8Array | undefined)[];

beforeEach(() => {
  fake = createFakeFilesystem('file://');
  clock = NOW;
  menus = [];
  shared = [];
  current.fake = fake;
  current.share = async (request) => {
    menus.push(request);
    shared.push(fake.bytesAt(request.files[0]));
    return { activityType: 'com.whatsapp' };
  };
});

const deps = (overrides: Partial<ShareDeps> = {}): ShareDeps => ({
  ...platformShareDeps(),
  native: true,
  now: () => clock,
  ...overrides,
});

describe('telefonda yazma', () => {
  it('dosya anın klasörüne yazılır, menü o dosyayla ve başlıklarla açılır', async () => {
    expect(await shareFile(CARD, deps())).toBe('shared');
    expect(menus).toEqual([
      { title: CARD.title, dialogTitle: CARD.dialogTitle, files: [`${CACHE}paylas/${NOW}/turkiye-atlasi-2026.png`] },
    ]);
    expect(shared).toEqual([new Uint8Array([1, 2, 3])]);
    expect(fake.calls.filter(({ directory }) => directory !== 'CACHE')).toEqual([]);
  });

  it('sahte dosya sistemi, olmayan klasöre "recursive" verilmeden yazmayı eklenti gibi reddeder', async () => {
    const options = { directory: 'CACHE', path: `paylas/${NOW}/a.gpx`, data: 'a', encoding: 'utf8' };
    await expect(fake.plugin.writeFile(options)).rejects.toMatchObject({ code: 'OS-PLUG-FILE-0011' });
    await expect(fake.plugin.writeFile({ ...options, recursive: true })).resolves.toBeDefined();
  });

  it('aynı adla iki paylaşım iki ayrı yoldadır, ilk dosya değişmez', async () => {
    await shareFile(CARD, deps());
    clock += 1;
    await shareFile({ ...CARD, content: { kind: 'binary', bytes: new Uint8Array([9]), mimeType: 'image/png' } }, deps());
    expect(menus[0].files).not.toEqual(menus[1].files);
    expect(fake.bytesAt(menus[0].files[0])).toEqual(new Uint8Array([1, 2, 3]));
    expect(fake.bytesAt(menus[1].files[0])).toEqual(new Uint8Array([9]));
  });

  it('metin UTF-8 yazılır: Türkçe harfler, emoji ve satır sonları bayt bayt aynıdır', async () => {
    const text = '<name>İğde Çiçeği</name>\r\n<desc>“ığüşöç” 🏔️</desc>\n';
    const file: ShareFile = { ...CARD, name: 'turkiye-atlasi-rotam.gpx', content: { kind: 'text', text, mimeType: 'application/gpx+xml' } };
    expect(await shareFile(file, deps())).toBe('shared');
    expect(shared[0]).toEqual(new TextEncoder().encode(text));
  });

  it('ikili dosya base64 ile yazılır: baytların hepsi, büyük dosyada da, aynıdır', async () => {
    const png = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
    // Uzunluklar base64'ün üç dolgu hâlini ve parça sınırının iki yanını kapsar.
    for (const length of [0, 1, 2, 3, 256, 32_768, 32_769, 300_001]) {
      const bytes = Uint8Array.from({ length }, (_, index) => png[index] ?? (index * 31) % 256);
      await shareFile({ ...CARD, content: { kind: 'binary', bytes, mimeType: 'image/png' } }, deps());
      const read = shared.at(-1);
      expect(read?.length, String(length)).toBe(length);
      expect(read?.every((byte, index) => byte === bytes[index]), String(length)).toBe(true);
      clock += 1;
    }
  });

  it('klasörden çıkan ya da biçimi bozuk ad hiçbir dosyaya dokunmadan reddedilir', async () => {
    fake.seedFile('DATA', 'defter.json');
    for (const name of ['../../../files/defter.json', 'a/b.png', '..', 'kart', '']) {
      await expect(shareFile({ ...CARD, name }, deps()), name).rejects.toBeInstanceOf(ExportError);
    }
    expect(fake.calls).toEqual([]);
    expect(menus).toEqual([]);
  });
});

describe('temizlikle birlikte', () => {
  const BACKUP = backupFileName('2026-12-01');

  it('eski kopyalar yeni dosya yazılmadan önce silinir', async () => {
    fake.seedFile('CACHE', `paylas/${NOW - 2 * DAY}/a.png`);
    fake.seedFile('CACHE', BACKUP, NOW - 2 * DAY);
    expect(await shareFile(CARD, deps())).toBe('shared');
    expect(fake.calls.map(({ method }) => method)).toEqual(['readdir', 'rmdir', 'readdir', 'deleteFile', 'writeFile', 'getUri']);
    expect(fake.has('CACHE', BACKUP)).toBe(false);
  });

  it('klasör yoksa, okunamıyorsa ya da silme hata verirse paylaşma sürer', async () => {
    fake.seedFile('CACHE', `paylas/${NOW - 2 * DAY}/a.png`);
    fake.seedFile('CACHE', BACKUP, NOW - 2 * DAY);
    for (const failing of [['readdir'], ['rmdir'], ['deleteFile'], ['readdir', 'rmdir', 'deleteFile']]) {
      fake.failWhen(({ method }) => failing.includes(method));
      expect(await shareFile(CARD, deps()), failing.join()).toBe('shared');
      expect(shared.at(-1), failing.join()).toEqual(new Uint8Array([1, 2, 3]));
      clock += 1;
    }
    current.fake = fake = createFakeFilesystem('file://');
    expect(await shareFile(CARD, deps())).toBe('shared');
  });
});

describe('sonuçlar', () => {
  it('menü kapatılırsa iptaldir', async () => {
    for (const error of [new Error('Share canceled'), { message: 'Share cancelled' }]) {
      current.share = () => Promise.reject(error);
      expect(await shareFile(CARD, deps())).toBe('cancelled');
    }
  });

  it('tanınmayan menü reddi iptal değildir: menü aşamasında ExportError olur', async () => {
    const provider = new Error('Failed to find configured root that contains /data/data/app/cache/a.png');
    for (const error of [provider, new Error('bilinmeyen'), new Error(''), {}, 'düz dize', undefined]) {
      current.share = () => Promise.reject(error);
      const result = shareFile(CARD, deps());
      await expect(result, String(error)).rejects.toBeInstanceOf(ExportError);
      await expect(result, String(error)).rejects.toMatchObject({ stage: 'menu' });
    }
  });

  it('tanınan menü hatası ve yüklenemeyen eklenti hatadır', async () => {
    current.share = () => Promise.reject(new Error("Can't share while sharing is in progress"));
    await expect(shareFile(CARD, deps())).rejects.toBeInstanceOf(ExportError);
    await expect(shareFile(CARD, deps({ loadShare: () => Promise.reject(new Error('yok')) }))).rejects.toMatchObject({ name: 'ExportError', stage: 'menu' });
  });

  it('dosya yazılamazsa ya da adresi alınamazsa menü açılmaz', async () => {
    for (const failing of ['writeFile', 'getUri']) {
      fake.failWhen(({ method }) => method === failing);
      await expect(shareFile(CARD, deps()), failing).rejects.toMatchObject({ name: 'ExportError', stage: 'file' });
    }
    await expect(shareFile(CARD, deps({ loadCacheFiles: () => Promise.reject(new Error('yok')) }))).rejects.toMatchObject({ stage: 'file' });
    expect(menus).toEqual([]);
  });
});

describe('tarayıcıda (geliştirme)', () => {
  it('eklentiye dokunmadan, türüyle ve aynı baytlarla indirilir', async () => {
    const blobs: Blob[] = [];
    const clicked: { download: string; href: string }[] = [];
    const anchor = { style: {}, remove: () => {}, download: '', href: '', click: () => clicked.push({ ...anchor }) };
    vi.stubGlobal('document', { createElement: () => anchor, body: { appendChild: () => {} } });
    vi.spyOn(URL, 'createObjectURL').mockImplementation((blob) => `blob:${blobs.push(blob as Blob)}`);
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
    try {
      expect(await shareFile(CARD, deps({ native: false }))).toBe('downloaded');
      const text = '<name>Şırnak</name>';
      const points: ShareFile = { ...CARD, name: 'turkiye-atlasi-rotam.gpx', content: { kind: 'text', text, mimeType: 'application/gpx+xml' } };
      expect(await shareFile(points, deps({ native: false }))).toBe('downloaded');
      expect(clicked.map(({ download, href }) => [download, href])).toEqual([[CARD.name, 'blob:1'], [points.name, 'blob:2']]);
      expect(blobs.map((blob) => blob.type)).toEqual(['image/png', 'application/gpx+xml']);
      expect(new Uint8Array(await blobs[0].arrayBuffer())).toEqual(new Uint8Array([1, 2, 3]));
      expect(new Uint8Array(await blobs[1].arrayBuffer())).toEqual(new TextEncoder().encode(text));
      expect(fake.calls).toEqual([]);
      expect(menus).toEqual([]);
    } finally {
      vi.unstubAllGlobals();
      vi.restoreAllMocks();
    }
  });
});

describe('platformShareDeps', () => {
  it('Node’da telefon sayılmaz, saati verir; yükleyiciler düz nesne döndürür', async () => {
    const platform = platformShareDeps();
    expect(platform.native).toBe(false);
    expect(Math.abs(platform.now() - Date.now())).toBeLessThan(5000);
    expect(Object.keys(await platform.loadShare())).toEqual(['share']);
    expect('then' in (await platform.loadCacheFiles())).toBe(false);
  });
});
