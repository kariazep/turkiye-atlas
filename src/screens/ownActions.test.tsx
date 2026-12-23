// Kendi yerinle yapılanlar: işaretleme, istek, puan, not, geri al, liste; rotadaki durağı; giriş yerlerinden form.
// Gerçek react-dom istemcisi küçük bir DOM taklidiyle çalışır.
import { act } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FakeNode, browserBack, enterAddress, mount, page } from './dom.testHelper';
import { MarkSheetProvider } from '../components/MarkSheet';
import { UndoBar } from '../components/UndoBar';
import { atlasByPlate } from '../data/atlas/index.ts';
import { atlasFor } from '../data/atlas/merged';
import { stopIndex } from '../data/atlas/stops';
import { provinces } from '../data/provinces';
import { createJournalController, readyState, type JournalNotice } from '../lib/journal/controller';
import { EMPTY_JOURNAL, parseJournalFile, tripByDate, type Journal } from '../lib/journal/model';
import { JournalProvider } from '../lib/journal/react';
import { SAMPLE_JOURNAL } from '../lib/journal/sampleJournal.testHelper';
import { CURRENT_FILE, createJournalStorage, createMemoryAdapter } from '../lib/journal/storage';
import { NavigationProvider, useNavigation } from '../lib/navigation';
import { OwnDraftProvider } from '../lib/ownDrafts';
import { PREFS_FILE, createPrefsController } from '../lib/prefs/controller';
import { PrefsProvider } from '../lib/prefs/react';
import type { SavedRoute } from '../lib/prefs/savedRoute';
import { SearchProvider } from '../lib/searchState';
import { strings } from '../strings';
import { ItineraryScreen } from './ItineraryScreen';
import { JournalScreen } from './JournalScreen';
import { ListScreen } from './ListScreen';
import { OwnPlaceScreen } from './OwnPlaceScreen';
import { ProvinceScreen } from './ProvinceScreen';
import { RecordScreen } from './RecordScreen';
import { SearchScreen } from './SearchScreen';

vi.mock('../data/districts', () => ({ loadDistricts: () => Promise.resolve(null), peekDistricts: () => null }));

const { itinerary: text, mark, ownPlace } = strings;
const [OWN, HARPUT, HAZAR, KEBAN] = ['yer:kmja3kb12', 'yer:23-harput-kalesi', 'yer:23-hazar-golu', 'yer:23-keban-baraji'];
const OWN_HASH = '#/il/23/yer/kmja3kb12';
const own = { [OWN]: { name: 'Dedemin bağı', province: 23, district: 'Sivrice', lat: 38.44512, lon: 39.3124 } } as const;
const LIST = 'lmja3k9z0';
const TRIP = 'gmja3k2x1';

let cleanup: (() => void)[] = [];
beforeEach(() => {
  vi.useFakeTimers({ now: new Date(2026, 11, 23, 12) });
});
afterEach(() => {
  cleanup.forEach((run) => run());
  cleanup = [];
  vi.useRealTimers();
});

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
    default:
      return <JournalScreen />;
  }
}

async function open(hash: string, { journal = { ...EMPTY_JOURNAL, own }, notice, route }: { journal?: Journal; notice?: JournalNotice; route?: SavedRoute } = {}) {
  const prefsFile = createMemoryAdapter({ [PREFS_FILE]: JSON.stringify({ schemaVersion: 1, introSeen: true, route }) });
  const prefs = createPrefsController(prefsFile);
  await prefs.load();
  const files = createMemoryAdapter();
  const controller = createJournalController({ storage: createJournalStorage(files), initialState: readyState(journal, notice) });
  const unmount = mount(
    <JournalProvider controller={controller}>
      <PrefsProvider controller={prefs}>
        <SearchProvider>
          <OwnDraftProvider>
            <NavigationProvider>
              <MarkSheetProvider>
                <Current />
                <UndoBar />
              </MarkSheetProvider>
            </NavigationProvider>
          </OwnDraftProvider>
        </SearchProvider>
      </PrefsProvider>
    </JournalProvider>,
    hash,
  );
  cleanup.push(unmount, controller.dispose);
  return {
    unmount,
    controller,
    journal: () => controller.getState().journal,
    onDisk: () => parseJournalFile(files.files.get(CURRENT_FILE) ?? '').journal,
    prefsText: () => prefsFile.files.get(PREFS_FILE),
    saved: () => (JSON.parse(prefsFile.files.get(PREFS_FILE) ?? '{}') as { route?: SavedRoute }).route,
  };
}

const wait = (ms: number) => act(async () => void (await vi.advanceTimersByTimeAsync(ms)));
const all = (tag: string) => page.descendants().filter((node) => node.nodeName === tag.toUpperCase());
const shown = () => page.textContent;
const nameOf = (node: FakeNode) => node.attributes.get('aria-label') ?? node.textContent;
const target = (name: string) => page.descendants().filter((node) => /^(BUTTON|A)$/.test(node.nodeName) && nameOf(node) === name).at(-1);
async function tap(name: string) {
  await wait(500);
  const found = target(name);
  expect(found, name).toBeDefined();
  await act(async () => {
    found?.focus();
    found?.dispatch('click');
  });
  await wait(500);
}
async function choose(option: string) {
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
async function write(tag: 'input' | 'textarea', value: string, node = all(tag).at(-1)) {
  await act(async () => {
    Object.assign(node ?? {}, { value });
    node?.dispatch('input');
  });
}
const values = () => Object.fromEntries(all('label').map((label) => {
  const field = page.descendants().find((node) => node.attributes.get('id') === label.attributes.get('for')) as (FakeNode & { value?: string }) | undefined;
  const chosen = field?.options.find((option) => (option as FakeNode & { selected: boolean }).selected)?.textContent;
  return [label.textContent, chosen ?? field?.value ?? ''];
}));

describe('işaretleme', () => {
  it('“Gittim” formu açar: puan ve not yazılır, ziyaret diskte durur; “Geri al” yalnızca onu siler', async () => {
    const { journal, onDisk } = await open(OWN_HASH, { journal: { ...EMPTY_JOURNAL, own, trips: { [TRIP]: { name: 'Aralık', start: '2026-12-20', end: '2026-12-25' } } } });
    await tap(mark.word.yer);
    expect(page.querySelector('dialog')?.textContent).toContain('Dedemin bağı');
    await act(async () => void all('button').find((node) => /4/.test(nameOf(node)) && page.querySelector('dialog')?.contains(node))?.dispatch('click'));
    await write('textarea', 'Üzüm bol.');
    await tap(mark.done);
    expect(journal().entries[OWN].visits).toEqual([{ date: '2026-12-23', rating: 4, note: 'Üzüm bol.' }]);
    expect(onDisk()).toEqual(journal());
    // Gezisi tarihten gelir.
    expect(tripByDate(journal(), '2026-12-23')).toBe(TRIP);
    expect(shown()).toContain('23.12.2026');
  });

  it('istek eklenir, kaldırılır ve geri alınır', async () => {
    const { journal } = await open(OWN_HASH);
    await tap(mark.wish.yer);
    expect(journal().entries[OWN]).toEqual({ wish: '2026-12-23' });
    await tap(strings.undo.action);
    expect(journal().entries[OWN]).toBeUndefined();
    expect(journal().own).toEqual(own);
  });

  it('liste satırının dairesinden de işaretlenir', async () => {
    const { journal } = await open('#/il/23');
    await tap(mark.markLabel('Dedemin bağı'));
    await tap(mark.word.yer);
    await tap(mark.done);
    expect(journal().entries[OWN].visits).toEqual([{ date: '2026-12-23' }]);
  });

  it('kayıt sayfasından listeye eklenir; listede görünür', async () => {
    const { journal } = await open(OWN_HASH, { journal: { ...EMPTY_JOURNAL, own, lists: { [LIST]: { name: 'Bağlar', color: 'pine' } } } });
    await tap(strings.lists.addToList);
    await act(async () => void all('button').find((node) => node.textContent.includes('Bağlar'))?.dispatch('click', true, 0));
    expect(journal().lists?.[LIST].items).toEqual([OWN]);
    await enterAddress(`#/liste/${LIST}`);
    expect(shown()).toContain('Dedemin bağı');
  });

  it('damgaya bir yer kalan ilde kendi yerini işaretlemek kutlama açmaz; atlasın yeri açar', async () => {
    const malatya: Journal = { ...SAMPLE_JOURNAL, own: { [OWN]: { name: 'Kayısı bahçesi', province: 44 } } };
    const { journal } = await open('#/il/44/yer/kmja3kb12', { journal: malatya });
    await tap(mark.word.yer);
    await tap(mark.done);
    expect(journal().entries[OWN].visits).toHaveLength(1);
    expect(shown()).not.toContain('Malatya tamam');
    const next = atlasByPlate[44].places.find(({ id }) => !journal().entries[`yer:${id}`]);
    await enterAddress(`#/il/44/yer/${next?.id}`);
    await tap(mark.word.yer);
    await tap(mark.done);
    expect(shown()).toContain('Malatya tamam');
  });
});

describe('rotadaki kendi yerin', () => {
  const wished = (...keys: string[]): Journal['entries'] => Object.fromEntries(keys.map((key) => [key, { wish: '2026-12-01' }]));
  const journal: Journal = { ...EMPTY_JOURNAL, own, entries: { ...wished(OWN, KEBAN, HAZAR), [HARPUT]: { visits: [{}] } } };
  const route: SavedRoute = { stops: [HARPUT, OWN, HAZAR] };
  const nameOfStop = (key: string) => stopIndex(atlasFor(journal)).get(key)?.name ?? key;

  it('her rota işleminden sonra durur: ekle, çıkar, taşı, sırala, başlangıç, gidilenleri çıkar', async () => {
    const { saved } = await open('#/rotam', { journal, route });
    expect(shown()).toContain('3 DURAK');
    const holds = (step: string) => expect(saved()?.stops, step).toContain(OWN);
    await tap(text.addStops);
    await tap(text.addLabel(nameOfStop(KEBAN)));
    holds('ekle');
    expect(saved()?.stops).toHaveLength(4);
    await tap(text.removeLabel(nameOfStop(HAZAR)));
    holds('çıkar');
    await tap(text.close);
    await choose(text.starts.first);
    holds('başlangıç');
    await tap(text.sort);
    holds('sırala');
    const [first] = saved()?.stops ?? [];
    await tap(text.moveDown(nameOfStop(first)));
    expect(saved()).toMatchObject({ manual: true, start: 'first' });
    holds('taşı');
    await tap(text.removeVisited);
    expect([...(saved()?.stops ?? [])].sort()).toEqual([KEBAN, OWN].sort());
  });

  it('defter okunamadıysa rota okunur, değiştiren hiçbir düğme yoktur ve ayar dosyası değişmez; defter düzelince duraklar yerindedir', async () => {
    const broken = await open('#/rotam', { journal: EMPTY_JOURNAL, notice: 'load-failed', route: { ...route, manual: true } });
    const before = broken.prefsText();
    expect(shown()).toContain(strings.journal.notices['load-failed']);
    // Atlasın iki durağı görünür, kendi yerin bilinmez.
    expect(shown()).toContain('2 DURAK');
    const buttons = all('main')[0].descendants().filter(({ nodeName }) => nodeName === 'BUTTON').map(nameOf);
    expect(buttons.filter((name) => name !== strings.viewToggle.list && name !== strings.viewToggle.map && !name.startsWith('Geri'))).toEqual([]);
    expect(all('select')).toEqual([]);
    await tap(strings.viewToggle.map);
    expect(target(text.addStops)).toBeUndefined();
    await wait(1000);
    expect(broken.prefsText()).toBe(before);
    broken.unmount();
    cleanup.shift();

    const fixed = await open('#/rotam', { journal, route: broken.saved() });
    expect(shown()).toContain('3 DURAK');
    expect(fixed.saved()?.stops).toEqual(route.stops);
  });

  it('okunamayan defterde yalnızca kendi yerlerinden kurulu rota “boş” denmez', async () => {
    await open('#/rotam', { journal: EMPTY_JOURNAL, notice: 'load-failed', route: { stops: [OWN] } });
    expect(shown()).not.toContain(text.empty);
  });

  it('kaydetme kapalıyken (geçiş kopyası yazılamadı) kendi yerlerin bilinir: Rotam değiştirilebilir ve durak durur', async () => {
    const { saved } = await open('#/rotam', { journal, notice: 'migration-blocked', route });
    await tap(text.sort);
    expect(saved()?.stops).toContain(OWN);
  });
});

describe('giriş yerleri', () => {
  it('Ara: aranan metin ada, seçili il ile taşınır', async () => {
    await open('#/ara');
    await write('input', '  Dedemin eski bahçesi ');
    await wait(500);
    await tap(ownPlace.addFromSearch);
    expect(window.location.hash).toBe('#/yerim/yeni');
    expect(values()).toMatchObject({ [ownPlace.name]: 'Dedemin eski bahçesi', [ownPlace.province]: ownPlace.notChosen });
    await browserBack('#/ara');
    await tap(strings.search.filtersLabel);
    await choose('Elazığ');
    await tap(strings.search.emptyTitle);
    await tap(ownPlace.addFromSearch);
    expect(values()).toMatchObject({ [ownPlace.name]: 'Dedemin eski bahçesi', [ownPlace.province]: 'Elazığ' });
  });

  it('Ara: 80 harften uzun metin adın sınırına kısalır', async () => {
    await open('#/ara');
    await write('input', 'x'.repeat(120));
    await wait(500);
    await tap(ownPlace.addFromSearch);
    expect(values()[ownPlace.name]).toBe('x'.repeat(80));
  });

  it('il sayfası: Gezilecek ve Mekânlar’ın sonunda, il ve tür dolu; öteki bölümlerde yoktur', async () => {
    await open('#/il/44');
    const pressed = () => all('button').filter((node) => node.attributes.get('aria-pressed') === 'true').map(({ textContent }) => textContent);
    await tap(ownPlace.add);
    expect([values()[ownPlace.province], pressed()]).toEqual(['Malatya', [ownPlace.types.yer]]);
    await enterAddress('#/il/44/mekanlar');
    await tap(ownPlace.add);
    expect([values()[ownPlace.province], pressed()]).toEqual(['Malatya', [ownPlace.types.mekan]]);
    await enterAddress('#/il/44/lezzetler');
    expect(target(ownPlace.add)).toBeUndefined();
  });

  it('“Kendi yerlerin”: boşken kendi metni ve bağlantı; önceki girişin değerleri taşınmaz', async () => {
    await open('#/il/44', { journal: EMPTY_JOURNAL });
    await tap(ownPlace.add);
    await enterAddress('#/liste/kendi-yerlerin');
    expect(shown()).toContain('Atlasta olmayan bir yeri kendin ekleyebilirsin.');
    await tap(ownPlace.add);
    expect(values()).toMatchObject({ [ownPlace.name]: '', [ownPlace.province]: ownPlace.notChosen });
  });

  it.each(['load-failed', 'migration-blocked'] as const)('kaydetme kapalıyken (%s) hiçbirinde bağlantı yoktur', async (notice) => {
    await open('#/il/44', { notice });
    expect(target(ownPlace.add)).toBeUndefined();
    await enterAddress('#/liste/kendi-yerlerin');
    expect(target(ownPlace.add)).toBeUndefined();
    await enterAddress('#/ara');
    await write('input', 'qqqq');
    await wait(500);
    expect(shown()).toContain(strings.search.emptyTitle);
    expect(target(ownPlace.addFromSearch)).toBeUndefined();
  });

  it('kendi yerinin sayfasındaki “Düzenle” formunu açar', async () => {
    await open(OWN_HASH);
    await tap(ownPlace.edit);
    expect(window.location.hash).toBe('#/yerim/yer/kmja3kb12');
  });
});
