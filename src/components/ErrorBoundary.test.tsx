// Hata sınırları: gerçek react-dom istemcisi küçük bir DOM taklidiyle çalışır.
import { act, useEffect, useState } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi, type MockInstance } from 'vitest';
import { mount, page } from '../screens/dom.testHelper';
import { EMPTY_JOURNAL, addVisit, serializeJournal } from '../lib/journal/model';
import { CURRENT_FILE, createMemoryAdapter } from '../lib/journal/storage';
import { NavigationProvider, useNavigation } from '../lib/navigation';
import { PROVINCES_ROUTE, formatRoute } from '../lib/route';
import { strings } from '../strings';
import { ErrorBoundary, RootErrorBoundary, ScreenErrorBoundary } from './ErrorBoundary';

// Kurtarma yedeği: defter ve telefonun paylaşma yüzü sahte; files boşsa ve share yoksa test ortamının kendisi.
const phone = vi.hoisted(() => ({
  files: {} as Record<string, string>,
  share: null as null | (() => Promise<unknown>),
}));

vi.mock('../lib/backup/rescue', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../lib/backup/rescue')>()),
  rescueAdapter: () => createMemoryAdapter(phone.files),
}));
vi.mock('../lib/backup/exporter', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../lib/backup/exporter')>();
  return {
    ...actual,
    platformExporterDeps: () => {
      const { share } = phone;
      if (share === null) {
        return actual.platformExporterDeps();
      }
      return {
        native: true,
        now: () => 1,
        loadShare: async () => ({ share }),
        loadCacheFiles: async () => ({
          list: async () => [],
          write: async (path: string) => `file:///cache/${path}`,
          removeFolder: async () => {},
          removeFile: async () => {},
        }),
        download: () => {},
      };
    },
  };
});

const texts = strings.errorScreen;
let broken = true;
let mounts = 0;

function Child() {
  if (broken) {
    throw new Error('çizim hatası');
  }
  useEffect(() => {
    mounts += 1;
  }, []);
  return <p>sağlam içerik</p>;
}

const all = (name: string) => page.descendants().filter((node) => node.nodeName === name);
const text = () => page.body.textContent;
// Başlık, gövde paragrafıyla betimlenir; odaklanınca okunur, ayrıca uyarı duyurulmaz.
const expectDescribed = (body: string) => {
  const id = all('H1')[0].attributes.get('aria-describedby');
  expect(page.descendants().find((node) => id !== undefined && node.attributes.get('id') === id)?.textContent).toBe(body);
  expect(page.descendants().filter((node) => node.attributes.get('role') === 'alert')).toEqual([]);
};
const tap = (label: string) =>
  act(async () => void [...all('BUTTON'), ...all('A')].find((node) => node.textContent === label)?.dispatch('click'));

let unmount = () => {};
let consoleError: MockInstance;
beforeEach(() => {
  broken = true;
  mounts = 0;
  phone.files = {};
  phone.share = null;
  consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(() => {
  unmount();
  unmount = () => {};
  consoleError.mockRestore();
  Reflect.deleteProperty(navigator, 'clipboard');
});

describe('ErrorBoundary', () => {
  // Dışarıdaki düğme resetKey'i değiştirir.
  function Harness() {
    const [key, setKey] = useState(0);
    return (
      <>
        <button type="button" onClick={() => setKey((value) => value + 1)} />
        <ErrorBoundary resetKey={String(key)} fallback={() => <h1>kurtarma</h1>}>
          <Child />
        </ErrorBoundary>
      </>
    );
  }
  const change = () => tap('');

  it('hata durumundayken resetKey değişince çocuk yeniden çizilir', async () => {
    unmount = mount(<Harness />);
    expect(text()).toBe('kurtarma');
    broken = false;
    await change();
    expect(text()).toBe('sağlam içerik');
  });

  it('hata yokken resetKey değişimi çocuğu sökmez', async () => {
    broken = false;
    unmount = mount(<Harness />);
    await change();
    expect(text()).toBe('sağlam içerik');
    expect(mounts).toBe(1);
  });

  it('resetKey değişirken çıkan hata hemen silinmez', async () => {
    broken = false;
    unmount = mount(<Harness />);
    broken = true;
    await change();
    expect(text()).toBe('kurtarma');
  });
});

describe('ScreenErrorBoundary', () => {
  // Geçerli adres ve sınırın dışındaki bir gezinme düğmesi.
  function Probe() {
    const { route, navigate } = useNavigation();
    return (
      <button type="button" onClick={() => navigate(PROVINCES_ROUTE)}>
        {`rota ${formatRoute(route)}`}
      </button>
    );
  }
  const goProvinces = () => tap('rota #/');
  const show = () =>
    mount(
      <NavigationProvider>
        <Probe />
        <ScreenErrorBoundary>
          <Child />
        </ScreenErrorBoundary>
      </NavigationProvider>,
    );

  it('kurtarma içeriğini alt gezinmeyle çizer, odağı başlığa taşır; "Yeniden dene" çocuğu yeniden çizer', async () => {
    unmount = show();
    expect(all('H1').map((node) => node.textContent)).toEqual([texts.title]);
    expect(page.activeElement).toBe(all('H1')[0]);
    expectDescribed(texts.body);
    expect(all('NAV')).toHaveLength(1);
    expect(all('PRE')[0].textContent).toContain('çizim hatası');
    broken = false;
    await tap(texts.retry);
    expect(text()).toContain('sağlam içerik');
  });

  it('rota değişince sıfırlanır', async () => {
    unmount = show();
    broken = false;
    await goProvinces();
    expect(text()).toContain('sağlam içerik');
  });

  it('"Yakınımda\'ya dön" başka rotadan Yakınımda\'ya götürür', async () => {
    unmount = show();
    await goProvinces();
    expect(all('H1')[0].textContent).toBe(texts.title);
    broken = false;
    await tap(texts.goNearby);
    expect(text()).toContain('rota #/sağlam içerik');
  });

  it('Yakınımda\'dayken de "Yakınımda\'ya dön" ekranı yeniden çizer', async () => {
    unmount = show();
    broken = false;
    await tap(texts.goNearby);
    expect(text()).toContain('sağlam içerik');
  });

  it('Yakınımda\'dayken "Yakınımda\'ya dön" giriş eklemez, odağı ana bölgeye verir', async () => {
    unmount = mount(
      <NavigationProvider>
        <ScreenErrorBoundary>
          <main tabIndex={-1}>
            <Child />
          </main>
        </ScreenErrorBoundary>
      </NavigationProvider>,
    );
    const length = window.history.length;
    broken = false;
    await act(async () => {
      const button = all('BUTTON').find((node) => node.textContent === texts.goNearby);
      button?.focus();
      button?.dispatch('click');
    });
    expect(window.history.length).toBe(length);
    expect(page.activeElement).toBe(all('MAIN')[0]);
  });

  it('başka ekrandan "Yakınımda\'ya dön" yeni giriş açar: geri bozulan ekrana döner', async () => {
    unmount = show();
    await goProvinces();
    expect(all('H1')[0].textContent).toBe(texts.title);
    const length = window.history.length;
    broken = false;
    await tap(texts.goNearby);
    expect(window.history.length).toBe(length + 1);
    await act(async () => window.history.back());
    expect(window.location.hash).toBe(formatRoute(PROVINCES_ROUTE));
  });

  it('"Kopyala" hata ayrıntısını panoya yazar; pano yoksa bunu bildirir', async () => {
    const writeText = vi.fn<Clipboard['writeText']>(async () => {});
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } });
    unmount = show();
    await tap(texts.copy);
    expect(writeText).toHaveBeenCalledWith(all('PRE')[0].textContent);
    expect(text()).toContain(texts.copied);
    Reflect.deleteProperty(navigator, 'clipboard');
    await tap(texts.copy);
    expect(text()).toContain(texts.copyFailed);
  });
});

describe('RootErrorBoundary', () => {
  it.each([
    ['tanınmayan paylaşım reddi menüye verilemediğini yazar', 'Failed to find configured root', strings.share.menuFailed],
    ['menü kapatılınca yedeğin paylaşılmadığını yazar', 'Share canceled', texts.backupCancelled],
  ])('telefonda %s', async (_name, message, line) => {
    phone.files = { [CURRENT_FILE]: serializeJournal(addVisit(EMPTY_JOURNAL, 'yer', '23-harput-kalesi', '2026-10-01')) };
    phone.share = () => Promise.reject(new Error(message));
    unmount = mount(
      <RootErrorBoundary>
        <Child />
      </RootErrorBoundary>,
    );
    await tap(strings.settings.backup);
    await act(async () => {});
    expect(text()).toContain(line);
    expect(text()).not.toContain(strings.settings.backupFailed);
  });

  it('bağlam olmadan kurtarma ekranını çizer; yeniden başlatır ve yedek sonucunu bildirir', async () => {
    const reload = vi.fn();
    Object.assign(window.location, { reload });
    unmount = mount(
      <RootErrorBoundary>
        <Child />
      </RootErrorBoundary>,
    );
    expect(all('H1').map((node) => node.textContent)).toEqual([texts.appTitle]);
    expectDescribed(texts.appBody);
    expect(text()).toContain(texts.backupSavedOnly);
    await tap(texts.restart);
    expect(reload).toHaveBeenCalledTimes(1);
    // Testte telefon yoktur: bellekteki boş defter.
    await tap(strings.settings.backup);
    await act(async () => {});
    expect(text()).toContain(strings.settings.backupEmpty);
  });
});
