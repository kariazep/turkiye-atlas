// Kendi yerin formu ve sayfası: alanlar, konum, taslak, kaydetme, düzenleme, silme, geçmişteki eski adresler ve odak.
// Gerçek react-dom istemcisi küçük bir DOM taklidiyle, konum sahte bir kaynakla çalışır.
import { act } from 'react';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { FakeNode, enterAddress, mount, page } from './dom.testHelper';
import { App } from '../App';
import { MarkSheetProvider } from '../components/MarkSheet';
import { loadDistricts } from '../data/districts';
import { provinces } from '../data/provinces';
import { LOADING_STATE, createJournalController, readyState, type JournalNotice, type JournalState } from '../lib/journal/controller';
import { EMPTY_JOURNAL, MAX_OWN_PLACES, parseJournalFile, type Journal } from '../lib/journal/model';
import { JournalProvider } from '../lib/journal/react';
import { CURRENT_FILE, createJournalStorage, createMemoryAdapter } from '../lib/journal/storage';
import { IDLE_STATE, createLocationController, type LocationState } from '../lib/location/controller';
import { LocationProvider } from '../lib/location/react';
import { LocationSourceError, type Fix, type LocationErrorKind } from '../lib/location/source';
import { NavigationProvider, useNavigation } from '../lib/navigation';
import { NEW_PLACE, OwnDraftProvider, createOwnDraftStore, type OwnDraftStore } from '../lib/ownDrafts';
import { EMPTY_PREFS } from '../lib/prefs/prefs';
import { PrefsProvider } from '../lib/prefs/react';
import { strings } from '../strings';
import { ItineraryScreen } from './ItineraryScreen';
import { JournalScreen } from './JournalScreen';
import { OwnPlaceScreen } from './OwnPlaceScreen';
import { ProvinceScreen } from './ProvinceScreen';
import { RecordScreen } from './RecordScreen';

const districtFiles = vi.hoisted(() => ({ broken: false }));
vi.mock('../data/districts', async (importOriginal) => {
  const real = await importOriginal<typeof import('../data/districts')>();
  return {
    ...real,
    loadDistricts: (plate: number) => (districtFiles.broken ? Promise.resolve(null) : real.loadDistricts(plate)),
    peekDistricts: (plate: number) => (districtFiles.broken ? null : real.peekDistricts(plate)),
  };
});

const text = strings.ownPlace;
const NOW = new Date(2026, 11, 23, 12);
// Tasarımın örnek noktası; gerçek bir evin ya da iş yerinin değildir.
const FIX: Fix = { lat: 38.4451234, lon: 39.3123987, accuracy: 12.4 };
const FIELD = '38.44512, 39.31240';
const HOUR_AGO: LocationState = {
  ...IDLE_STATE,
  status: 'ready',
  position: { lat: 41, lon: 29, accuracy: 10, at: NOW.getTime() - 3_600_000 },
};

const [A, B] = ['yer:kmja3kb12', 'yer:kmja3kb13'];
const A_RECORD = '#/il/23/yer/kmja3kb12';
const A_EDIT = '#/yerim/yer/kmja3kb12';
const B_EDIT = '#/yerim/yer/kmja3kb13';
const NEW = '#/yerim/yeni';
const withOwn: Journal = {
  ...EMPTY_JOURNAL,
  lists: { lmja3k9z0: { name: 'Liste', color: 'navy', items: [A, 'yer:23-harput-kalesi'] } },
  trips: { gmja3k2x1: { name: 'Gezi', route: { stops: [A] } } },
  own: { [A]: { name: 'Dedemin bağı', province: 23, district: 'Sivrice', kind: 'doga', note: 'Anahtar komşuda.' }, [B]: { name: 'Kayısı bahçesi', province: 44 } },
  entries: { [A]: { visits: [{ date: '2026-09-05', rating: 5 }, {}] }, 'yer:23-harput-kalesi': { visits: [{}] } },
};

let cleanup: (() => void)[] = [];

function Current() {
  const { route } = useNavigation();
  switch (route.name) {
    case 'ownNew':
      return <OwnPlaceScreen key="new" />;
    case 'ownEdit':
      return <OwnPlaceScreen key={`${route.type}/${route.id}`} target={{ type: route.type, id: route.id }} />;
    case 'record':
      return <RecordScreen key={`${route.type}/${route.id}`} province={provinces[route.plate - 1]} type={route.type} id={route.id} />;
    case 'province':
      return <ProvinceScreen province={provinces[route.plate - 1]} section={route.section} />;
    case 'itinerary':
      return <ItineraryScreen />;
    default:
      return <JournalScreen />;
  }
}

interface World {
  journal?: Journal;
  state?: JournalState;
  notice?: JournalNotice;
  location?: LocationState;
  drafts?: OwnDraftStore;
}

function open(hash: string, { journal = EMPTY_JOURNAL, notice, state = readyState(journal, notice), location = IDLE_STATE, drafts = createOwnDraftStore() }: World = {}) {
  const pending: { resolve: (fix: Fix) => void; reject: (error: Error) => void }[] = [];
  const locationController = createLocationController({
    source: { check: () => new Promise(() => {}), locate: () => new Promise((resolve, reject) => pending.push({ resolve, reject })) },
    initialState: location,
  });
  const memory = createMemoryAdapter();
  const controller = createJournalController({ storage: createJournalStorage(memory), initialState: state });
  const unmount = mount(
    <JournalProvider controller={controller}>
      <PrefsProvider initialPrefs={{ ...EMPTY_PREFS, route: { stops: [A, 'yer:23-harput-kalesi'] } }}>
        <LocationProvider controller={locationController}>
          <OwnDraftProvider store={drafts}>
            <NavigationProvider>
              <MarkSheetProvider>
                <Current />
              </MarkSheetProvider>
            </NavigationProvider>
          </OwnDraftProvider>
        </LocationProvider>
      </PrefsProvider>
    </JournalProvider>,
    hash,
  );
  cleanup.push(unmount, controller.dispose, locationController.dispose);
  return {
    controller,
    drafts,
    journal: () => controller.getState().journal,
    own: () => controller.getState().journal.own ?? {},
    onDisk: () => memory.files.get(CURRENT_FILE) ?? '',
    requests: () => pending.length,
    settle: (outcome: Fix | LocationErrorKind) =>
      act(async () => {
        const next = pending.shift();
        if (typeof outcome === 'string') {
          next?.reject(new LocationSourceError(outcome));
        } else {
          next?.resolve(outcome);
        }
        await vi.advanceTimersByTimeAsync(0);
      }),
  };
}

// İlçe dosyaları gerçek modül yüklemesidir, sahte saatle ilerlemez: önceden yüklenir.
beforeAll(async () => {
  await Promise.all([23, 44].map(loadDistricts));
});
beforeEach(() => {
  districtFiles.broken = false;
  vi.useFakeTimers({ now: NOW });
});
afterEach(() => {
  cleanup.forEach((run) => run());
  cleanup = [];
  vi.useRealTimers();
});

// react-dom ilk çizimde textarea'nın metnini defaultValue'ya yazar.
type Field = FakeNode & { value?: string; defaultValue?: string };
const wait = (ms: number) => act(async () => void (await vi.advanceTimersByTimeAsync(ms)));
// Tarayıcının geri düğmesi: önceki girişin ne olduğu beklenmez, sonuca bakılır.
const goBack = () => act(async () => void window.history.back());
const all = (tag: string): Field[] => page.descendants().filter((node) => node.nodeName === tag.toUpperCase());
const shown = () => page.querySelector('main')?.textContent ?? '';
const hash = () => window.location.hash;
const focused = () => `${page.activeElement.nodeName} ${page.activeElement.textContent}`;
const target = (name: string) => page.descendants().find((node) => /^(BUTTON|A)$/.test(node.nodeName) && node.textContent === name);
const isDisabled = (name: string) => target(name)?.attributes.has('disabled');
const field = (label: string): Field | undefined => {
  const id = all('label').find((node) => node.textContent === label)?.attributes.get('for');
  return id === undefined ? undefined : page.descendants().find((node) => node.attributes.get('id') === id);
};

async function tap(name: string) {
  const found = target(name);
  expect(found, name).toBeDefined();
  await act(async () => {
    found?.focus();
    found?.dispatch('click');
  });
  await wait(350);
}
async function write(label: string, value: string) {
  const input = field(label);
  expect(input, label).toBeDefined();
  await act(async () => {
    Object.assign(input ?? {}, { value });
    input?.dispatch('input');
  });
}
async function choose(label: string, option: string) {
  const select = field(label);
  const found = select?.options.find((node) => node.textContent === option) as Field | undefined;
  expect(found, `${label}: ${option}`).toBeDefined();
  await act(async () => {
    Object.assign(select ?? {}, { value: found?.value });
    Object.assign(found ?? {}, { selected: true });
    select?.dispatch('change');
  });
  await wait(0);
}
const chosen = (label: string) => field(label)?.options.find((node) => (node as FakeNode & { selected: boolean }).selected)?.textContent;
const { point } = text;
// Metni okuyan canlı bölgeler; iç içe ikisi varsa ikisi de sayılır.
const liveRegions = (message: string) =>
  page
    .descendants()
    .filter((node) => (node.attributes.get('role') === 'status' || node.attributes.has('aria-live')) && node.textContent.includes(message));

describe('yeni yer', () => {
  it('ad ve ille kaydedilir, dosyaya başka alan yazılmaz; kaydın sayfası açılır, form geçmişte kalmaz', async () => {
    const { own, onDisk } = open('#/defterim');
    await enterAddress(NEW);
    expect([shown().includes('KENDİ YERİN'), all('h1')[0].textContent]).toEqual([true, 'Yeni yer']);
    expect(isDisabled('Kaydet')).toBe(true);
    await write('AD', '  Dedemin bağı ');
    expect(isDisabled('Kaydet')).toBe(true);
    await choose('İL', 'Elazığ');
    expect(isDisabled('Kaydet')).toBe(false);
    await tap('Kaydet');
    const [[key, place], ...rest] = Object.entries(own());
    expect([place, rest]).toStrictEqual([{ name: 'Dedemin bağı', province: 23 }, []]);
    expect(parseJournalFile(onDisk()).journal.own).toStrictEqual(own());
    expect(hash()).toBe(`#/il/23/yer/${key.slice(4)}`);
    expect(all('h1')[0].textContent).toBe('Dedemin bağı');
    expect(shown()).toContain('ELAZIĞ · GEZİLECEK');
    await goBack();
    expect(all('h1')[0].textContent).toBe('Defterim');
  });

  it('mekânda TÜR çizilmez ve yazılmaz; ilçe, not ve tür seçilince yazılır', async () => {
    const { own } = open(NEW);
    await write('AD', 'Köşedeki fırın');
    await choose('İL', 'Elazığ');
    await choose('İLÇE', 'Sivrice');
    await choose('TÜR', 'Kale');
    await write('NOT', 'Pazar kapalı');
    await tap('Mekân');
    expect(field('TÜR')).toBeUndefined();
    await tap('Kaydet');
    expect(Object.entries(own())).toStrictEqual([[expect.stringMatching(/^mekan:k/), { name: 'Köşedeki fırın', province: 23, district: 'Sivrice', note: 'Pazar kapalı' }]]);
    expect(hash()).toMatch(/^#\/il\/23\/mekan\/k/);
    expect(shown()).toContain('Pazar kapalı');
  });

  it('ilçeler ilin çizimindekilerdir; il seçilmeden pasiftir, il değişince boşalır', async () => {
    open(NEW);
    expect(field('İLÇE')?.attributes.has('disabled')).toBe(true);
    await choose('İL', 'Elazığ');
    const names = field('İLÇE')?.options.map((node) => node.textContent) ?? [];
    expect(names[0]).toBe('Seçilmedi');
    expect(names).toHaveLength(12);
    expect(names).toEqual(expect.arrayContaining(['Ağın', 'Palu', 'Sivrice']));
    await choose('İLÇE', 'Palu');
    await choose('İL', 'Malatya');
    expect(chosen('İLÇE')).toBe('Seçilmedi');
    expect(field('İLÇE')?.options.map((node) => node.textContent)).toContain('Arguvan');
  });

  it('ilçe dosyası okunamazsa ilçesiz kaydedilir; düzenlemede kayıtlı ilçe durur', async () => {
    districtFiles.broken = true;
    const { own } = open(NEW, { journal: withOwn });
    await write('AD', 'Bağ evi');
    await choose('İL', 'Elazığ');
    expect(field('İLÇE')?.attributes.has('disabled')).toBe(true);
    await tap('Kaydet');
    expect(Object.values(own())).toContainEqual({ name: 'Bağ evi', province: 23 });
    await enterAddress(A_EDIT);
    expect(chosen('İLÇE')).toBe('Sivrice');
    await write('NOT', '');
    await tap('Kaydet');
    expect(own()[A]).toStrictEqual({ name: 'Dedemin bağı', province: 23, district: 'Sivrice', kind: 'doga' });
  });

  it('aynı ildeki aynı adlı kayıt yazar, bağlantısı kayda gider; kaydetmeyi engellemez', async () => {
    const { own } = open(NEW);
    await write('AD', 'harput kalesi');
    expect(shown()).not.toContain(text.sameName);
    await choose('İL', 'Elazığ');
    expect(shown()).toContain(text.sameName);
    await tap('Harput Kalesi');
    expect(hash()).toBe('#/il/23/yer/23-harput-kalesi');
    await goBack();
    expect(field('AD')?.value).toBe('harput kalesi');
    await tap('Kaydet');
    expect(Object.values(own())).toHaveLength(1);
  });

  it('500 yerde “Kaydet” etkin değildir ve nedeni yazar', async () => {
    const own = Object.fromEntries(Array.from({ length: MAX_OWN_PLACES }, (_, index) => [`yer:kmja3k${100 + index}`, { name: 'Yer', province: 1 }]));
    open(NEW, { journal: { ...EMPTY_JOURNAL, own } });
    await write('AD', 'Yeni');
    await choose('İL', 'Elazığ');
    expect(shown()).toContain('En çok 500 yer eklenebilir.');
    expect(isDisabled('Kaydet')).toBe(true);
  });
});

describe('“Kaydet” kapalıyken nedeni', () => {
  const NAME = 'Yere bir ad yaz.';
  const VENUE_NAME = 'Mekâna bir ad yaz.';
  const PROVINCE = 'İlini seç.';
  const reasons = () => [NAME, VENUE_NAME, PROVINCE].filter((message) => shown().includes(message));
  const describedText = (label: string) => {
    const id = field(label)?.attributes.get('aria-describedby');
    return id === undefined ? undefined : page.descendants().find((node) => node.attributes.get('id') === id)?.textContent;
  };

  it('dokunulmamış form uyarısız açılır; ikisi de eksikse yalnızca ad, ad yazılınca il söylenir', async () => {
    open(NEW);
    expect([reasons(), isDisabled('Kaydet')]).toEqual([[], true]);
    await write('NOT', 'Not');
    expect(reasons()).toEqual([NAME]);
    expect([describedText('AD'), field('AD')?.attributes.get('aria-invalid'), describedText('İL')]).toEqual([NAME, 'true', undefined]);
    await tap('Mekân');
    expect(reasons()).toEqual([VENUE_NAME]);
    await write('AD', 'Bağ');
    expect(reasons()).toEqual([PROVINCE]);
    expect([describedText('İL'), field('İL')?.attributes.get('aria-invalid'), describedText('AD')]).toEqual([PROVINCE, 'true', undefined]);
    await choose('İL', 'Elazığ');
    expect([reasons(), isDisabled('Kaydet'), describedText('İL')]).toEqual([[], false, undefined]);
    await write('AD', '   ');
    expect(reasons()).toEqual([VENUE_NAME]);
  });

  it('nedenler yazılmadan önce de belgede olan canlı bölgelerdedir', async () => {
    open(NEW);
    const regions = page.descendants().filter((node) => node.attributes.get('role') === 'status' || node.attributes.has('aria-live'));
    await write('NOT', 'Not');
    expect(liveRegions(NAME)).toHaveLength(1);
    expect(regions).toContain(liveRegions(NAME)[0]);
    await write('AD', 'Bağ');
    expect(liveRegions(PROVINCE)).toHaveLength(1);
    expect(regions).toContain(liveRegions(PROVINCE)[0]);
  });

  it('yazılıp silinen ad ve seçilip bırakılan il söylenir; dolu açılan form uyarmaz', async () => {
    const drafts = createOwnDraftStore();
    open('#/defterim', { drafts });
    await enterAddress(NEW);
    await write('AD', 'B');
    await write('AD', '');
    expect([reasons(), drafts.getState().drafts]).toEqual([[NAME], {}]);
    await enterAddress('#/defterim');
    act(() => drafts.startNew({ name: 'Aranan' }));
    await enterAddress(NEW);
    expect([reasons(), isDisabled('Kaydet')]).toEqual([[], true]);
    await choose('İL', 'Elazığ');
    await choose('İL', 'Seçilmedi');
    expect(reasons()).toEqual([PROVINCE]);
  });

  it('düzenlemede silinen ad söylenir; vazgeçerken ve kaydederken uyarı belirmez', async () => {
    open(A_EDIT, { journal: withOwn });
    expect(reasons()).toEqual([]);
    await write('AD', '');
    expect(reasons()).toEqual([NAME]);
    cleanup.splice(0).forEach((run) => run());
    open('#/defterim');
    await enterAddress(NEW);
    await write('AD', 'B');
    await write('AD', '');
    // Geri gidiş eşzamansızdır: form bir an daha çizilidir.
    act(() => void target('Vazgeç')?.dispatch('click'));
    expect([field('AD') === undefined, reasons()]).toEqual([false, []]);
    await wait(0);
    expect(all('h1')[0].textContent).toBe('Defterim');
  });
});

describe('koordinat alanı', () => {
  const problems: [value: string, message: string][] = [
    ['https://maps.app.goo.gl/abc', point.errors.link],
    ['http://ornek', point.errors.link],
    ['38°26\'42" 39°18\'44"', point.errors.unreadable],
    ['38.44512', point.errors.unreadable],
    ['38.4 39.3 12.1 5.5', point.errors.unreadable],
    ['kuzey', point.errors.unreadable],
    ['48.85660, 2.35220', point.errors.outside],
  ];
  it('okunamayan, bağlantı olan ya da Türkiye dışındaki metin kendi nedenini yazar ve kaydedilmez', async () => {
    open(NEW);
    await write('AD', 'Bağ');
    await choose('İL', 'Elazığ');
    for (const [value, message] of problems) {
      await write(point.paste, value);
      expect(shown(), value).toContain(message);
      expect(problems.filter(([, other]) => shown().includes(other)).every(([, other]) => other === message), value).toBe(true);
      expect(isDisabled('Kaydet'), value).toBe(true);
      const input = field(point.paste);
      const described = page.descendants().find((node) => node.attributes.get('id') === input?.attributes.get('aria-describedby'));
      expect(described?.textContent).toBe(message);
      expect(liveRegions(message), value).toHaveLength(1);
      expect(described && liveRegions(message)[0].contains(described), value).toBe(true);
      // Bölge bütün olarak değil, yalnızca değişen satırıyla okunur; aynı metin ikinci kez yazılmaz.
      expect(liveRegions(message)[0].attributes.get('aria-atomic'), value).toBe('false');
      expect(shown().split(message), value).toHaveLength(2);
    }
  });

  it('düzenlenen yerin kayıtlı konumu silinince neyin değişeceğini canlı bölgede yazar; konumsuz yerde ve yeni yerde yazmaz', async () => {
    const located: Journal = { ...withOwn, own: { ...withOwn.own, [A]: { name: 'Dedemin bağı', province: 23, lat: 38.44512, lon: 39.3124 } } };
    const { own } = open(A_EDIT, { journal: located });
    const removed = 'Konumsuz yer haritada ve rotalarda görünmez; durağı olduğu rotadan da çıkar.';
    expect(shown()).not.toContain(removed);
    await tap(point.remove);
    expect(liveRegions(removed)).toHaveLength(1);
    await write(point.paste, '38.4');
    expect(shown()).not.toContain(removed);
    await write(point.paste, '');
    expect(liveRegions(removed)).toHaveLength(1);
    await tap('Kaydet');
    expect(own()[A]).toStrictEqual({ name: 'Dedemin bağı', province: 23 });
    await enterAddress(A_EDIT);
    await write('NOT', 'x');
    expect(shown()).not.toContain(removed);
    await enterAddress(NEW);
    await write(point.paste, FIELD);
    await tap(point.remove);
    expect(shown()).not.toContain(removed);
  });

  it('yapıştırılan nokta beş ondalıkla kaydedilir; il boşken doldurur, elle seçilen ille tutmuyorsa haritadaki ili yazar', async () => {
    const { own } = open(NEW);
    await write('AD', 'Bağ');
    await write(point.paste, '38,4451234 39,3123987');
    expect(chosen('İL')).toBe('Elazığ');
    expect(shown()).not.toContain('Bu nokta haritada');
    await choose('İL', 'Malatya');
    expect(shown()).toContain("Bu nokta haritada Elazığ'da görünüyor.");
    await choose('İL', 'Elazığ');
    await write(point.paste, '38.35, 38.31');
    expect(chosen('İL')).toBe('Elazığ');
    expect(shown()).toContain("Bu nokta haritada Malatya'da görünüyor.");
    await write(point.paste, '36.20000, 37.16000');
    expect(shown()).toContain('Bu nokta haritada hiçbir ile düşmüyor.');
    expect(isDisabled('Kaydet')).toBe(false);
    await write(point.paste, '38,4451234 39,3123987');
    await tap('Kaydet');
    expect(Object.values(own())).toStrictEqual([{ name: 'Bağ', province: 23, lat: 38.44512, lon: 39.3124 }]);
  });

  it('rakam rakam yazılan koordinatın ili, yarım metin komşu ili gösterse de bitince doğrudur ve kaydedilir', async () => {
    const { own } = open(NEW);
    await write('AD', 'Yayla');
    const full = '37.24340, 34.97678';
    const seen = new Set<string | undefined>();
    for (let end = 1; end <= full.length; end += 1) {
      await write(point.paste, full.slice(0, end));
      seen.add(chosen('İL'));
    }
    expect([...seen]).toEqual(['Seçilmedi', 'Mersin', 'Adana']);
    expect(shown()).not.toContain('Bu nokta haritada');
    await tap('Kaydet');
    expect(Object.values(own())).toStrictEqual([{ name: 'Yayla', province: 1, lat: 37.2434, lon: 34.97678 }]);
  });

  it('düzenlemede kayıtlı il, koordinat değişince de silinince de durur', async () => {
    open(B_EDIT, { journal: withOwn });
    await write(point.paste, FIELD);
    expect(chosen('İL')).toBe('Malatya');
    expect(shown()).toContain("Bu nokta haritada Elazığ'da görünüyor.");
    await tap(point.remove);
    expect(chosen('İL')).toBe('Malatya');
  });

  it('“Konumu sil” alanı boşaltır, odak konum düğmesine gelir; alan boşken düğme yoktur', async () => {
    open(NEW);
    expect(target(point.remove)).toBeUndefined();
    await write(point.paste, FIELD);
    await tap(point.remove);
    expect(field(point.paste)?.value).toBe('');
    expect(target(point.remove)).toBeUndefined();
    expect(focused()).toBe(`BUTTON ${point.locate}`);
  });
});

describe('“Bulunduğum yeri yaz”', () => {
  it('ekran açılınca konum istenmez; basınca istenir, gelen nokta ve doğruluğu yazılır, il dolar, defter ancak “Kaydet” ile değişir', async () => {
    const { journal, own, requests, settle } = open(NEW, { location: { ...IDLE_STATE, status: 'prompt' } });
    await wait(5000);
    expect(requests()).toBe(0);
    expect(shown()).toContain(point.storage);
    expect(shown()).toContain(point.permission);
    await write('AD', 'Bağ');
    await tap(point.locate);
    await tap(point.locate);
    expect(requests()).toBe(1);
    expect(shown()).toContain(point.permission);
    expect(shown()).toContain('Konum alınıyor…');
    await settle(FIX);
    expect(shown()).toContain('38.44512, 39.31240 · yaklaşık 12 m');
    expect(shown()).not.toContain('Konum alınıyor…');
    expect(shown()).not.toContain('Konum kaba');
    expect(chosen('İL')).toBe('Elazığ');
    expect(journal()).toBe(readyState(EMPTY_JOURNAL).journal);
    await tap('Kaydet');
    expect(Object.values(own())).toStrictEqual([{ name: 'Bağ', province: 23, lat: 38.44512, lon: 39.3124 }]);
  });

  it('60 saniyeden yeni konum yeniden istenmeden yazılır', async () => {
    const { requests } = open(NEW, { location: { ...HOUR_AGO, position: { ...FIX, at: NOW.getTime() - 59_000 } } });
    await tap(point.locate);
    expect(requests()).toBe(0);
    expect(shown()).toContain(FIELD);
  });

  it('kaba konumdan hemen sonraki basış yeniden ister ve daha iyi noktayı yazar; o da başarısızsa yazılı nokta durur', async () => {
    const { requests, settle } = open(NEW);
    await tap(point.locate);
    await settle({ ...FIX, accuracy: 1850 });
    expect(shown()).toContain('Konum kaba (yaklaşık 2 km).');
    await tap(point.locate);
    expect(requests()).toBe(1);
    await settle('timeout');
    expect(shown()).toContain('38.44512, 39.31240 · yaklaşık 2 km');
    await tap(point.locate);
    await settle(FIX);
    expect(shown()).toContain('38.44512, 39.31240 · yaklaşık 12 m');
    expect(shown()).not.toContain('Konum kaba');
    // Yeterli konum 60 saniye yeniden kullanılır.
    await tap(point.locate);
    expect(requests()).toBe(0);
  });

  it('eski konum bellekteyken istek başarısızsa alan ve il değişmez; nedeni yazar, form yazılabilir kalır', async () => {
    const { off, error } = strings.nearby;
    const cases: [LocationErrorKind, string[]][] = [
      ['denied', [point.denied]],
      ['off', [off.title, off.body]],
      ['unavailable', [error.title, error.body]],
      ['timeout', [error.title, error.body]],
    ];
    for (const [kind, messages] of cases) {
      const { requests, settle, drafts } = open(NEW, { location: HOUR_AGO });
      await tap(point.locate);
      expect(requests(), kind).toBe(1);
      await settle(kind);
      messages.forEach((message) => expect(shown(), kind).toContain(message));
      expect(shown(), kind).toContain(point.storage);
      expect(shown(), kind).not.toMatch(/[Kk]aydedilmez/);
      expect(field(point.paste)?.value, kind).toBe('');
      expect(chosen('İL'), kind).toBe('Seçilmedi');
      expect(drafts.getState().drafts, kind).toEqual({});
      await write('AD', 'Bağ');
      expect(field('AD')?.value, kind).toBe('Bağ');
      cleanup.splice(0).forEach((run) => run());
    }
  });

  it('hiç dönmeyen istek 40 saniyede zaman aşımı sayılır; sonradan gelen nokta yazılmaz', async () => {
    const { settle } = open(NEW, { location: HOUR_AGO });
    await tap(point.locate);
    await wait(40_000);
    expect(shown()).toContain(strings.nearby.error.title);
    await settle(FIX);
    expect(field(point.paste)?.value).toBe('');
  });

  it('beklerken ekrandan çıkılırsa sonuç taslağa da deftere de yazılmaz; dönünce alan boştur', async () => {
    const { journal, drafts, settle } = open(NEW);
    await write('AD', 'Bağ');
    await tap(point.locate);
    await enterAddress('#/defterim');
    await settle(FIX);
    expect(drafts.getState().drafts[NEW_PLACE]).toMatchObject({ name: 'Bağ', coordinates: '', province: null, accuracy: null });
    expect(journal()).toEqual(EMPTY_JOURNAL);
    await goBack();
    expect(field(point.paste)?.value).toBe('');
  });

  it('beklerken “Vazgeç” ya da “Kaydet” denirse gelen nokta hiçbir yere yazılmaz', async () => {
    const { drafts, own, settle } = open(NEW);
    await tap(point.locate);
    await tap('Vazgeç');
    await settle(FIX);
    expect(drafts.getState().drafts).toEqual({});
    // Bellekteki konum eskisin: ikinci basış yeniden ister.
    await wait(60_000);
    await enterAddress(NEW);
    await write('AD', 'Bağ');
    await choose('İL', 'Elazığ');
    await tap(point.locate);
    await tap('Kaydet');
    await settle(FIX);
    expect(drafts.getState().drafts).toEqual({});
    expect(Object.values(own())).toStrictEqual([{ name: 'Bağ', province: 23 }]);
  });

  it('beklerken koordinat elle yazılırsa gelen nokta yazılanı değiştirmez', async () => {
    const { settle } = open(NEW);
    await tap(point.locate);
    await write(point.paste, '39.00000, 35.00000');
    expect(shown()).not.toContain('Konum alınıyor…');
    await settle(FIX);
    expect(field(point.paste)?.value).toBe('39.00000, 35.00000');
  });

  it('doğruluğu bin metreden kötü konum uyarır ama kaydedilir', async () => {
    const { own, settle } = open(NEW);
    await write('AD', 'Bağ');
    await tap(point.locate);
    await settle({ ...FIX, accuracy: 1850 });
    expect(shown()).toContain('38.44512, 39.31240 · yaklaşık 2 km');
    expect(shown()).toContain('Konum kaba (yaklaşık 2 km). Açık havada yeniden dene ya da böyle bırak.');
    await tap('Kaydet');
    expect(Object.values(own())).toHaveLength(1);
  });

  it('nokta gelince odak koordinat alanındaysa konum düğmesine geçer; Türkiye dışındaki konum kaydedilmez', async () => {
    const { settle } = open(NEW);
    await write('AD', 'Bağ');
    await choose('İL', 'Elazığ');
    await tap(point.locate);
    act(() => field(point.paste)?.focus());
    await settle({ ...FIX, lat: 48.8566, lon: 2.3522 });
    expect(focused()).toBe(`BUTTON ${point.locate}`);
    // Alan çizilmez, nedeni bağlayacak öğe yoktur: noktayla aynı canlı bölgede okunur.
    expect(field(point.paste)).toBeUndefined();
    expect(liveRegions(point.errors.outside)).toHaveLength(1);
    expect(liveRegions(point.errors.outside)[0].textContent).toContain('yaklaşık 12 m');
    expect(isDisabled('Kaydet')).toBe(true);
  });

  it('“Vazgeç”ten sonra alınan konum defterde, dosyada ve taslakta yoktur', async () => {
    const { controller, drafts, journal, onDisk, settle } = open(NEW);
    await tap(point.locate);
    await settle(FIX);
    await tap('Vazgeç');
    await tap(strings.formSheet.discard);
    await controller.flush();
    expect([drafts.getState().drafts, journal(), onDisk()]).toEqual([{}, EMPTY_JOURNAL, '']);
  });
});

describe('taslak', () => {
  it('sekmeyle ya da geri tuşuyla çıkıp dönünce konum dahil bütün alanlar durur, geri tuşu sormaz', async () => {
    const { settle, journal } = open('#/defterim');
    await enterAddress(NEW);
    await tap('Mekân');
    await write('AD', 'Fırın');
    await tap(point.locate);
    await settle(FIX);
    await choose('İLÇE', 'Sivrice');
    await write('NOT', 'Not');
    await goBack();
    expect(all('h1')[0].textContent).toBe('Defterim');
    await enterAddress(NEW);
    expect([field('AD')?.value, chosen('İL'), chosen('İLÇE'), field('NOT')?.defaultValue]).toEqual(['Fırın', 'Elazığ', 'Sivrice', 'Not']);
    expect(field('TÜR')).toBeUndefined();
    expect(shown()).toContain('38.44512, 39.31240 · yaklaşık 12 m');
    expect(shown()).toContain(text.resumed);
    expect(journal()).toEqual(EMPTY_JOURNAL);
  });

  it('başka ekrandan dolu değerlerle açılır; yarım taslak varken taslağı ve cümlesini gösterir', async () => {
    const drafts = createOwnDraftStore();
    open('#/defterim', { drafts });
    act(() => drafts.startNew({ name: 'Aranan', province: 44, type: 'mekan' }));
    await enterAddress(NEW);
    expect([field('AD')?.value, chosen('İL'), field('TÜR'), shown().includes(text.resumed)]).toEqual(['Aranan', 'Malatya', undefined, false]);
    // Değiştirilmemiş form taslak bırakmaz; sonraki açılış kendi değerleriyledir.
    await enterAddress('#/defterim');
    expect(drafts.getState().drafts).toEqual({});
    act(() => drafts.startNew({}));
    await enterAddress(NEW);
    expect(field('AD')?.value).toBe('');
    await write('AD', 'Yarım');
    await enterAddress('#/defterim');
    act(() => drafts.startNew({ name: 'Başka arama', province: 6 }));
    await enterAddress(NEW);
    expect([field('AD')?.value, chosen('İL'), shown().includes(text.resumed)]).toEqual(['Yarım', 'Seçilmedi', true]);
  });

  it('bir yerin taslağı başka yerin formuna ya da “Yeni yer”e dolmaz; B’yi kaydetmek A’yı ve taslağını değiştirmez', async () => {
    const { own, drafts } = open(A_EDIT, { journal: withOwn });
    await write('AD', 'A taslağı');
    await enterAddress(B_EDIT);
    expect([field('AD')?.value, all('h1')[0].textContent]).toEqual(['Kayısı bahçesi', 'Kayısı bahçesi']);
    expect(shown()).not.toContain(text.resumed);
    await write('AD', 'Kayısılık');
    await tap('Kaydet');
    expect(own()).toStrictEqual({ ...withOwn.own, [B]: { name: 'Kayısılık', province: 44 } });
    await enterAddress(NEW);
    expect([field('AD')?.value, chosen('İL')]).toEqual(['', 'Seçilmedi']);
    await enterAddress(A_EDIT);
    expect(field('AD')?.value).toBe('A taslağı');
    expect(Object.keys(drafts.getState().drafts)).toEqual([A]);
  });

  it('değişiklik varken “Vazgeç” sorar: “Forma dön” yazılanı korur, “Yazdıklarımı sil” taslağı siler ve geri döner', async () => {
    const { drafts, journal } = open('#/defterim');
    await enterAddress(NEW);
    await write('AD', 'Bağ');
    await tap('Vazgeç');
    expect(focused()).toBe('P Yazdıkların silinsin mi?');
    expect(target('Kaydet')).toBeUndefined();
    await tap('Forma dön');
    expect([field('AD')?.value, focused()]).toEqual(['Bağ', 'BUTTON Vazgeç']);
    await tap('Vazgeç');
    await tap('Yazdıklarımı sil');
    expect(all('h1')[0].textContent).toBe('Defterim');
    expect(drafts.getState().drafts).toEqual({});
    expect(journal()).toEqual(EMPTY_JOURNAL);
  });

  it('“Vazgeç”e çift dokunuş yazılanı silmez', async () => {
    const { drafts } = open(NEW);
    await write('AD', 'Bağ');
    await act(async () => void target('Vazgeç')?.dispatch('click'));
    await act(async () => void target('Yazdıklarımı sil')?.dispatch('click'));
    expect(drafts.getState().drafts[NEW_PLACE]?.name).toBe('Bağ');
  });

  it('değişmemiş formda “Vazgeç” sormaz; doğrudan açılan düzenleme kaydın sayfasına, yeni yer Defterim’e döner', async () => {
    open(A_EDIT, { journal: withOwn });
    await tap('Vazgeç');
    expect(hash()).toBe(A_RECORD);
    cleanup.splice(0).forEach((run) => run());
    open(NEW);
    await tap('Vazgeç');
    expect(hash()).toBe('#/defterim');
  });
});

describe('düzenleme', () => {
  it('tür değişmez, düz yazıdır; kaydedince kaydın sayfasına dönülür ve geçmişte tek kayıt sayfası kalır', async () => {
    const { own, journal } = open('#/defterim', { journal: withOwn });
    await enterAddress(A_RECORD);
    await enterAddress(A_EDIT);
    expect(target('Mekân')).toBeUndefined();
    expect(shown()).toContain('Gezilecek yer');
    await write('AD', 'Dedemin bahçesi');
    await tap('Kaydet');
    expect([hash(), all('h1')[0].textContent]).toEqual([A_RECORD, 'Dedemin bahçesi']);
    expect(own()[A]).toStrictEqual({ ...withOwn.own?.[A], name: 'Dedemin bahçesi' });
    expect([journal().entries, journal().lists, journal().trips]).toEqual([withOwn.entries, withOwn.lists, withOwn.trips]);
    await goBack();
    expect(all('h1')[0].textContent).toBe('Defterim');
  });

  it('il değişince adres yeni illedir; geçmişteki eski adres doğru kaydı açar, “bulunamadı” çıkmaz', async () => {
    const { own, journal } = open('#/defterim', { journal: withOwn });
    await enterAddress(A_RECORD);
    await enterAddress('#/il/23');
    await enterAddress(A_RECORD);
    await enterAddress(A_EDIT);
    await choose('İL', 'Malatya');
    await tap('Kaydet');
    expect(own()[A]).toMatchObject({ province: 44 });
    expect(own()[A]).not.toHaveProperty('district');
    expect(hash()).toBe('#/il/44/yer/kmja3kb12');
    expect(shown()).toContain('MALATYA · GEZİLECEK');
    expect(journal().entries).toBe(withOwn.entries);
    // Tek geri adımda önceki ekran: arada ikinci bir kayıt sayfası yoktur.
    await goBack();
    expect(hash()).toBe('#/il/23');
    await goBack();
    expect(hash()).toBe('#/il/44/yer/kmja3kb12');
    expect(shown()).toContain('Dedemin bağı');
    await goBack();
    expect(all('h1')[0].textContent).toBe('Defterim');
  });

  it('“Kaydet”e çift dokunuş tek yer ekler, düzenlemede de tek adım geri gider', async () => {
    const twice = (name: string) =>
      act(async () => {
        const button = target(name);
        button?.dispatch('click');
        button?.dispatch('click');
      });
    const { own } = open('#/defterim', { journal: withOwn });
    await enterAddress('#/il/23');
    await enterAddress(A_RECORD);
    await enterAddress(A_EDIT);
    await write('NOT', 'Yeni not');
    await twice('Kaydet');
    expect(hash()).toBe(A_RECORD);
    await enterAddress(NEW);
    await write('AD', 'Bağ');
    await choose('İL', 'Elazığ');
    // Önceki kaydın koruması geçer.
    await wait(350);
    await twice('Kaydet');
    expect(Object.keys(own())).toHaveLength(3);
  });

  it('doğrudan açılan düzenlemede kaydedince ve geri düğmesiyle kaydın sayfası açılır', async () => {
    open(A_EDIT, { journal: withOwn });
    await choose('İL', 'Malatya');
    await tap('Kaydet');
    expect(hash()).toBe('#/il/44/yer/kmja3kb12');
    cleanup.splice(0).forEach((run) => run());
    open(A_EDIT, { journal: withOwn });
    const back = page.descendants().find((node) => node.attributes.get('aria-label') === strings.nav.back);
    await act(async () => void back?.dispatch('click'));
    expect(hash()).toBe(A_RECORD);
  });
});

describe('silme', () => {
  const DELETE = 'Bu yeri sil';

  it('iki adımlıdır, ziyaret sayısını yazar; ilin sayfası açılır, defterde ve Rotam’da iz kalmaz, geri tuşu ile çevrilir', async () => {
    const { controller, journal, onDisk, drafts } = open('#/defterim', { journal: withOwn });
    await enterAddress(A_RECORD);
    await enterAddress(A_EDIT);
    await write('NOT', 'taslak');
    await tap(DELETE);
    expect(shown()).toContain('Dedemin bağı silinsin mi? 2 ziyaretin, puanın ve notun da silinir. Geri alınamaz.');
    expect(journal()).toBe(withOwn);
    await tap(DELETE);
    await controller.flush();
    expect([hash(), drafts.getState().drafts]).toEqual(['#/il/23', {}]);
    expect(onDisk()).not.toContain('kmja3kb12');
    expect(parseJournalFile(onDisk()).journal).toEqual({
      ...EMPTY_JOURNAL,
      lists: { lmja3k9z0: { name: 'Liste', color: 'navy', items: ['yer:23-harput-kalesi'] } },
      trips: { gmja3k2x1: { name: 'Gezi' } },
      own: { [B]: { name: 'Kayısı bahçesi', province: 44 } },
      entries: { 'yer:23-harput-kalesi': { visits: [{}] } },
    });
    await goBack();
    expect(hash()).toBe('#/il/23');
    expect(shown()).not.toContain(strings.record.notFoundTitle);
    await enterAddress('#/rotam');
    expect(shown()).toContain('Harput Kalesi');
    expect(shown()).not.toContain('Dedemin bağı');
    expect(shown()).not.toContain('kmja3kb12');
  });

  it('ziyareti olmayan yerde ikinci cümle yazılmaz; vazgeçince defter değişmez', async () => {
    const { journal } = open(B_EDIT, { journal: withOwn });
    await tap(DELETE);
    expect(shown()).toContain('Kayısı bahçesi silinsin mi? Geri alınamaz.');
    // Formun kendi "Vazgeç"i önce gelir; silmeninki sondadır.
    const cancel = all('button').filter((node) => node.textContent === 'Vazgeç').at(-1);
    await act(async () => void cancel?.dispatch('click'));
    expect(journal()).toBe(withOwn);
    expect(focused()).toBe(`BUTTON ${DELETE}`);
  });

  it('yeni yerin formunda silme yoktur', () => {
    open(NEW, { journal: withOwn });
    expect(target(DELETE)).toBeUndefined();
  });
});

describe('ekranı değiştiren dokunuşun ikincisi', () => {
  const press = (node: FakeNode | undefined) =>
    act(async () => {
      expect(node).toBeDefined();
      node?.focus();
      node?.dispatch('click');
    });
  const labelled = (name: RegExp) => page.descendants().find((node) => /^(BUTTON|A)$/.test(node.nodeName) && name.test(node.attributes.get('aria-label') ?? node.textContent));
  const fillNew = async () => {
    await write('AD', 'Bağ');
    await choose('İL', 'Elazığ');
    await wait(350);
  };
  const fillEdit = async () => {
    await write('NOT', 'Yeni not');
    await wait(350);
  };
  const confirmDelete = () => tap('Bu yeri sil');
  const askDiscard = (prepare: () => Promise<void>) => async () => {
    await prepare();
    await tap('Vazgeç');
    await wait(350);
  };
  const untouched = () => wait(350);

  it.each<[name: string, address: string, prepare: () => Promise<void>, first: string, second: RegExp]>([
    ['yeni yer kaydedilince “Gittim”e', NEW, fillNew, 'Kaydet', /^Gittim$/],
    ['yeni yer kaydedilince “Kapandı olarak işaretle”ye', NEW, fillNew, 'Kaydet', /^Kapandı olarak işaretle$/],
    ['düzenleme kaydedilince “Gittim”e', B_EDIT, fillEdit, 'Kaydet', /^Gittim$/],
    ['yer silinince Ağa Camii’nin durum dairesine', B_EDIT, confirmDelete, 'Bu yeri sil', /^Ağa Camii.*işaretle/],
    ['düzenlemeden vazgeçilince “Gittim”e', B_EDIT, untouched, 'Vazgeç', /^Gittim$/],
    ['yeni yerden vazgeçilince Defterim’deki satıra', NEW, untouched, 'Vazgeç', /^Harput Kalesi/],
    ['düzenlemede yazılanlar silinince “Gittim”e', B_EDIT, askDiscard(fillEdit), 'Yazdıklarımı sil', /^Gittim$/],
    ['yeni yerde yazılanlar silinince Defterim’deki satıra', NEW, askDiscard(fillNew), 'Yazdıklarımı sil', /^Harput Kalesi/],
  ])('%s düşmez; süre geçince düğme çalışır', async (_name, address, prepare, first, second) => {
    // Kayısı bahçesi bu testte Elazığ'dadır ki silinince Ağa Camii'nin listesi açılsın.
    const journal: Journal = { ...withOwn, own: { ...withOwn.own, [B]: { name: 'Kayısı bahçesi', province: 23 } } };
    const app = open(address, { journal });
    const isSheetOpen = () => all('dialog').some((node) => node.open);
    await prepare();
    await press(target(first));
    await wait(60);
    const [after, openedAt] = [app.journal(), hash()];
    await press(labelled(second));
    expect([app.journal() === after, isSheetOpen(), hash()]).toEqual([true, false, openedAt]);
    await wait(350);
    await press(labelled(second));
    expect(app.journal() !== after || isSheetOpen() || hash() !== openedAt).toBe(true);
  });
});

describe('“Geri al”', () => {
  it('çubuk kaybolunca odak boşa düşmez, ekranın ana bölgesine gelir', async () => {
    for (const address of [NEW, A_EDIT]) {
      const { controller } = open(address, { journal: withOwn });
      await act(async () => controller.setWish('yer', B.slice(4), true));
      await tap('Geri al');
      expect(target('Geri al'), address).toBeUndefined();
      expect(page.activeElement.nodeName, address).toBe('MAIN');
      cleanup.splice(0).forEach((run) => run());
    }
  });
});

describe('uygulama kabuğu', () => {
  it('adresler formu açar, alt gezinmede Defterim etkindir ve taslak ekranlar arasında yaşar', async () => {
    cleanup.push(mount(<App />, NEW));
    await vi.waitFor(() => expect(field('AD')).toBeDefined());
    const active = page.descendants().filter((node) => node.attributes.get('aria-current') === 'page').map((node) => node.textContent);
    expect(active).toEqual(['Defterim']);
    await write('AD', 'Bağ');
    await tap('İller');
    expect(hash()).toBe('#/iller');
    await goBack();
    expect(field('AD')?.value).toBe('Bağ');
    await enterAddress('#/yerim/mekan/kmja3kb99');
    expect(shown()).toContain(text.notFound);
  });
});

describe('yükleme ve okunamayan defter', () => {
  it('kaydın adresi defter yüklenirken “bulunamadı” yazmaz ve çevrilmez; yüklenince kayıt çizilir', async () => {
    const storage = createJournalStorage(createMemoryAdapter());
    let finish: (journal: Journal) => void = () => {};
    vi.spyOn(storage, 'load').mockReturnValue(new Promise((resolve) => (finish = (journal) => resolve({ journal }))));
    const controller = createJournalController({ storage });
    const unmount = mount(
      <JournalProvider controller={controller}>
        <NavigationProvider>
          <Current />
        </NavigationProvider>
      </JournalProvider>,
      A_RECORD,
    );
    cleanup.push(unmount, controller.dispose);
    expect(shown()).toBe('Kendi yerin');
    expect(hash()).toBe(A_RECORD);
    await act(async () => finish(withOwn));
    expect(all('h1')[0].textContent).toBe('Dedemin bağı');
    expect(shown()).toContain('Anahtar komşuda.');
    expect(hash()).toBe(A_RECORD);
  });

  it('okunamayan defterde adres çevrilmez, bildirim görünür; form ve düğmeleri yoktur', () => {
    const notice = strings.journal.notices['load-failed'];
    for (const address of [A_RECORD, A_EDIT, NEW]) {
      open(address, { notice: 'load-failed' });
      expect(shown(), address).toContain(notice);
      expect([hash(), target('Kaydet'), field('AD')], address).toEqual([address, undefined, undefined]);
      cleanup.splice(0).forEach((run) => run());
    }
  });

  it('kaydetme kapalıyken kayıt okunur, form çizilmez', () => {
    open(A_EDIT, { journal: withOwn, notice: 'migration-blocked' });
    expect(shown()).toContain(strings.journal.notices['migration-blocked']);
    expect([all('h1')[0].textContent, target('Kaydet')]).toEqual(['Dedemin bağı', undefined]);
  });

  it('düzenlemede bilinmeyen kimlik “bulunamadı” yazar ve Defterim’e bağlanır; yüklenirken yazmaz', async () => {
    open('#/yerim/yer/kmja3kb99', { state: LOADING_STATE });
    expect(shown()).toBe('Kendi yerin');
    cleanup.splice(0).forEach((run) => run());
    open('#/yerim/yer/kmja3kb99', { journal: withOwn });
    expect(shown()).toContain('Bu yer bulunamadı.');
    await tap("Defterim'i aç");
    expect(hash()).toBe('#/defterim');
  });

  it('silinmiş yerin adresi ilin o bölümüne çevrilir; atlasta olmayan öteki kimlikler “bulunamadı” yazar', () => {
    open('#/il/23/mekan/kmja3kb99', { journal: withOwn });
    expect(hash()).toBe('#/il/23/mekanlar');
    cleanup.splice(0).forEach((run) => run());
    open('#/il/23/yer/23-yok', { journal: withOwn });
    expect(shown()).toContain(strings.record.notFoundTitle);
  });
});
