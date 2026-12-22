// Açılış bağlantısı: gerçek main.tsx taklit belgeyle bir kez çalışır. Denetleyicinin tek olduğu, görünümün ilk çizimden
// önce uygulandığı ve telefonun tercihi ile zemin renginin doğru yerden okunduğu burada görülür.
import { act, type ReactElement } from 'react';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { page } from './screens/dom.testHelper';
import type { App } from './App';
import { bindAppearance } from './lib/appearance';
import { createJournalStorage, createMemoryAdapter } from './lib/journal/storage';
import { PREFS_FILE } from './lib/prefs/controller';
import { SETTINGS_ROUTE, formatRoute } from './lib/route';
import { strings } from './strings';

type AppElement = ReactElement<Parameters<typeof App>[0]>;

// Dosyada koyu tema seçilidir; tanıtım görülmüştür (açılınca ekranı örtmesin).
const SAVED = JSON.stringify({ schemaVersion: 1, appearance: { theme: 'dark' }, introSeen: true });

// draws: main.tsx'in her çizimi; o andaki <html> teması ve çizilen ağaç. prefsReads: ayar dosyasının okunma sayısı.
const seen = vi.hoisted(() => ({ draws: [] as { theme: string | undefined; tree: unknown }[], prefsReads: 0 }));

vi.mock('react-dom/client', async (importOriginal) => {
  const original = await importOriginal<typeof import('react-dom/client')>();
  const createRoot: typeof original.createRoot = (...args) => {
    const root = original.createRoot(...args);
    return {
      unmount: () => root.unmount(),
      render: (tree) => {
        seen.draws.push({ theme: page.documentElement.attributes.get('data-theme'), tree });
        root.render(tree);
      },
    };
  };
  return { ...original, createRoot };
});

vi.mock('@capacitor/core', async (importOriginal) => {
  const original = await importOriginal<typeof import('@capacitor/core')>();
  return {
    ...original,
    Capacitor: { ...original.Capacitor, isNativePlatform: () => true },
    SystemBars: { setStyle: async () => {} },
  };
});

vi.mock('@capacitor/app', () => ({ App: { addListener: async () => ({ remove: async () => {} }) } }));

// Telefonun dosyaları yerine bellek; bütün denetleyiciler aynı dosyayı görür.
vi.mock('./lib/journal/capacitorStorage', () => {
  const memory = createMemoryAdapter({ [PREFS_FILE]: SAVED });
  return {
    createPlatformJournalStorage: () => createJournalStorage(createMemoryAdapter()),
    createCapacitorAdapter: () => ({
      ...memory,
      readText: (name: string) => {
        seen.prefsReads += name === PREFS_FILE ? 1 : 0;
        return memory.readText(name);
      },
    }),
  };
});

// Gerçek işlev çalışır; yalnızca çağrıları izlenir.
vi.mock('./lib/appearance', { spy: true });

const themeColor = { content: '' };
// bindAppearance'a verilen denetleyiciler (izlenen çağrılar testler arasında silindiği için açılışta alınır).
let bound: unknown[] = [];

// Telefon koyu temadadır: yalnızca bu sorgu eşleşir.
const matchMedia = (query: string) => ({
  matches: query === '(prefers-color-scheme: dark)',
  addEventListener: () => {},
  removeEventListener: () => {},
});

beforeAll(async () => {
  const container = page.body.appendChild(page.createElement('div'));
  Object.assign(page, { getElementById: (id: string) => (id === 'root' ? container : null) });
  Object.assign(page.documentElement, {
    querySelector: (selector: string) =>
      selector === 'meta[name="theme-color"]'
        ? { setAttribute: (name: string, value: string) => void Object.assign(themeColor, { [name]: value }) }
        : null,
  });
  Object.assign(window, { matchMedia });
  window.location.hash = formatRoute(SETTINGS_ROUTE);
  vi.stubGlobal('getComputedStyle', (element: unknown) => ({
    getPropertyValue: (name: string) => (element === page.documentElement ? `değer(${name})` : ''),
  }));
  await act(async () => {
    await import('./main');
    await vi.waitFor(() => expect(seen.draws).not.toHaveLength(0));
  });
  bound = vi.mocked(bindAppearance).mock.calls.map(([controller]) => controller);
});

describe('main.tsx', () => {
  it('ekranlara ve görünüme aynı denetleyiciyi verir; ayar dosyası bir kez okunur', () => {
    expect(bound).toHaveLength(1);
    expect(seen.draws).toHaveLength(1);
    const app = (seen.draws[0].tree as ReactElement<{ children: AppElement }>).props.children;
    expect(app.props.prefsController).toBeDefined();
    expect(app.props.prefsController).toBe(bound[0]);
    expect(seen.prefsReads).toBe(1);
  });

  it('dosyada koyu tema varken ilk çizim koyu temayla yapılır', () => {
    expect(seen.draws[0].theme).toBe('dark');
  });

  it('tarayıcı zemin rengini --color-paper değişkeninden alır', () => {
    expect(themeColor.content).toBe('değer(--color-paper)');
  });

  it('"Telefonla aynı" seçilince telefonun koyu tema tercihi uygulanır', async () => {
    const { themes } = strings.settings.appearance;
    const tap = (text: string) =>
      act(async () => void page.descendants().find((node) => node.nodeName === 'BUTTON' && node.textContent === text)?.dispatch('click'));
    const theme = () => page.documentElement.attributes.get('data-theme');
    await tap(themes.light);
    expect(theme()).toBeUndefined();
    await tap(themes.system);
    expect(theme()).toBe('dark');
  });
});
