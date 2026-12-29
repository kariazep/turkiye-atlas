// Listelerim, liste sayfası ve kayıt sayfasındaki "LİSTELERİN": çizilen hâller, form, silme, sayfadan sayfaya geçiş,
// geri tuşu ve odak. Gerçek react-dom istemcisi küçük bir DOM taklidiyle çalışır.
import { act } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FakeNode, browserBack, enterAddress, mount, page } from './dom.testHelper';
import { MarkSheetProvider } from '../components/MarkSheet';
import { atlasByPlate } from '../data/atlas/index.ts';
import { provinces } from '../data/provinces';
import { createJournalController, readyState, LOADING_STATE, type JournalNotice, type JournalState } from '../lib/journal/controller';
import { ownLists } from '../lib/journal/lists';
import { EMPTY_JOURNAL, MAX_LISTS, MAX_LIST_ITEMS, type Journal, type JournalRecord, type RecordList } from '../lib/journal/model';
import { JournalProvider } from '../lib/journal/react';
import { recordKeys } from '../lib/journal/sampleJournal.testHelper';
import { createJournalStorage, createMemoryAdapter } from '../lib/journal/storage';
import { JournalViewProvider } from '../lib/journalViewState';
import { NavigationProvider, useNavigation } from '../lib/navigation';
import { closeOpenOverlay } from '../lib/overlay';
import { strings } from '../strings';
import { JournalScreen } from './JournalScreen';
import { ListScreen } from './ListScreen';
import { ListsScreen } from './ListsScreen';
import { ProvinceScreen } from './ProvinceScreen';
import { RecordScreen } from './RecordScreen';

const text = strings.lists;

const PLACE = 'yer:23-harput-kalesi';
const PLACE_HASH = '#/il/23/yer/23-harput-kalesi';
const [ANKARA_PLACE] = recordKeys(6, 'yer');
const [ANKARA_FOOD] = recordKeys(6, 'lezzet');
const [ELAZIG_FOOD] = recordKeys(23, 'lezzet');
const [BUY] = atlasByPlate[23].buys ?? [];
const [A, B, C] = ['lmja3k9z0', 'lmja3k9z1', 'lmja3k9z2'];
const VISIT = { visits: [{ date: '2026-07-01' }] };

let cleanup: (() => void)[] = [];

function Current() {
  const { route } = useNavigation();
  switch (route.name) {
    case 'lists':
      return <ListsScreen />;
    case 'list':
      return <ListScreen key={route.id} id={route.id} />;
    case 'record':
      return <RecordScreen key={route.id} province={provinces[route.plate - 1]} type={route.type} id={route.id} />;
    case 'province':
      return <ProvinceScreen province={provinces[route.plate - 1]} section={route.section} />;
    default:
      return <JournalScreen />;
  }
}

function open(hash: string, state: JournalState) {
  const controller = createJournalController({ storage: createJournalStorage(createMemoryAdapter()), initialState: state });
  // Defterin kaç kez değiştiği (kaydetme durumu sayılmaz).
  let changes = 0;
  let last = state.journal;
  controller.subscribe(() => {
    const { journal: next } = controller.getState();
    changes += next === last ? 0 : 1;
    last = next;
  });
  const unmount = mount(
    <JournalProvider controller={controller}>
      <JournalViewProvider>
        <NavigationProvider>
          <MarkSheetProvider>
            <Current />
          </MarkSheetProvider>
        </NavigationProvider>
      </JournalViewProvider>
    </JournalProvider>,
    hash,
  );
  cleanup.push(unmount, controller.dispose);
  const journal = () => controller.getState().journal;
  return { journal, lists: () => ownLists(journal()), changes: () => changes };
}

const journalOf = (lists: Record<string, RecordList>, entries: Record<string, JournalRecord> = {}): Journal => ({
  ...EMPTY_JOURNAL,
  ...(Object.keys(lists).length > 0 ? { lists } : {}),
  entries,
});
const start = (hash: string, lists: Record<string, RecordList> = {}, entries: Record<string, JournalRecord> = {}, notice: JournalNotice | null = null) =>
  open(hash, readyState(journalOf(lists, entries), notice ?? undefined));

beforeEach(() => {
  vi.useFakeTimers({ now: new Date(2026, 11, 23, 12) });
});
afterEach(() => {
  cleanup.forEach((run) => run());
  cleanup = [];
  vi.useRealTimers();
});

const wait = (ms: number) => act(async () => void vi.advanceTimersByTime(ms));
const dialog = () => page.querySelector('dialog');
const dialogTitle = () => dialog()?.querySelector('h2')?.textContent;
const all = (tag: string) => (dialog() ?? page).descendants().filter((node) => node.nodeName === tag.toUpperCase());
const texts = (tag: string) => all(tag).map((node) => node.textContent);
const shown = () => page.querySelector('main')?.textContent ?? '';
const hash = () => window.location.hash;
const focused = () => `${page.activeElement.nodeName} ${page.activeElement.textContent}`;
const target = (name: string): FakeNode | undefined =>
  (dialog() ?? page)
    .descendants()
    .find((node) => /^(BUTTON|A)$/.test(node.nodeName) && (node.textContent === name || node.attributes.get('aria-label') === name));

async function tap(name: string) {
  const found = target(name);
  expect(found, name).toBeDefined();
  await act(async () => {
    found?.focus();
    found?.dispatch('click');
  });
  // Çift dokunuş korumaları biter, "close" olayı gelir.
  await wait(0);
  await wait(350);
}
// react-dom bu alanları öznitelik olarak değil, öğenin özelliği olarak yazar.
type Input = FakeNode & { type?: string; name?: string; value?: string; checked?: boolean };
const inputs = (kind: string) => (all('input') as Input[]).filter((node) => node.type === kind);
async function type(value: string) {
  await act(async () => {
    const input = inputs('text')[0];
    // react-dom, değerin değiştiğini öğenin value'sundan anlar.
    Object.assign(input, { value });
    input.dispatch('input');
  });
}
const radios = () => inputs('radio');
const chosenColor = () => radios().filter(({ checked }) => checked).map(({ value }) => value);
async function pick(color: string) {
  await act(async () => {
    const radio = radios().find(({ value }) => value === color);
    Object.assign(radio ?? {}, { checked: true });
    radio?.dispatch('click');
  });
}
const isDisabled = (name: string) => target(name)?.attributes.has('disabled');
// Android geri tuşu: açık sayfa varsa yalnızca onu kapatır.
async function closeByBack() {
  await act(async () => void expect(closeOpenOverlay()).toBe(true));
  await wait(0);
  await wait(350);
}

describe('Listelerim', () => {
  it('kendi listeler oluşturulma sırasıyla, sayıları ve illeriyle; sonra “Yeni liste” ve hazır listeler', () => {
    start(
      '#/listeler',
      {
        [B]: { name: 'Kebaplarım', color: 'brown', items: [ELAZIG_FOOD, 'yer:23-atlastan-dusen'] },
        [A]: { name: 'Çocuklarla', color: 'teal', items: [PLACE, ANKARA_PLACE, ANKARA_FOOD] },
        [C]: { name: 'Bayramda', color: 'purple' },
      },
      { [PLACE]: { ...VISIT, again: true } },
    );
    expect(texts('h1')).toEqual(['Listelerim']);
    expect(shown()).toContain('3 LİSTE');
    expect(texts('li')).toEqual(['Çocuklarla3 kayıt · 2 il', 'Kebaplarım1 kayıt · Elazığ', 'BayramdaBoş', 'Tekrar giderim1 kayıt · “Evet” dediklerin', 'Kendi yerlerinBoş']);
    expect(texts('h2')).toEqual(['HAZIR LİSTELER', 'SIRALAMALARIN']);
    expect(all('nav')[0].descendants().filter(({ attributes }) => attributes.get('aria-current') === 'page').map(({ textContent }) => textContent)).toEqual(['Defterim']);
  });

  it('kendi listen yokken üst etiket yerine yol gösteren metin; hazır listeler boşken de çizilir', () => {
    start('#/listeler');
    expect(shown()).toContain('Henüz listen yok. Kayıtlarını “Çocuklarla” ya da “Kebaplarım” gibi adlarla topla.');
    expect(shown()).not.toContain('LİSTELERİM');
    expect(shown()).not.toMatch(/\d LİSTE/);
    expect(texts('li')).toEqual(['Tekrar giderimBoş', 'Kendi yerlerinBoş']);
    expect(target(text.create)).toBeDefined();
  });

  it('50 listede “Yeni liste” yerine sınır yazar', () => {
    const lists = Object.fromEntries(Array.from({ length: MAX_LISTS }, (_, i) => [`lmja3k${100 + i}`, { name: `Liste ${i}`, color: 'navy' as const }]));
    start('#/listeler', lists);
    expect(target(text.create)).toBeUndefined();
    expect(shown()).toContain('En çok 50 liste eklenebilir.');
  });

  it('50. liste eklenince düğme kalkar, odak ekranın ana bölgesine geçer', async () => {
    const lists = Object.fromEntries(Array.from({ length: MAX_LISTS - 1 }, (_, i) => [`lmja3k${100 + i}`, { name: `Liste ${i}`, color: 'navy' as const }]));
    start('#/listeler', lists);
    await tap(text.create);
    await type('Sonuncu');
    await tap('Kaydet');
    expect(shown()).toContain('50 LİSTE');
    expect(page.activeElement.nodeName).toBe('MAIN');
  });
});

describe('liste formu', () => {
  it('ilk kullanılmayan renk seçili gelir; ad yazılınca kaydedilir ve liste görünür', async () => {
    const { lists } = start('#/listeler', { [A]: { name: 'Çocuklarla', color: 'navy' } });
    await tap(text.create);
    expect(dialogTitle()).toBe('Yeni liste');
    expect(chosenColor()).toEqual(['pine']);
    expect(isDisabled('Kaydet')).toBe(true);
    expect(texts('button')).not.toContain(text.form.delete);
    await type(' Kebaplarım ');
    await pick('brown');
    expect(chosenColor()).toEqual(['brown']);
    await tap('Kaydet');
    expect(lists().map(({ name, color, items }) => [name, color, items])).toEqual([['Çocuklarla', 'navy', undefined], ['Kebaplarım', 'brown', undefined]]);
    expect(dialog()).toBeNull();
    expect(shown()).toContain('2 LİSTE');
    expect(focused()).toBe('BUTTON Yeni liste');
  });

  it('renk seçimi adlı bir radyo grubudur: altı radyo aynı adda, her birinin yanında rengin adı yazar', async () => {
    start('#/listeler');
    await tap(text.create);
    const group = all('div').find(({ attributes }) => attributes.get('role') === 'radiogroup');
    const label = dialog()?.descendants().find(({ attributes }) => attributes.get('id') === group?.attributes.get('aria-labelledby'));
    expect(label?.textContent).toBe('RENK');
    expect(radios()).toHaveLength(6);
    expect(new Set(radios().map(({ name }) => name)).size).toBe(1);
    expect(radios().map(({ parentNode }) => [parentNode?.nodeName, parentNode?.textContent])).toEqual(
      ['Lacivert', 'Çam yeşili', 'Hardal', 'Mor', 'Turkuaz', 'Kahve'].map((name) => ['LABEL', name]),
    );
    // Onay işareti yalnızca seçili renktedir.
    expect(radios().map(({ parentNode }) => parentNode?.querySelector('svg') !== null)).toEqual([true, false, false, false, false, false]);
  });

  it('aynı katlanmış adla ikinci liste kaydedilemez; nedeni alana bağlıdır', async () => {
    const { lists } = start('#/listeler', { [A]: { name: 'Kebaplarım', color: 'brown' } });
    await tap(text.create);
    for (const name of ['kebaplarım', 'KEBAPLARIM ']) {
      await type(name);
      expect(isDisabled('Kaydet'), name).toBe(true);
      const input = all('input')[0];
      const problem = dialog()?.descendants().find(({ attributes }) => attributes.get('id') === input.attributes.get('aria-describedby'));
      expect(problem?.textContent).toBe('Bu adda bir listen var.');
      expect(input.attributes.get('aria-invalid')).toBe('true');
    }
    await type('Kebap');
    expect(isDisabled('Kaydet')).toBe(false);
    expect(lists()).toHaveLength(1);
  });

  it('dokunulmamış boş form uyarısız açılır; ad boşaltılınca ya da renk değişince neden yazar', async () => {
    start(`#/liste/${A}`, { [A]: { name: 'Kebaplarım', color: 'brown' } });
    const reason = () => {
      const [input] = inputs('text');
      const id = input.attributes.get('aria-describedby');
      const problem = dialog()?.descendants().find(({ attributes }) => id !== undefined && attributes.get('id') === id);
      return [isDisabled('Kaydet'), input.attributes.get('aria-invalid'), problem?.textContent];
    };
    const missing = [true, 'true', 'Listeye bir ad yaz.'];
    await tap(text.edit);
    expect(reason()).toEqual([false, undefined, undefined]);
    for (const blank of ['', '   ']) {
      await type(blank);
      expect(reason()).toEqual(missing);
    }
    await type('Kebap');
    expect(reason()).toEqual([false, undefined, undefined]);
    await tap('Vazgeç');
    await tap('Yazdıklarımı sil');
    await enterAddress('#/listeler');
    await tap(text.create);
    expect(reason()).toEqual([true, undefined, undefined]);
    await pick('teal');
    expect(reason()).toEqual(missing);
  });

  it('adın geçersizlik nedeni, form açılırken var olan canlı bölgede belirir', async () => {
    start('#/listeler', { [A]: { name: 'Kebaplarım', color: 'brown' } });
    await tap(text.create);
    const live = all('div').find(({ attributes }) => attributes.get('aria-live') === 'polite');
    expect(live?.textContent).toBe('');
    await type('kebaplarım');
    expect(live?.textContent).toBe('Bu adda bir listen var.');
    await type(' ');
    expect(live?.textContent).toBe('Listeye bir ad yaz.');
    await type('Tatlılar');
    expect(live?.textContent).toBe('');
  });

  it('düzenlemede kendi adı engel değildir; ad ve renk değişir, kayıtlar durur', async () => {
    const { lists } = start(`#/liste/${A}`, { [A]: { name: 'Kebaplarım', color: 'brown', items: [ELAZIG_FOOD] }, [B]: { name: 'Çocuklarla', color: 'teal' } });
    await tap(text.edit);
    expect([dialogTitle(), inputs('text')[0].value, chosenColor()]).toEqual(['Listeyi düzenle', 'Kebaplarım', ['brown']]);
    await type('çocuklarla');
    expect(isDisabled('Kaydet')).toBe(true);
    await type('KEBAPLARIM');
    await pick('mustard');
    await tap('Kaydet');
    expect(lists()[0]).toEqual({ id: A, name: 'KEBAPLARIM', color: 'mustard', items: [ELAZIG_FOOD] });
    expect(texts('h1')).toEqual(['KEBAPLARIM']);
    expect(focused()).toBe('BUTTON Düzenle');
  });
});

describe('liste sayfası', () => {
  const lists = { [A]: { name: 'Çocuklarla', color: 'teal' as const, items: [PLACE, ANKARA_PLACE, ELAZIG_FOOD, 'yer:23-atlastan-dusen'] } };
  const entries = { [PLACE]: { visits: [{}, {}] }, [ELAZIG_FOOD]: { wish: '2026-07-01' } };

  it('il adına göre gruplu kayıtlar, sayılar ve durum daireleri; atlasta olmayan öğe yoktur', () => {
    start(`#/liste/${A}`, lists, entries);
    expect(shown()).toContain("3 KAYIT · 1'İ GİDİLMİŞ");
    expect(texts('h1')).toEqual(['Çocuklarla']);
    expect(texts('h2')).toEqual(['ANKARA', 'ELAZIĞ']);
    expect(all('li')).toHaveLength(3);
    expect(texts('li').some((row) => /^Harput Kalesi.* · 2 kez/.test(row))).toBe(true);
    expect(all('button').filter(({ attributes }) => /^Harput Kalesi: /.test(attributes.get('aria-label') ?? ''))).toHaveLength(1);
  });

  it('tür çipi listeyi süzer; kayda gidip dönünce seçim durur, başka listeye geçmez', async () => {
    start(`#/liste/${A}`, { ...lists, [B]: { name: 'Öteki', color: 'navy', items: [PLACE, ELAZIG_FOOD] } }, entries);
    const kinds = ['Hepsi', 'Gezilecek', 'Lezzetler', 'Mekânlar'];
    expect(texts('button').filter((name) => kinds.includes(name))).toEqual(kinds);
    await tap('Lezzetler');
    expect(all('li')).toHaveLength(1);
    expect(shown()).toContain("3 KAYIT · 1'İ GİDİLMİŞ");
    await act(async () => void all('li')[0].querySelector('a')?.dispatch('click'));
    expect(hash()).toContain('/lezzet/');
    await browserBack(`#/liste/${A}`);
    expect(all('li')).toHaveLength(1);
    await tap('Mekânlar');
    expect(shown()).toContain(strings.journal.emptyKind);
    await enterAddress(`#/liste/${B}`);
    expect(all('li')).toHaveLength(2);
  });

  it('tek türlü listede çip yoktur; süzülü listenin öteki türü çıkınca liste süzülmez', async () => {
    start(`#/liste/${A}`, { [A]: { name: 'Yerler', color: 'teal', items: [ELAZIG_FOOD, PLACE] } });
    await tap('Lezzetler');
    await enterAddress(`#/il/23/${ELAZIG_FOOD.replace(':', '/')}`);
    await tap(text.editLists);
    await tap('Yerler');
    await closeByBack();
    await browserBack(`#/liste/${A}`);
    expect(texts('button')).not.toContain('Lezzetler');
    expect(texts('li').map((row) => row.startsWith('Harput Kalesi'))).toEqual([true]);
  });

  it('daireden işaret sayfası açılır, işaretlenince sayı güncellenir', async () => {
    const { journal } = start(`#/liste/${A}`, lists);
    expect(shown()).toContain("3 KAYIT · 0'I GİDİLMİŞ");
    await tap(strings.mark.markLabel('Harput Kalesi'));
    expect(dialogTitle()).toBe('Harput Kalesi');
    await tap('Gittim');
    expect(journal().entries[PLACE].visits).toHaveLength(1);
    expect(shown()).toContain("3 KAYIT · 1'İ GİDİLMİŞ");
    expect(journal().lists).toEqual(lists);
  });

  it('boş kendi listen ve boş “Tekrar giderim” kendi metinlerini yazar', async () => {
    start(`#/liste/${A}`, { [A]: { name: 'Boş liste', color: 'navy' } });
    expect(shown()).toContain('Bu liste boş. Bir kaydın sayfasında “Listeye ekle”ye dokun.');
    expect(shown()).not.toContain('KAYIT');
    await enterAddress('#/liste/tekrar');
    expect(shown()).toContain('Bir ziyarette “Tekrar gider miyim?” sorusuna “Evet” deyince kayıt burada görünür.');
  });

  it('“Tekrar giderim”de düzenleme ve silme yoktur; yanıt değişince liste düzelir', async () => {
    const { journal } = start('#/liste/tekrar', {}, { [PLACE]: { ...VISIT, again: true }, [ANKARA_PLACE]: { ...VISIT, again: false } });
    expect(texts('h1')).toEqual(['Tekrar giderim']);
    expect(all('li')).toHaveLength(1);
    expect(target(text.edit)).toBeUndefined();
    await enterAddress(PLACE_HASH);
    await tap('Evet');
    expect(journal().entries[PLACE].again).toBeUndefined();
    await browserBack('#/liste/tekrar');
    expect(all('li')).toHaveLength(0);
    expect(journal().lists).toBeUndefined();
  });

  it('bilinmeyen kimlik bulunamadığını yazar, Listelerim’e bağlanır', async () => {
    start('#/liste/lyoktur00', lists);
    expect(texts('h1')).toEqual(['Liste']);
    expect(shown()).toContain('Bu liste bulunamadı.');
    await tap("Listelerim'i aç");
    expect(hash()).toBe('#/listeler');
  });
});

describe('listeyi silme', () => {
  const lists = { [A]: { name: 'Çocuklarla', color: 'teal' as const, items: [PLACE] }, [B]: { name: 'Öteki', color: 'navy' as const, items: [PLACE] } };
  const entries = { [PLACE]: VISIT };

  async function remove() {
    await tap(text.edit);
    await tap(text.form.delete);
    expect(dialog()?.textContent).toContain('Kayıtların ve ziyaretlerin durur; yalnızca liste silinir.');
    await tap(text.form.delete);
  }

  it('iki adımlıdır; vazgeçilince hiçbir şey değişmez', async () => {
    const { journal, changes } = start(`#/liste/${A}`, lists, entries);
    const before = journal();
    await tap(text.edit);
    await tap(text.form.delete);
    await act(async () => void all('button').find(({ textContent }) => textContent === 'Vazgeç')?.dispatch('click'));
    await closeByBack();
    expect([journal() === before, changes(), hash()]).toEqual([true, 0, `#/liste/${A}`]);
  });

  it('Listelerim’den gelindiyse geri gidilir; kayıtlar, ziyaretler ve öteki liste durur', async () => {
    const { journal } = start('#/defterim', lists, entries);
    await enterAddress('#/listeler');
    await act(async () => void all('li')[0].querySelector('a')?.dispatch('click'));
    expect(hash()).toBe(`#/liste/${A}`);
    await remove();
    expect(hash()).toBe('#/listeler');
    expect(texts('h1')).toEqual(['Listelerim']);
    expect(journal()).toEqual(journalOf({ [B]: lists[B] }, entries));
    // Silinen liste geçmişte geride değildir, Listelerim de iki kez yoktur.
    await browserBack('#/defterim');
    expect(texts('h1')).toEqual(['Defterim']);
  });

  it('kayıt sayfasından gelindiyse Listelerim silinen adresin yerine geçer; geri tuşu kayda döner', async () => {
    start(PLACE_HASH, lists, entries);
    await tap('Çocuklarla');
    expect(hash()).toBe(`#/liste/${A}`);
    await remove();
    expect(hash()).toBe('#/listeler');
    expect(texts('h1')).toEqual(['Listelerim']);
    await browserBack(PLACE_HASH);
    expect(texts('h1')).toEqual(['Harput Kalesi']);
  });

  it('doğrudan açılan listede de Listelerim açılır; “bulunamadı” hiç görünmez', async () => {
    start(`#/liste/${A}`, lists, entries);
    await tap(text.edit);
    await tap(text.form.delete);
    await act(async () => void target(text.form.delete)?.dispatch('click'));
    expect(shown()).not.toContain(text.notFound);
    await wait(0);
    expect(shown()).not.toContain(text.notFound);
    expect(texts('h1')).toEqual(['Listelerim']);
  });

  it('onaya çift dokunuşun ikincisi açılan ekrandaki hiçbir düğmeye düşmez; süre geçince düğme çalışır', async () => {
    const { lists: left, changes } = start(`#/liste/${A}`, lists, entries);
    await tap(text.edit);
    await tap(text.form.delete);
    const confirm = target(text.form.delete);
    await act(async () => {
      confirm?.dispatch('click');
      confirm?.dispatch('click');
    });
    await wait(0);
    expect([texts('h1'), left().map(({ name }) => name), changes()]).toEqual([['Listelerim'], ['Öteki'], 1]);
    // Parmağın altına "Yeni liste" ya da alt gezinme gelmiştir.
    const [create, nav] = [target(text.create), target(strings.nav.journal)];
    await act(async () => {
      create?.dispatch('click');
      nav?.dispatch('click');
    });
    expect([dialog(), texts('h1')]).toEqual([null, ['Listelerim']]);
    await wait(350);
    await act(async () => void create?.dispatch('click'));
    expect(dialogTitle()).toBe(text.create);
  });

  it('sıralaması olan listede uyarı onu da anar', async () => {
    open(`#/liste/${A}`, readyState({ ...journalOf(lists), rankings: { [`liste:${A}`]: [PLACE] } }));
    await tap(text.edit);
    await tap(text.form.delete);
    expect(dialog()?.textContent).toContain('Kayıtların ve ziyaretlerin durur; liste ve sıralaması silinir.');
  });
});

describe('kayıt sayfasında LİSTELERİN', () => {
  const two = { [A]: { name: 'Çocuklarla', color: 'teal' as const }, [B]: { name: 'Bayramda gidilecek', color: 'purple' as const } };
  const pressed = () => all('button').filter(({ attributes }) => attributes.has('aria-pressed')).map((node) => [node.textContent, node.attributes.get('aria-pressed')]);
  const links = () => all('a').filter(({ attributes }) => attributes.get('href')?.startsWith('#/liste/')).map(({ textContent }) => textContent);

  it.each<[string, Record<string, JournalRecord>]>([
    ['gidilmemiş', {}],
    ['istekli', { [PLACE]: { wish: '2026-07-01' } }],
    ['gidilmiş', { [PLACE]: VISIT }],
  ])('%s kayıt listelere eklenir ve çıkarılır; kaydın durumu değişmez', async (_state, entries) => {
    const { journal } = start(PLACE_HASH, two, entries);
    expect(texts('h2')).toContain('LİSTELERİN');
    expect(links()).toEqual([]);
    await tap('Listeye ekle');
    expect(pressed()).toEqual([['Çocuklarla', 'false'], ['Bayramda gidilecek', 'false']]);
    await tap('Çocuklarla');
    await tap('Bayramda gidilecek');
    expect(pressed()).toEqual([['Çocuklarla', 'true'], ['Bayramda gidilecek', 'true']]);
    await tap('Çocuklarla');
    await tap('Kapat');
    expect(journal().lists).toEqual({ [A]: two[A], [B]: { ...two[B], items: [PLACE] } });
    expect(journal().entries).toEqual(entries);
    expect(links()).toEqual(['Bayramda gidilecek']);
    expect(focused()).toBe('BUTTON Listelerini düzenle');
  });

  it('“Ne alınır” kaydında bölüm yoktur: ayrıntı sayfası açılmaz, ilin bölümünde liste düğmesi çizilmez', () => {
    start(`#/il/23/alinir/${BUY.id}`, two);
    expect(shown()).toContain(BUY.name);
    expect(shown()).not.toContain('LİSTELERİN');
    expect(target(text.addToList)).toBeUndefined();
  });

  it('dolu listede ekleme pasiftir ve nedeni yazar; listedeki kayıt çıkarılabilir', async () => {
    const items = Object.keys(atlasByPlate).flatMap((plate) => recordKeys(Number(plate), 'yer')).filter((key) => key !== PLACE);
    start(PLACE_HASH, {
      [A]: { name: 'Dolu', color: 'teal', items: items.slice(0, MAX_LIST_ITEMS) },
      [B]: { name: 'Dolu ama içinde', color: 'navy', items: [PLACE, ...items.slice(0, MAX_LIST_ITEMS - 1)] },
    });
    await tap(text.editLists);
    expect([isDisabled('Dolu'), isDisabled('Dolu ama içinde')]).toEqual([true, false]);
    expect(texts('p')).toEqual(['Liste dolu (500 kayıt).']);
    expect(target('Dolu')?.attributes.get('aria-describedby')).toBe(all('p')[0].attributes.get('id'));
  });

  it('50 listede seçim sayfasında da sınır yazar', async () => {
    start(PLACE_HASH, Object.fromEntries(Array.from({ length: MAX_LISTS }, (_, i) => [`lmja3k${100 + i}`, { name: `Liste ${i}`, color: 'navy' as const }])));
    await tap(text.addToList);
    expect(target(text.create)).toBeUndefined();
    expect(texts('p')).toEqual(['En çok 50 liste eklenebilir.']);
  });

  it('“Yeni liste” kaydedilince kayıt tek yazmayla listeye girer, seçim sayfası yeni listeyle geri gelir', async () => {
    const { lists, changes } = start(PLACE_HASH, { [A]: two[A] });
    await tap(text.addToList);
    await tap(text.create);
    expect(dialogTitle()).toBe('Yeni liste');
    expect(page.descendants().filter(({ nodeName }) => nodeName === 'DIALOG')).toHaveLength(1);
    await type('Kaleler');
    await tap('Kaydet');
    expect(lists()[1]).toMatchObject({ name: 'Kaleler', color: 'navy', items: [PLACE] });
    expect(changes()).toBe(1);
    expect(dialogTitle()).toBe('Listelerin');
    expect(pressed()).toEqual([['Çocuklarla', 'false'], ['Kaleler', 'true']]);
    await closeByBack();
    expect(dialog()).toBeNull();
    expect(links()).toEqual(['Kaleler']);
    expect(focused()).toBe('BUTTON Listelerini düzenle');
  });

  it('formdan vazgeçilince hiçbir şey değişmez; geri tuşu her adımda yalnızca açık sayfayı kapatır', async () => {
    const { journal } = start(PLACE_HASH, two);
    const before = journal();
    await tap(text.addToList);
    await tap(text.create);
    await type('Yarım');
    await closeByBack();
    expect(dialog()?.textContent).toContain('Yazdıkların silinsin mi?');
    await tap('Yazdıklarımı sil');
    expect(dialogTitle()).toBe('Listelerin');
    await closeByBack();
    expect(dialog()).toBeNull();
    expect([journal() === before, hash(), focused()]).toEqual([true, PLACE_HASH, 'BUTTON Listeye ekle']);
    // Seçim sayfası yeniden açılıp kapanınca form kendiliğinden gelmez.
    await tap(text.addToList);
    await closeByBack();
    expect(dialog()).toBeNull();
  });

  it('listenin adı ve kimliği hiçbir dış adrese yazılmaz', () => {
    start(PLACE_HASH, { [A]: { name: 'Gizlilistem', color: 'teal', items: [PLACE] } });
    const outside = all('a').map(({ attributes }) => attributes.get('href') ?? '').filter((href) => !href.startsWith('#/'));
    expect(outside.some((href) => href.includes('/issues/new'))).toBe(true);
    expect(outside.filter((href) => /gizli|liste|lmja3k9z0/i.test(decodeURIComponent(href)))).toEqual([]);
  });
});

describe('defter hazır değilken', () => {
  const lists = { [A]: { name: 'Çocuklarla', color: 'teal' as const, items: [PLACE] } };
  const mutating = [text.create, text.edit, text.addToList, text.editLists, strings.ranking.create, strings.ranking.open];
  const drawn = () => mutating.filter((name) => target(name) !== undefined);

  it.each([['#/listeler', 'Listelerim'], [`#/liste/${A}`, 'Liste'], ['#/liste/tekrar', 'Tekrar giderim']])(
    '%s yüklenirken yalnızca başlık çizilir, “bulunamadı” yazmaz',
    (address, title) => {
      open(address, LOADING_STATE);
      expect([texts('h1'), all('li').length, all('p').length, drawn()]).toEqual([[title], 0, 0, []]);
    },
  );

  it('kayıt sayfasında defter yüklenirken bölüm çizilmez', () => {
    open(PLACE_HASH, LOADING_STATE);
    expect(texts('h2')).not.toContain('LİSTELERİN');
  });

  it('dosya okunamadıysa başlık ve bildirim; değiştiren düğme yoktur', async () => {
    start('#/listeler', {}, {}, 'load-failed');
    for (const [address, title] of [['#/listeler', 'Listelerim'], [`#/liste/${A}`, 'Liste'], ['#/liste/tekrar', 'Tekrar giderim']]) {
      await enterAddress(address);
      expect([texts('h1'), texts('p'), all('li').length, drawn()], address).toEqual([[title], [strings.journal.notices['load-failed'], ''], 0, []]);
      expect(all('button').map((node) => node.textContent || node.attributes.get('aria-label')), address).toEqual([strings.nav.back, strings.journal.retryLoad]);
    }
    await enterAddress(PLACE_HASH);
    expect(texts('h2')).not.toContain('LİSTELERİN');
    expect(drawn()).toEqual([]);
  });

  it('geçiş kopyası yazılamadıysa listeler okunur, değiştiren düğme yoktur', async () => {
    start('#/listeler', lists, {}, 'migration-blocked');
    expect(texts('li')[0]).toBe('Çocuklarla1 kayıt · Elazığ');
    expect(shown()).toContain(strings.journal.notices['migration-blocked']);
    expect(drawn()).toEqual([]);
    await enterAddress(`#/liste/${A}`);
    expect([all('li').length, drawn()]).toEqual([1, []]);
    expect(shown()).toContain(strings.journal.notices['migration-blocked']);
    await enterAddress(PLACE_HASH);
    expect(texts('h2')).toContain('LİSTELERİN');
    expect(drawn()).toEqual([]);
    // Hiç listede olmayan kayıtta bölüm çizilmez.
    await enterAddress('#/il/23/yer/23-hazar-golu');
    expect(texts('h2')).not.toContain('LİSTELERİN');
  });

  it('kaydetme kapalıyken boş hâller olmayan düğmeye yönlendirmez', async () => {
    const notice = strings.journal.notices['migration-blocked'];
    start('#/listeler', {}, {}, 'migration-blocked');
    expect(texts('p')).toEqual([notice, 'Henüz listen yok.']);
    await enterAddress('#/liste/tekrar');
    expect(texts('p')).toEqual([notice, text.againEmpty]);
    cleanup.splice(0).forEach((run) => run());
    start(`#/liste/${A}`, { [A]: { name: 'Çocuklarla', color: 'teal' } }, {}, 'migration-blocked');
    expect(texts('p')).toEqual([notice, 'Bu liste boş.']);
  });
});
