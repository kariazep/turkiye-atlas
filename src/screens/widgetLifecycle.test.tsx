// Ana ekrandaki widget'ın uygulamanın bütünüyle ilişkisi: özetin hangi anlarda yazdırıldığı, dokunuşun açtığı ekran ve
// geri tuşu, açık sayfaların dokunuştan etkilenmemesi. Uygulamanın tamamı çizilir; eklentiler, özet yazıcısı ve defterin
// dosyası taklittir.
import { act } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FakeNode, mount, page, returnFromBackground } from './dom.testHelper';
import { App } from '../App';
import { locateRecord } from '../data/atlas/lookup';
import { atlasByPlate } from '../data/atlas/index.ts';
import { EMPTY_JOURNAL, type Journal } from '../lib/journal/model';
import { journalWith, recordKeys, visitsOf } from '../lib/journal/sampleJournal.testHelper';
import { CURRENT_FILE, createMemoryAdapter } from '../lib/journal/storage';
import { isOverlayOpen } from '../lib/overlay';
import { createPrefsController } from '../lib/prefs/controller';
import { EMPTY_PREFS, type Prefs } from '../lib/prefs/prefs';
import type { RecordType } from '../lib/route';
import type { WidgetRequest } from '../lib/widget/types';

const phone = vi.hoisted(() => ({
  isPhone: true,
  count: 1,
  broken: false,
  unreadable: false,
  calls: [] as string[],
  requests: [] as unknown[],
  sendUrl: null as ((url: string) => void) | null,
  journalFile: null as string | null,
  adapter: null as { files: Map<string, string> } | null,
}));

vi.mock('@capacitor/app', () => ({
  App: {
    addListener: async (event: string, run: (data: { url: string }) => void) => {
      phone.calls.push(`dinle ${event}`);
      phone.sendUrl = (url) => run({ url });
      return { remove: async () => {} };
    },
  },
}));
vi.mock('../lib/widget/plugin', () => ({
  widgetsAvailable: () => phone.isPhone,
  platformWidgetApi: () =>
    phone.isPhone
      ? {
          status: async () => {
            phone.calls.push('sayı');
            return { count: phone.count, canPin: true };
          },
        }
      : null,
}));
vi.mock('../lib/widget/loadWriter', () => ({
  loadWidgetWriter: async () => ({
    write: async (request: unknown) => {
      phone.calls.push('yaz');
      phone.requests.push(request);
      if (phone.broken) {
        throw new Error('disk dolu');
      }
    },
  }),
  clearUnusedSummary: async () => void phone.calls.push('sil'),
}));
vi.mock('../lib/journal/capacitorStorage', async (importOriginal) => {
  const real = await importOriginal<typeof import('../lib/journal/capacitorStorage')>();
  const { CURRENT_FILE: file, createJournalStorage, createMemoryAdapter: memory } = await import('../lib/journal/storage');
  return {
    ...real,
    createPlatformJournalStorage: () => {
      const adapter = memory(phone.journalFile === null ? {} : { [file]: phone.journalFile });
      phone.adapter = adapter;
      const unreadable = { ...adapter, exists: () => Promise.reject(new Error('okunamadı')) };
      return createJournalStorage(phone.unreadable ? unreadable : adapter);
    },
  };
});

const PREFIX = 'tr.kisisel.turkiyeatlasi://widget/';
const MAP = `${PREFIX}harita`;
const PLATE = 27;
const PLACES = recordKeys(PLATE, 'yer');
const pathOf = (key: string) => `il/${PLATE}/${key.split(':').join('/')}`;
const nameOf = (key: string) => locateRecord(...(key.split(':') as [RecordType, string]), atlasByPlate)?.record.name ?? '';
const RECORD = `${PREFIX}${pathOf(PLACES[0])}`;
const days = (count: number) => Array.from({ length: count }, () => '2026-11-14');
// Beşinci yer damgayı tamamlar.
const FOUR = journalWith({ ...visitsOf(PLATE, 'yer', days(4)), ...visitsOf(PLATE, 'lezzet', days(3)) });
const FIFTH = PLACES[4];

let cleanup: (() => void)[] = [];
beforeEach(() => {
  vi.useFakeTimers({ now: new Date(2026, 11, 24, 15, 30) });
  // Tarayıcının boş kaldığı an: en geç verilen sürede.
  vi.stubGlobal('requestIdleCallback', (run: () => void, { timeout }: { timeout: number }) => setTimeout(run, timeout));
  vi.stubGlobal('cancelIdleCallback', (timer: ReturnType<typeof setTimeout>) => clearTimeout(timer));
  Object.assign(phone, { isPhone: true, count: 1, broken: false, unreadable: false, calls: [], requests: [], sendUrl: null, journalFile: null, adapter: null });
});
afterEach(() => {
  cleanup.forEach((run) => run());
  cleanup = [];
  vi.useRealTimers();
});

const wait = (ms: number) => act(async () => void (await vi.advanceTimersByTimeAsync(ms)));
const hash = () => window.location.hash;
const goBack = () => act(async () => window.history.back());
const tapWidget = (url: string) => act(async () => phone.sendUrl?.(url));
// Uygulamadan çıkıp ana ekrandaki widget'a dokunma.
const tapFromHome = (url: string) => returnFromBackground(() => phone.sendUrl?.(url));
const dialog = () => page.querySelector('dialog');
const lastRequest = () => phone.requests.at(-1) as WidgetRequest;
const writes = () => phone.calls.filter((call) => call === 'yaz').length;

interface OpenOptions {
  at?: string;
  journal?: Journal;
  prefs?: Prefs;
}
async function open({ at = '', journal, prefs = { ...EMPTY_PREFS, introSeen: true } }: OpenOptions = {}) {
  phone.journalFile = journal ? JSON.stringify(journal) : null;
  const controller = createPrefsController(createMemoryAdapter(), prefs);
  cleanup.push(mount(<App prefsController={controller} />, at));
  await wait(0);
  return controller;
}
// Açılışın işi biter: özet yazılır ya da kalan klasör silinir.
const settleOpening = () => wait(5000);

function button(name: string | RegExp): FakeNode {
  const found = (dialog() ?? page).descendants().filter((node) => {
    const own = node.attributes.get('aria-label') ?? node.textContent;
    return node.nodeName === 'BUTTON' && (typeof name === 'string' ? own === name : name.test(own));
  });
  expect(found, String(name)).toHaveLength(1);
  return found[0];
}
async function tap(name: string | RegExp) {
  const target = button(name);
  await act(async () => {
    target.focus();
    target.dispatch('click');
  });
  // Çift dokunuş korumasının süresi.
  await wait(350);
}
async function write(value: string) {
  const input = dialog()?.querySelector('input') as FakeNode & { value: string };
  await act(async () => {
    Object.assign(input, { value });
    input.dispatch('input');
  });
}

describe('özetin yazılması', () => {
  it('açılışta ve işaretten bir saniye sonra yazılır; defterin dosyası da yazılır', async () => {
    await open({ at: `#/${pathOf(PLACES[0])}` });
    expect(writes()).toBe(0);
    await settleOpening();
    expect(lastRequest()).toEqual({ journal: EMPTY_JOURNAL, theme: 'light', today: '2026-12-24' });
    await tap('Gittim');
    expect(writes()).toBe(1);
    await wait(1000);
    expect(writes()).toBe(2);
    expect(Object.keys(lastRequest().journal.entries)).toEqual([PLACES[0]]);
    expect(phone.adapter?.files.get(CURRENT_FILE)).toContain(PLACES[0]);
  });

  it('boş kalmayı bildirmeyen eski tarayıcıda uygulama yine açılır, özet sonraki anda yazılır', async () => {
    vi.stubGlobal('requestIdleCallback', undefined);
    vi.stubGlobal('cancelIdleCallback', undefined);
    await open();
    await settleOpening();
    expect(page.querySelector('h1')?.textContent).toBe('Yakınımda');
    expect(writes()).toBe(0);
    await returnFromBackground(() => {});
    await wait(0);
    expect(writes()).toBeGreaterThan(0);
  });

  it('tema seçimi hemen yazdırır; görünümün öteki ayarları yazdırmaz', async () => {
    const prefs = await open();
    await settleOpening();
    await act(async () => prefs.setAppearance({ textSize: 'large' }));
    await wait(5000);
    expect(writes()).toBe(1);
    await act(async () => prefs.setAppearance({ theme: 'system' }));
    await wait(0);
    expect(writes()).toBe(2);
    expect(lastRequest().theme).toBe('system');
  });

  it('öne gelince ve uygulama açıkken gün değişince o günle yazılır', async () => {
    await open();
    await settleOpening();
    await returnFromBackground(() => vi.setSystemTime(new Date(2026, 11, 26, 23, 59)));
    await wait(0);
    expect(lastRequest().today).toBe('2026-12-26');
    await wait(60_000);
    expect(lastRequest().today).toBe('2026-12-27');
  });

  it('widget yokken hiçbir an yazılmaz; kalan klasör yalnızca açılışta silinir', async () => {
    phone.count = 0;
    const prefs = await open({ at: `#/${pathOf(PLACES[0])}` });
    expect(phone.calls).not.toContain('sil');
    await settleOpening();
    await tap('Gittim');
    await wait(1000);
    await act(async () => prefs.setAppearance({ theme: 'dark' }));
    await returnFromBackground(() => {});
    await wait(24 * 3_600_000);
    expect(phone.calls).toEqual(['dinle appUrlOpen', 'sayı', 'sil', 'sayı', 'sayı', 'sayı', 'sayı']);
  });

  it('tarayıcıda hiçbir çağrı yapılmaz', async () => {
    phone.isPhone = false;
    const prefs = await open({ at: `#/${pathOf(PLACES[0])}` });
    await settleOpening();
    await tap('Gittim');
    await act(async () => prefs.setAppearance({ theme: 'dark' }));
    await returnFromBackground(() => {});
    await wait(24 * 3_600_000);
    expect(phone.calls).toEqual([]);
    expect(phone.sendUrl).toBeNull();
  });

  it('okunamayan defterle yazılmaz', async () => {
    phone.unreadable = true;
    await open({ at: '#/defterim' });
    await settleOpening();
    expect(page.body.textContent).toContain('Kayıt dosyası okunamadı.');
    await returnFromBackground(() => {});
    await wait(5000);
    expect(phone.calls).toEqual(['dinle appUrlOpen']);
  });

  it('yazım hata verince ekran değişmez, defter kaydedilir ve sonraki anda yeniden denenir', async () => {
    phone.broken = true;
    await open({ at: `#/${pathOf(PLACES[0])}` });
    await settleOpening();
    await tap('Gittim');
    const shown = page.body.textContent;
    await wait(1000);
    expect(writes()).toBe(2);
    expect(page.body.textContent).toBe(shown);
    expect(phone.adapter?.files.get(CURRENT_FILE)).toContain(PLACES[0]);
    await returnFromBackground(() => {});
    await wait(0);
    expect(writes()).toBe(3);
  });
});

describe('dokunuş', () => {
  it('uygulamayı açan dokunuş ilk girişin yerine geçer: geride giriş yoktur', async () => {
    await open();
    await tapWidget(RECORD);
    expect(hash()).toBe(`#/${pathOf(PLACES[0])}`);
    expect(page.querySelector('h1')?.textContent).toBe(nameOf(PLACES[0]));
    await goBack();
    expect(hash()).toBe(`#/${pathOf(PLACES[0])}`);
  });

  it('açılışta gezinildikten sonra gelen dokunuş yeni giriş ekler', async () => {
    await open();
    const link = page.descendants().find((node) => node.nodeName === 'A' && node.attributes.get('href') === '#/iller');
    await act(async () => void link?.dispatch('click'));
    expect(hash()).toBe('#/iller');
    await tapWidget(MAP);
    expect(hash()).toBe('#/harita');
    await goBack();
    expect(hash()).toBe('#/iller');
  });

  it('ilk ekranında duran açık uygulamaya gelen dokunuş yeni giriş ekler; geri tuşu kalınan yere döner', async () => {
    await open();
    await tapFromHome(MAP);
    expect(hash()).toBe('#/harita');
    await tapFromHome(MAP);
    await goBack();
    expect(hash()).toBe('#/');
  });

  it('atlasta olmayan kayıt, kayıt ekranının “bulunamadı” hâlini gösterir', async () => {
    await open();
    await tapFromHome(`${PREFIX}il/29/lezzet/29-olmayan`);
    expect(hash()).toBe('#/il/29/lezzet/29-olmayan');
    expect(page.querySelector('main')?.textContent).toContain('bulunamadı');
  });

  it('izinli olmayan adres hiçbir şey açmaz', async () => {
    await open();
    await tapFromHome(`${PREFIX}ayarlar`);
    await tapFromHome(`${PREFIX}ice-al`);
    expect(hash()).toBe('#/');
  });
});

describe('açık sayfa varken dokunuş', () => {
  // Açık sayfanın bütün yazısı ve adres değişmez.
  async function expectUntouched(title: string) {
    expect(dialog()?.querySelector('h2')?.textContent).toBe(title);
    expect(isOverlayOpen()).toBe(true);
    const before = [hash(), dialog()?.textContent];
    for (const url of [MAP, `${PREFIX}il/29/lezzet/29-gumushane-komesi`]) {
      await tapWidget(url);
      await tapFromHome(url);
      await wait(350);
    }
    expect([hash(), dialog()?.textContent]).toEqual(before);
    expect(dialog()?.open).toBe(true);
  }

  it('işaret sayfası durur', async () => {
    await open({ at: `#/${pathOf(PLACES[0])}` });
    await tap('Gittim');
    await expectUntouched(nameOf(PLACES[0]));
  });

  it('süzgeçler durur', async () => {
    await open({ at: '#/ara' });
    await tap(/^Süzgeçler/);
    await expectUntouched('Süzgeçler');
  });

  it('form ve yazılan durur; çıkış sorusu da', async () => {
    await open({ at: '#/geziler' });
    await tap('Yeni gezi');
    await write('Karadeniz');
    await expectUntouched('Yeni gezi');
    await tap('Vazgeç');
    expect(dialog()?.textContent).toContain('Yazdıkların silinsin mi?');
    await expectUntouched('Yeni gezi');
    await tap('Forma dön');
    expect((dialog()?.querySelector('input') as FakeNode & { value: string }).value).toBe('Karadeniz');
  });

  it('kutlama durur', async () => {
    await open({ at: `#/${pathOf(FIFTH)}`, journal: FOUR });
    await tap('Gittim');
    await tap('Bitti');
    await expectUntouched('Gaziantep tamam');
  });

  it('tanıtım durur', async () => {
    await open({ prefs: EMPTY_PREFS });
    await expectUntouched('81 il cebinde');
  });

  it('tanıtımdan önce gelen dokunuş ekranı açar, tanıtım onun üstünde açılır', async () => {
    cleanup.push(mount(<App prefsController={createPrefsController(createMemoryAdapter(), EMPTY_PREFS)} />));
    expect(dialog()).toBeNull();
    await tapWidget(RECORD);
    await wait(350);
    expect(hash()).toBe(`#/${pathOf(PLACES[0])}`);
    expect(dialog()?.querySelector('h2')?.textContent).toBe('81 il cebinde');
    await tap('Atla');
    expect(dialog()).toBeNull();
    expect(page.querySelector('h1')?.textContent).toBe(nameOf(PLACES[0]));
  });

  it('kendi yerin formu ayrı ekrandır: gezinilir, dönünce taslak durur', async () => {
    await open({ at: '#/yerim/yeni' });
    const name = () => {
      const id = page.descendants().find((node) => node.nodeName === 'LABEL' && node.textContent === 'AD')?.attributes.get('for');
      return page.descendants().find((node) => node.attributes.get('id') === id) as FakeNode & { value: string };
    };
    await act(async () => {
      Object.assign(name(), { value: 'Dedemin bağı' });
      name().dispatch('input');
    });
    await tapFromHome(MAP);
    expect(hash()).toBe('#/harita');
    await goBack();
    expect(hash()).toBe('#/yerim/yeni');
    expect(name().value).toBe('Dedemin bağı');
  });
});

describe('açık sayfa kaydı', () => {
  it('<dialog> çizen her bileşen açık sayfa olarak kaydolur', () => {
    const sources = import.meta.glob<string>(['/src/**/*.tsx', '!/src/**/*.test.tsx'], { query: '?raw', import: 'default', eager: true });
    const withoutComments = (code: string) => code.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|\s)\/\/.*$/gm, '');
    const withDialog = Object.entries(sources).filter(([, code]) => /<dialog\b/.test(withoutComments(code)));
    expect(withDialog.map(([path]) => path.split('/').at(-1)).sort()).toEqual([
      'BottomSheet.tsx',
      'CelebrationSheet.tsx',
      'FormSheet.tsx',
      'Intro.tsx',
      'MarkSheet.tsx',
    ]);
    for (const [path, code] of withDialog) {
      expect(code, path).toMatch(/useLayoutEffect\(\(\) => registerOverlay\(/);
    }
  });
});
