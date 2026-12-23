// Uçtan uca ekran testlerinin ortak düzeneği: birkaç ekran, bellekteki defter ve ayar dosyası, dokunma ve yazma. Gerçek
// react-dom istemcisi küçük bir DOM taklidiyle çalışır. Kullanan test dosyası ilçe çizimlerini kendisi taklit eder.
import { act, type ReactNode } from 'react';
import { afterEach, beforeEach, expect, vi } from 'vitest';
import { FakeNode, mount, page } from './dom.testHelper';
import { MarkSheetProvider } from '../components/MarkSheet';
import { UndoBar } from '../components/UndoBar';
import { provinces } from '../data/provinces';
import { createJournalController, readyState, type JournalNotice } from '../lib/journal/controller';
import { EMPTY_JOURNAL, parseJournalFile, type Journal } from '../lib/journal/model';
import { ImportProvider, createImportStore } from '../lib/importState';
import { JournalProvider } from '../lib/journal/react';
import { CURRENT_FILE, createJournalStorage, createMemoryAdapter } from '../lib/journal/storage';
import { JournalViewProvider } from '../lib/journalViewState';
import { NavigationProvider, useNavigation } from '../lib/navigation';
import { OwnDraftProvider, createOwnDraftStore } from '../lib/ownDrafts';
import { PREFS_FILE, createPrefsController } from '../lib/prefs/controller';
import { PrefsProvider } from '../lib/prefs/react';
import type { SavedRoute } from '../lib/prefs/savedRoute';
import { SearchProvider } from '../lib/searchState';
import { ExportScreen } from './ExportScreen';
import { ImportScreen } from './ImportScreen';
import { ItineraryScreen } from './ItineraryScreen';
import { JournalScreen } from './JournalScreen';
import { ListScreen } from './ListScreen';
import { OwnPlaceScreen } from './OwnPlaceScreen';
import { ProvinceScreen } from './ProvinceScreen';
import { RecordScreen } from './RecordScreen';
import { SearchScreen } from './SearchScreen';
import { SettingsScreen } from './SettingsScreen';
import { TripRouteScreen } from './TripRouteScreen';
import { TripScreen } from './TripScreen';
import { TripsScreen } from './TripsScreen';
import { YearScreen } from './YearScreen';

let cleanup: (() => void)[] = [];

// Saat 23.12.2026 12.00'dır; açılan uygulamalar test bitince kapanır.
export function manageApps() {
  beforeEach(() => {
    vi.useFakeTimers({ now: new Date(2026, 11, 23, 12) });
  });
  afterEach(() => {
    cleanup.forEach((run) => run());
    cleanup = [];
    vi.useRealTimers();
  });
}

function Current() {
  const { route } = useNavigation();
  switch (route.name) {
    case 'record':
      return <RecordScreen key={route.id} province={provinces[route.plate - 1]} type={route.type} id={route.id} />;
    case 'province':
      return <ProvinceScreen province={provinces[route.plate - 1]} section={route.section} />;
    case 'itinerary':
      return <ItineraryScreen />;
    case 'search':
      return <SearchScreen />;
    case 'list':
      return <ListScreen key={route.id} id={route.id} />;
    case 'ownNew':
      return <OwnPlaceScreen />;
    case 'ownEdit':
      return <OwnPlaceScreen key={route.id} target={{ type: route.type, id: route.id }} />;
    case 'trips':
      return <TripsScreen />;
    case 'trip':
      return <TripScreen key={route.id} id={route.id} />;
    case 'tripRoute':
      return <TripRouteScreen key={route.id} id={route.id} />;
    case 'year':
      return <YearScreen year={route.year} />;
    case 'settings':
      return <SettingsScreen />;
    case 'export':
      return <ExportScreen set={route.set} />;
    case 'import':
      return <ImportScreen />;
    default:
      return <JournalScreen />;
  }
}

interface World {
  journal?: Journal;
  notice?: JournalNotice;
  // Rotam.
  route?: SavedRoute;
  // Ekranları saran ek sağlayıcı (ör. bellekteki konum).
  around?: (app: ReactNode) => ReactNode;
}

// Uygulamayı verilen adreste, bellekteki dosyalarla açar.
export async function openApp(hash: string, { journal = EMPTY_JOURNAL, notice, route, around = (app) => app }: World = {}) {
  const prefsFile = createMemoryAdapter({ [PREFS_FILE]: JSON.stringify({ schemaVersion: 1, introSeen: true, route }) });
  const prefs = createPrefsController(prefsFile);
  await prefs.load();
  const files = createMemoryAdapter();
  const [imported, drafts] = [createImportStore(), createOwnDraftStore()];
  const controller = createJournalController({ storage: createJournalStorage(files), initialState: readyState(journal, notice) });
  const app = (
    <SearchProvider>
      <OwnDraftProvider store={drafts}>
        <ImportProvider store={imported}>
          <JournalViewProvider>
            <NavigationProvider>
              <MarkSheetProvider>
                <Current />
                <UndoBar />
              </MarkSheetProvider>
            </NavigationProvider>
          </JournalViewProvider>
        </ImportProvider>
      </OwnDraftProvider>
    </SearchProvider>
  );
  const unmount = mount(
    <JournalProvider controller={controller}>
      <PrefsProvider controller={prefs}>
        {around(app)}
      </PrefsProvider>
    </JournalProvider>,
    hash,
  );
  cleanup.push(unmount, controller.dispose);
  return {
    // Test bitmeden kapatır.
    close: () => {
      unmount();
      cleanup = cleanup.filter((run) => run !== unmount);
    },
    controller,
    imported,
    drafts,
    prefs,
    journal: () => controller.getState().journal,
    onDisk: () => parseJournalFile(files.files.get(CURRENT_FILE) ?? '').journal,
    prefsText: () => prefsFile.files.get(PREFS_FILE),
    saved: () => (JSON.parse(prefsFile.files.get(PREFS_FILE) ?? '{}') as { route?: SavedRoute }).route,
  };
}

export const wait = (ms: number) => act(async () => void (await vi.advanceTimersByTimeAsync(ms)));
export const all = (tag: string) => page.descendants().filter((node) => node.nodeName === tag.toUpperCase());
export const shown = () => page.textContent;
export const nameOf = (node: FakeNode) => node.attributes.get('aria-label') ?? node.textContent;
export const target = (name: string) => page.descendants().filter((node) => /^(BUTTON|A)$/.test(node.nodeName) && nameOf(node) === name).at(-1);
export async function tap(name: string) {
  await wait(500);
  const found = target(name);
  expect(found, name).toBeDefined();
  await act(async () => {
    found?.focus();
    found?.dispatch('click');
  });
  await wait(500);
}
export async function choose(option: string) {
  const select = all('select').find((node) => node.options.some((item) => item.textContent === option));
  const found = select?.options.find((item) => item.textContent === option) as (FakeNode & { value: string }) | undefined;
  expect(found, option).toBeDefined();
  await act(async () => {
    Object.assign(select ?? {}, { value: found?.value });
    Object.assign(found ?? {}, { selected: true });
    select?.dispatch('change');
  });
  await wait(500);
}
export async function write(tag: 'input' | 'textarea', value: string, node = all(tag).at(-1)) {
  await act(async () => {
    Object.assign(node ?? {}, { value });
    node?.dispatch('input');
  });
}
export const values = () => Object.fromEntries(all('label').map((label) => {
  const field = page.descendants().find((node) => node.attributes.get('id') === label.attributes.get('for')) as (FakeNode & { value?: string }) | undefined;
  const chosen = field?.options.find((option) => (option as FakeNode & { selected: boolean }).selected)?.textContent;
  return [label.textContent, chosen ?? field?.value ?? ''];
}));
