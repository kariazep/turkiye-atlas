// Ayarlar'daki "ANA EKRAN" bölümü: ekleme düğmesinin hâlleri, özet ve Android'in sorusu arasındaki sıra, ekrana dönünce
// durumun yeniden sorulması. Widget eklentisi ve özet yazıcısı taklittir; ekran gerçek react-dom istemcisiyle çizilir.
import { act, type ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { mount, page, returnFromBackground, type FakeNode } from './dom.testHelper';
import { createJournalController, readyState, type JournalState } from '../lib/journal/controller';
import { EMPTY_JOURNAL, addVisit, type Journal } from '../lib/journal/model';
import { JournalProvider } from '../lib/journal/react';
import { createJournalStorage, createMemoryAdapter } from '../lib/journal/storage';
import { EMPTY_PREFS, type Prefs } from '../lib/prefs/prefs';
import { PrefsProvider } from '../lib/prefs/react';
import type { WidgetApi, WidgetRequest, WidgetStatus, WidgetWriter } from '../lib/widget/types';
import { strings } from '../strings';
import { HomeScreenSection } from './settings/HomeScreenSection';
import { SettingsScreen } from './SettingsScreen';

// Ekranın kendisi eklentiyi platformdan alır; null: tarayıcı.
const platform = vi.hoisted(() => ({ api: null as WidgetApi | null }));
vi.mock('../lib/widget/plugin', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../lib/widget/plugin')>()),
  platformWidgetApi: () => platform.api,
}));

const LABEL = 'ANA EKRAN';
const INTRO = 'Gittiğin illerin haritası ve günün kaydı telefonunun ana ekranında durur. Ana ekranı gören herkes bunları görebilir.';
const ADD = 'Ana ekrana ekle';
const ADDED = 'Widget ana ekranında.';
const WORKING = 'Widget hazırlanıyor…';
const ASKED = 'Eklemek için telefonunun sorusunu onayla.';
const FAILED = 'Widget hazırlanamadı. Yeniden dene.';
const MANUAL = "Ana ekranda boş bir yere basılı tut, widget listesinden Türkiye Atlası'nı seç.";
const UNREADABLE = 'Kayıt dosyası okunamadı. Eski dosyaya dokunulmaması için değişiklikler kaydedilmiyor; bu sırada yaptığın işaretler kalmaz.';

const NOW = new Date(2026, 11, 24, 15, 30);
const journal: Journal = addVisit(EMPTY_JOURNAL, 'yer', '23-harput-kalesi', '2026-10-01');
const never = () => new Promise<never>(() => {});

let unmount = () => {};
beforeEach(() => {
  vi.useFakeTimers({ now: NOW });
});
afterEach(() => {
  unmount();
  unmount = () => {};
  platform.api = null;
  vi.useRealTimers();
});

interface World {
  status?: Partial<WidgetStatus> | (() => Promise<WidgetStatus>);
  state?: JournalState;
  // Defter dosyası okunurken.
  loading?: boolean;
  prefs?: Prefs;
  write?: WidgetWriter['write'];
  pin?: WidgetApi['pin'];
  loadWriter?: () => Promise<WidgetWriter>;
  screen?: (api: WidgetApi, loadWriter: () => Promise<WidgetWriter>) => ReactNode;
}

async function start({
  status = {},
  state = readyState(journal),
  loading = false,
  prefs = EMPTY_PREFS,
  write: writeWith = async () => {},
  pin: pinWith = async () => {},
  loadWriter: loadWith,
  screen = (api, loadWriter) => <HomeScreenSection api={api} loadWriter={loadWriter} />,
}: World = {}) {
  // Çağrıların sırası.
  const calls: string[] = [];
  let current: WidgetStatus = { count: 0, canPin: true, ...(typeof status === 'function' ? {} : status) };
  const askStatus = vi.fn(typeof status === 'function' ? status : async () => current);
  const write = vi.fn(async (request: WidgetRequest) => {
    calls.push('write');
    await writeWith(request);
  });
  const pin = vi.fn(async () => {
    calls.push('pin');
    await pinWith();
  });
  const api: WidgetApi = { status: askStatus, refresh: async () => {}, pin };
  const loadWriter = vi.fn(loadWith ?? (async () => ({ write, clear: async () => {} })));
  const storage = createJournalStorage(createMemoryAdapter());
  const controller = loading ? createJournalController({ storage: { ...storage, load: never } }) : undefined;
  const node = (
    <JournalProvider controller={controller} initialState={state}>
      <PrefsProvider initialPrefs={prefs}>{screen(api, loadWriter)}</PrefsProvider>
    </JournalProvider>
  );
  unmount = mount(node);
  await act(async () => {});
  return { calls, askStatus, write, pin, loadWriter, setStatus: (next: Partial<WidgetStatus>) => void (current = { ...current, ...next }) };
}

const nodes = (tag: string) => page.descendants().filter((node) => node.nodeName === tag.toUpperCase());
const button = () => nodes('button').find((node) => node.textContent === ADD);
const tap = () => act(async () => void button()?.dispatch('click'));
const statusLine = () => nodes('p').find((node) => node.attributes.get('role') === 'status') as FakeNode;
// Bölümde görünen metinler, sırayla.
const lines = () => page.descendants().filter((node) => node.nodeType === 3 && node.textContent !== '').map((node) => node.textContent);

describe('bölümün hâlleri', () => {
  it('tarayıcıda hiç çizilmez', () => {
    expect(renderToStaticMarkup(<HomeScreenSection />)).toBe('');
    expect(renderToStaticMarkup(<SettingsScreen />)).not.toContain(LABEL);
  });

  it('durum sorulana ve defter okunana kadar yalnızca açıklama vardır', async () => {
    await start({ status: never });
    expect(lines()).toEqual([LABEL, INTRO]);
    unmount();
    const { askStatus } = await start({ loading: true });
    expect(askStatus).toHaveBeenCalled();
    expect(lines()).toEqual([LABEL, INTRO]);
  });

  it('telefon destekliyorsa açıklamanın altında düğme vardır', async () => {
    await start();
    expect(lines()).toEqual([LABEL, INTRO, ADD]);
    expect(button()?.attributes.has('disabled')).toBe(false);
  });

  it('telefon desteklemiyorsa düğmenin yerinde tarif vardır; özet yazılmaz', async () => {
    const { loadWriter, pin } = await start({ status: { canPin: false } });
    expect(lines()).toEqual([LABEL, INTRO, MANUAL]);
    expect(nodes('button')).toHaveLength(0);
    expect(loadWriter).not.toHaveBeenCalled();
    expect(pin).not.toHaveBeenCalled();
  });

  it('durum sorulamazsa da tarif vardır', async () => {
    await start({ status: () => Promise.reject(new Error('eklenti yok')) });
    expect(lines()).toEqual([LABEL, INTRO, MANUAL]);
  });

  it('widget varken düğmenin ya da tarifin üstünde yazar; ikinci kez eklenebilir', async () => {
    const { pin } = await start({ status: { count: 1 } });
    expect(lines()).toEqual([LABEL, INTRO, ADDED, ADD]);
    await tap();
    expect(pin).toHaveBeenCalledTimes(1);
    unmount();
    await start({ status: { count: 2, canPin: false } });
    expect(lines()).toEqual([LABEL, INTRO, ADDED, MANUAL]);
  });

  it('iş sürerken durum satırı hazırlandığını söyler; ikinci dokunuş yok sayılır', async () => {
    let finish = () => {};
    const { write, pin, loadWriter } = await start({ write: () => new Promise<void>((resolve) => (finish = resolve)) });
    // İkinci dokunuş ekran yeniden çizilmeden gelir, üçüncüsü çizildikten sonra.
    await act(async () => {
      button()?.dispatch('click');
      button()?.dispatch('click');
    });
    await tap();
    expect(statusLine().textContent).toBe(WORKING);
    // disabled yazılmaz: odak düğmede kalır.
    expect([button()?.attributes.get('aria-disabled'), button()?.attributes.has('disabled')]).toEqual(['true', false]);
    expect(pin).not.toHaveBeenCalled();
    await act(async () => finish());
    expect([loadWriter, write, pin].map((call) => call.mock.calls.length)).toEqual([1, 1, 1]);
    expect(button()?.attributes.has('aria-disabled')).toBe(false);
  });

  it('soru açılınca onaylaması istenir; eklendiği söylenmez', async () => {
    await start();
    await tap();
    expect(lines()).toEqual([LABEL, INTRO, ADD, ASKED]);
    expect(statusLine().attributes.get('class')).toContain('text-ink');
  });

  it('özet yazılamazsa hata yazar ve soru açılmaz; yeniden denenebilir', async () => {
    const write = vi.fn<WidgetWriter['write']>().mockRejectedValueOnce(new Error('yer yok')).mockResolvedValue();
    const { pin } = await start({ write });
    await tap();
    expect(lines()).toEqual([LABEL, INTRO, ADD, FAILED]);
    expect(statusLine().attributes.get('class')).toContain('text-accent');
    expect(pin).not.toHaveBeenCalled();
    await tap();
    expect(pin).toHaveBeenCalledTimes(1);
    expect(statusLine().textContent).toBe(ASKED);
  });

  it('yazıcı yüklenemezse ya da soru açılamazsa da aynı hata yazar', async () => {
    const { pin } = await start({ loadWriter: () => Promise.reject(new Error('parça yok')) });
    await tap();
    expect(statusLine().textContent).toBe(FAILED);
    expect(pin).not.toHaveBeenCalled();
    unmount();
    await start({ pin: () => Promise.reject(Object.assign(new Error('açılamadı'), { code: 'widget-unavailable' })) });
    await tap();
    expect(statusLine().textContent).toBe(FAILED);
  });

  it('defter okunamadıysa düğme kapalıdır; nedeni defter bildiriminin sözüdür ve düğmenin açıklamasıdır', async () => {
    const { loadWriter, pin } = await start({ state: readyState(EMPTY_JOURNAL, 'load-failed') });
    expect(lines()).toEqual([LABEL, INTRO, UNREADABLE, 'Yeniden dene', ADD]);
    expect(button()?.attributes.has('disabled')).toBe(true);
    const reason = page.descendants().find((node) => node.attributes.get('id') === button()?.attributes.get('aria-describedby'));
    expect(reason?.textContent).toBe(UNREADABLE);
    await tap();
    expect(loadWriter).not.toHaveBeenCalled();
    expect(pin).not.toHaveBeenCalled();
  });

  it('okunabilen defterin bildirimi burada yinelenmez, düğme açıktır', async () => {
    for (const notice of ['from-previous', 'migration-blocked'] as const) {
      await start({ state: readyState(journal, notice) });
      expect(lines()).toEqual([LABEL, INTRO, ADD]);
      expect(button()?.attributes.has('disabled')).toBe(false);
      unmount();
    }
  });
});

describe('“Ana ekrana ekle”', () => {
  it('önce özeti yazar, sonra soruyu açar; özet o anki defter, seçili tema ve bugünle yazılır', async () => {
    const { calls, write } = await start({ prefs: { ...EMPTY_PREFS, appearance: { theme: 'system', textSize: 'normal', contrast: 'normal', motion: 'normal' } } });
    // Ekran açıkken gün değişti.
    vi.setSystemTime(new Date(2026, 11, 25, 0, 1));
    await tap();
    expect(calls).toEqual(['write', 'pin']);
    expect(write).toHaveBeenCalledExactlyOnceWith({ journal, theme: 'system', today: '2026-12-25' });
  });

  it('ekrana dönünce durum yeniden sorulur; sayı artmadıysa satır kalır, arttıysa kalkar', async () => {
    const { askStatus, setStatus } = await start({ status: { count: 1 } });
    await tap();
    expect(askStatus).toHaveBeenCalledTimes(1);
    await returnFromBackground(() => {});
    expect(askStatus).toHaveBeenCalledTimes(2);
    expect(lines()).toEqual([LABEL, INTRO, ADDED, ADD, ASKED]);
    await returnFromBackground(() => setStatus({ count: 2 }));
    expect(lines()).toEqual([LABEL, INTRO, ADDED, ADD]);
  });

  it('uygulamayı arkaya atmayan soru kapanınca da (pencere yeniden odaklanınca) durum sorulur', async () => {
    const { askStatus, setStatus } = await start();
    await tap();
    setStatus({ count: 1 });
    await act(async () => void window.dispatchEvent(new Event('focus')));
    expect(askStatus).toHaveBeenCalledTimes(2);
    expect(lines()).toEqual([LABEL, INTRO, ADDED, ADD]);
  });

  it('dönüşte durum sorulamazsa bilinen durum kalır', async () => {
    let fail = false;
    await start({ status: () => (fail ? Promise.reject(new Error('yok')) : Promise.resolve({ count: 1, canPin: true })) });
    await returnFromBackground(() => void (fail = true));
    expect(lines()).toEqual([LABEL, INTRO, ADDED, ADD]);
  });

  it('özet yazılırken ekrandan çıkılırsa soru başka ekranda açılmaz; dinleyici kalmaz', async () => {
    let finish = () => {};
    const { pin, askStatus } = await start({ write: () => new Promise<void>((resolve) => (finish = resolve)) });
    await tap();
    unmount();
    unmount = () => {};
    await act(async () => finish());
    expect(pin).not.toHaveBeenCalled();
    await returnFromBackground(() => {});
    window.dispatchEvent(new Event('focus'));
    expect(askStatus).toHaveBeenCalledTimes(1);
  });

  it('hiçbir cümle widget’ın eklendiğini ileri sürmez', () => {
    const { working, asked, failed, manual, intro, add } = strings.settings.homeScreen;
    for (const text of [working, asked, failed, manual, intro, add]) {
      expect(text).not.toMatch(/eklendi|ekledi/i);
    }
  });
});

describe('Ayarlar’daki yeri', () => {
  it('telefonda GÖRÜNÜM ile YARDIM arasındadır; durum satırı “Yedek al”ınkiyle aynı biçimdedir', async () => {
    await start({
      screen: (api) => {
        platform.api = api;
        return <SettingsScreen />;
      },
    });
    const labels = lines().filter((text) => ['YEDEK', 'GÖRÜNÜM', LABEL, 'YARDIM', 'SÜRÜM'].includes(text));
    expect(labels).toEqual(['YEDEK', 'GÖRÜNÜM', LABEL, 'YARDIM', 'SÜRÜM']);
    const live = nodes('p').filter((node) => node.attributes.get('role') === 'status');
    expect(live).toHaveLength(3);
    expect(new Set(live.map((node) => [...node.attributes].join())).size).toBe(1);
    expect(button()?.attributes.get('class')).toMatch(/\bmin-h-touch(?!-)/);
  });
});
