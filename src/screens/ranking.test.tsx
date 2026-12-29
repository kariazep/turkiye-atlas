// Sıralama ekranı, Listelerim'deki "SIRALAMALARIN" ile kapsam seçimi ve liste sayfasındaki "Sırala": çizilen hâller,
// yanıtlar, yazma, odak ve çift dokunuş. Gerçek react-dom istemcisi küçük bir DOM taklidiyle çalışır.
import { act } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FakeNode, browserBack, enterAddress, mount, page } from './dom.testHelper';
import { MarkSheetProvider } from '../components/MarkSheet';
import { atlasByPlate } from '../data/atlas/index.ts';
import { provinces } from '../data/provinces';
import { LOADING_STATE, createJournalController, readyState, type JournalState } from '../lib/journal/controller';
import type { Journal, JournalRecord, Rating, RecordList } from '../lib/journal/model';
import { upperKey } from '../lib/journal/ranking';
import { JournalProvider } from '../lib/journal/react';
import { journalWith } from '../lib/journal/sampleJournal.testHelper';
import { createJournalStorage, createMemoryAdapter } from '../lib/journal/storage';
import { JournalViewProvider } from '../lib/journalViewState';
import { NavigationProvider, useNavigation } from '../lib/navigation';
import { closeOpenOverlay } from '../lib/overlay';
import { strings } from '../strings';
import { ListScreen } from './ListScreen';
import { ListsScreen } from './ListsScreen';
import { ListRankingScreen, RankingScreen } from './RankingScreen';

const text = strings.ranking;
const HASH = '#/siralama/yer/kale';
const SCOPE = 'yer:kale';
const LIST = 'lmja3k9z0';
const LIST_HASH = `#/siralama/liste/${LIST}`;

const records = Object.values(atlasByPlate).flatMap(({ province, places, foods }) => [
  ...places.map(({ id, name, kind }) => ({ key: `yer:${id}`, name, kind: kind as string, province: provinces[province - 1].name })),
  ...foods.map(({ id, name, category }) => ({ key: `lezzet:${id}`, name, kind: category as string, province: provinces[province - 1].name })),
]);
const castles = records.filter(({ key, kind }) => key.startsWith('yer:') && kind === 'kale');
const [A, B, C, D] = castles.map(({ key }) => key);
const [DISH, DISH_2] = records.filter(({ kind }) => kind === 'yemek').map(({ key }) => key);
const [LAKE] = records.filter(({ kind }) => kind === 'gol').map(({ key }) => key);
const nameOf = (key: string) => records.find((record) => record.key === key)?.name ?? '';
const keyOf = (name: string) => records.find((record) => record.name === name)?.key ?? '';
const provinceOf = (key: string) => records.find((record) => record.key === key)?.province ?? '';

// Son puanı sırayla azalan ziyaretler: soruların sırası verilen sıradır.
const rated = (keys: readonly string[]): Record<string, JournalRecord> =>
  journalWith(Object.fromEntries(keys.map((key, index) => [key, [{ date: '2026-06-02', rating: Math.max(5 - index, 1) as Rating }]]))).entries;
const listed = (items: readonly string[], name = 'Kebaplarım'): Record<string, RecordList> => ({ [LIST]: { name, color: 'brown', items } });

let cleanup: (() => void)[] = [];

function Current() {
  const { route } = useNavigation();
  switch (route.name) {
    case 'list':
      return <ListScreen key={route.id} id={route.id} />;
    case 'ranking':
      return <RankingScreen key={`${route.kind}/${route.sub}`} kind={route} />;
    case 'listRanking':
      return <ListRankingScreen key={route.id} id={route.id} />;
    default:
      return <ListsScreen />;
  }
}

function open(hash: string, state: JournalState) {
  const controller = createJournalController({ storage: createJournalStorage(createMemoryAdapter()), initialState: state });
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
  return { controller, journal: () => controller.getState().journal, changes: () => changes };
}
const start = (hash: string, entries: Record<string, JournalRecord>, root: Partial<Journal> = {}, notice?: JournalState['notice']) =>
  open(hash, readyState({ schemaVersion: 4, ...root, entries }, notice));

const wait = (ms: number) => act(async () => void vi.advanceTimersByTime(ms));
beforeEach(() => {
  vi.useFakeTimers({ now: new Date(2026, 11, 23, 12) });
});
afterEach(() => {
  cleanup.forEach((run) => run());
  cleanup = [];
  vi.useRealTimers();
});

const dialog = () => page.querySelector('dialog');
const main = () => page.querySelector('main');
const all = (tag: string) => (dialog() ?? main() ?? page).descendants().filter((node) => node.nodeName === tag.toUpperCase());
const texts = (tag: string) => all(tag).map((node) => node.textContent);
// Üst satırın yalnızca simge taşıyan düğmeleri dışında.
const buttons = () => texts('button').filter(Boolean);
const shown = () => main()?.textContent ?? '';
const hash = () => window.location.hash;
const focused = () => `${page.activeElement.nodeName} ${page.activeElement.textContent}`;
const label = (node: FakeNode) => node.attributes.get('aria-label') ?? node.textContent;
const target = (name: string): FakeNode | undefined =>
  (dialog() ?? page).descendants().find((node) => /^(BUTTON|A)$/.test(node.nodeName) && (node.textContent === name || label(node) === name));
const touch = (name: string) =>
  act(async () => {
    const found = target(name);
    expect(found, name).toBeDefined();
    found?.focus();
    found?.dispatch('click');
  });
async function tap(name: string) {
  await wait(350);
  await touch(name);
  await wait(0);
  await wait(350);
}

// Soru ekranının iki seçeneği (yukarıdan aşağıya).
const options = () => all('button').filter((node) => (node.attributes.get('class') ?? '').includes('py-5'));
const optionKeys = () => options().map((node) => keyOf(node.descendants().find(({ nodeName }) => nodeName === 'SPAN')?.textContent ?? ''));
const order = () => all('ol').flatMap((list) => list.childNodes.map((row) => row.textContent));
async function prefer(truth: readonly string[]) {
  const [first, second] = optionKeys();
  const better = truth.indexOf(first) < truth.indexOf(second) ? 0 : 1;
  await tap(label(options()[better]));
}

describe('soru', () => {
  const meta = (key: string, rating: number) => `${provinceOf(key)} · ${rating}/5 · 02.06.2026`;

  it('üst etikette kapsam ve soru sayısı, iki aynı görünümlü düğme, “Eşit”, “Sonra devam et” ve şimdiki sıra', () => {
    start(HASH, rated([A, B, C]));
    expect(texts('h1')).toEqual(['Hangisi daha iyiydi?']);
    expect(texts('p')).toEqual(['KALELER · 1. SORU, EN ÇOK 1']);
    const [first, second] = options();
    expect(optionKeys()).toEqual(upperKey(A, B) === A ? [A, B] : [B, A]);
    expect(first.attributes.get('class')).toBe(second.attributes.get('class'));
    expect(first.parentNode?.attributes.get('class')).toContain('auto-rows-fr');
    expect(first.parentNode?.attributes.get('class')).not.toMatch(/grid-cols|flex-row/);
    expect(options().map(({ textContent }) => textContent).sort()).toEqual([`${nameOf(A)}${meta(A, 5)}`, `${nameOf(B)}${meta(B, 4)}`].sort());
    expect(buttons().slice(2)).toEqual(['Eşit', 'Sonra devam et']);
    expect(texts('h2')).toEqual(['ŞİMDİKİ SIRA']);
    expect(order()).toEqual([`1.${nameOf(A)}`]);
  });

  it('düğmenin okunuşu ad, il, puan ve tarihi söyler; puan yoksa anılmaz, tarih bilinmiyorsa söylenir', () => {
    start(HASH, { ...rated([A]), [B]: { visits: [{}] } });
    expect(options().map(label).sort()).toEqual(
      [`${nameOf(A)}, ${provinceOf(A)}, 5 puan, 02.06.2026`, `${nameOf(B)}, ${provinceOf(B)}, Tarihi bilinmiyor`].sort(),
    );
    expect(shown()).toContain(`${provinceOf(B)} · Tarihi bilinmiyor`);
    expect(shown()).not.toMatch(/undefined|null|NaN/);
  });

  it('kendi yerinin düğmesi, görünen satır gibi “Senin eklediğin” diye de okunur', () => {
    const own = 'yer:kmja3kb12';
    start(HASH, { ...rated([A]), [own]: { visits: [{}] } }, { own: { [own]: { name: 'Dedemin kalesi', province: 23, kind: 'kale' } } });
    expect(options().map(label).sort()).toEqual(
      [`${nameOf(A)}, ${provinceOf(A)}, 5 puan, 02.06.2026`, 'Dedemin kalesi, Senin eklediğin, Elazığ, Tarihi bilinmiyor'].sort(),
    );
    expect(shown()).toContain('Dedemin kalesiSenin eklediğin · Elazığ · Tarihi bilinmiyor');
  });

  it('bütün sorular yanıtlanınca sıra dosyada ve ekranda aynıdır; her yerleşen kayıt hemen yazılır', async () => {
    const truth = [D, B, A, C];
    const { journal, changes } = start(HASH, rated([A, B, C, D]));
    const before = journal().entries;
    await prefer(truth);
    expect(journal().rankings).toEqual({ [SCOPE]: [B, A] });
    expect(changes()).toBe(1);
    expect(texts('p')).toEqual(['KALELER · 1. SORU, EN ÇOK 2']);
    for (let guard = 0; guard < 10 && texts('h1')[0] === text.question; guard += 1) {
      await prefer(truth);
    }
    expect(journal().rankings).toEqual({ [SCOPE]: truth });
    expect(changes()).toBe(3);
    expect(texts('h1')).toEqual(['Kaleler']);
    expect(order().map((row) => row.startsWith('1.') ? row.includes(nameOf(D)) : null)[0]).toBe(true);
    expect(journal().entries).toBe(before);
  });

  it('“Eşit” denen kayıt ötekinin hemen altına yerleşir', async () => {
    const { journal } = start(HASH, rated([A, B, C]), { rankings: { [SCOPE]: [A, B] } });
    await tap(text.resume);
    // İki kayıtlı sıranın ortası ikincidir.
    expect(optionKeys().sort()).toEqual([B, C].sort());
    await tap('Eşit');
    expect(journal().rankings).toEqual({ [SCOPE]: [A, B, C] });
  });

  it('yanıttan sonra odak yeni sorunun, sonunda sonucun başlığına geçer', async () => {
    start(HASH, rated([A, B, C]));
    await tap(label(options()[0]));
    expect(focused()).toBe('H1 Hangisi daha iyiydi?');
    const described = page.activeElement.attributes.get('aria-describedby');
    expect(page.descendants().find(({ attributes }) => attributes.get('id') === described)?.textContent).toBe('KALELER · 1. SORU, EN ÇOK 2');
    await tap('Eşit');
    expect(focused()).toBe('H1 Kaleler');
  });

  it('çift dokunuş iki yanıt sayılmaz: ikincisi sonraki soruya ya da sonuca düşmez', async () => {
    const { journal, changes } = start(HASH, rated([A, B, C]));
    // Ekranı açan dokunuşun ikincisi de sayılmaz.
    await touch(label(options()[0]));
    expect(changes()).toBe(0);
    await wait(350);
    await touch(label(options()[0]));
    await wait(100);
    await touch('Eşit');
    expect(changes()).toBe(1);
    expect(journal().rankings?.[SCOPE]).toHaveLength(2);
    await wait(350);
    await touch('Eşit');
    // Sonuçta aynı yerdeki bağlantı ve düğmeler de kısa süre bekler.
    await touch(label(all('a').find(({ attributes }) => attributes.get('href')?.includes('/yer/')) as FakeNode));
    expect(hash()).toBe(HASH);
    await touch(text.askAgainSpoken(nameOf(A)));
    expect(changes()).toBe(2);
    expect(texts('h1')).toEqual(['Kaleler']);
  });

  it('“Sonra devam et”: yerleşenler dosyadadır, yarım kaydın yanıtı değildir; dönünce o kayıt baştan sorulur', async () => {
    const { journal } = start(HASH, rated([A, B, C, D]), { rankings: { [SCOPE]: [A, B, C] } });
    await tap(text.resume);
    const asked = optionKeys();
    await tap(label(options()[0]));
    expect(texts('p')).toEqual(['KALELER · 2. SORU, EN ÇOK 2']);
    await tap(text.later);
    expect(journal().rankings).toEqual({ [SCOPE]: [A, B, C] });
    expect(texts('h1')).toEqual(['Kaleler']);
    expect(focused()).toBe('H1 Kaleler');
    expect(shown()).toContain('1 kayıt sırada değil');
    await enterAddress('#/listeler');
    expect(shown()).toContain("4 kaydın 3'ü sıralı");
    await browserBack(HASH);
    await tap(text.resume);
    expect(optionKeys()).toEqual(asked);
    expect(texts('p')).toEqual(['KALELER · 1. SORU, EN ÇOK 2']);
  });

  it('hiç yanıt vermeden bırakınca dosyaya bir şey yazılmaz', async () => {
    const { journal, changes } = start(HASH, rated([A, B, C]));
    await tap(text.later);
    expect([changes(), journal().rankings]).toEqual([0, undefined]);
    expect(shown()).toContain('3 kayıt sırada değil');
    expect(all('ol')).toHaveLength(0);
    expect(target(text.delete)).toBeUndefined();
    await tap(text.resume);
    expect(texts('p')).toEqual(['KALELER · 1. SORU, EN ÇOK 1']);
  });

  it('soru sürerken defter değişirse eski yanıt kullanılmaz', async () => {
    const { controller } = start(HASH, rated([A, B, C, D]), { rankings: { [SCOPE]: [A, B, C] } });
    await tap(text.resume);
    await tap(label(options()[0]));
    expect(texts('p')).toEqual(['KALELER · 2. SORU, EN ÇOK 2']);
    // Sıradaki bir kaydın ziyareti gidince sorulan kayıt baştan sorulur.
    await act(async () => controller.removeVisit('yer', A.slice(4), 0));
    expect(texts('p')).toEqual(['KALELER · 1. SORU, EN ÇOK 2']);
    expect(order()).toEqual([`1.${nameOf(B)}`, `2.${nameOf(C)}`]);
    // Sorulan kaydın ziyareti gidince soru kalmaz.
    await act(async () => controller.removeVisit('yer', D.slice(4), 0));
    expect(texts('h1')).toEqual(['Kaleler']);
    expect(shown()).not.toMatch(/undefined|null|NaN/);
  });
});

describe('sonuç', () => {
  const twelve = castles.slice(0, 12).map(({ key }) => key);

  it('numaralı satırlar kayda bağlanır; 10’dan çoksa kalanı düğmeyle gelir ve odak ilk eklenen satıra geçer', async () => {
    start(HASH, rated(twelve), { rankings: { [SCOPE]: twelve } });
    expect(texts('h1')).toEqual(['Kaleler']);
    expect(texts('h2')).toEqual(['İLK 10']);
    expect(order()).toHaveLength(10);
    expect(order()[0]).toBe(`1.${nameOf(A)}${provinceOf(A)} · 5/5 · 02.06.2026${text.askAgain}`);
    expect(all('a').find(({ textContent }) => textContent.startsWith(`2.${nameOf(B)}`))?.attributes.get('href')).toMatch(/^#\/il\/\d+\/yer\//);
    expect(shown()).not.toContain('sırada değil');
    await tap('Hepsini göster');
    expect(order()).toHaveLength(12);
    expect(page.activeElement.textContent).toContain(`11.${nameOf(twelve[10])}`);
    expect(target('Hepsini göster')).toBeUndefined();
    expect(texts('h2')).toEqual(['ŞİMDİKİ SIRA']);
  });

  it('10 kayıtta “Hepsini göster” yoktur; ziyareti silinen kayıt satır olmaz', () => {
    start(HASH, rated(twelve.slice(1, 11)), { rankings: { [SCOPE]: twelve } });
    expect(order()).toHaveLength(10);
    expect(order()[0]).toContain(`1.${nameOf(B)}`);
    expect(target('Hepsini göster')).toBeUndefined();
  });

  it('“Yerini yeniden sor” yalnızca o kaydı çıkarır ve hemen onu sorar', async () => {
    const { journal } = start(HASH, rated([D, A, B, C]), { rankings: { [SCOPE]: [A, B, C] } });
    await tap(text.askAgainSpoken(nameOf(B)));
    expect(journal().rankings).toEqual({ [SCOPE]: [A, C] });
    expect(texts('h1')).toEqual([text.question]);
    expect(focused()).toBe(`H1 ${text.question}`);
    // Sırada olmayan D'nin puanı daha yüksektir; yine de B sorulur.
    expect(optionKeys()).toContain(B);
    expect(optionKeys()).not.toContain(D);
    await tap(label(options()[optionKeys().indexOf(C)]));
    expect(journal().rankings).toEqual({ [SCOPE]: [A, C, B] });
    expect(optionKeys()).toContain(D);
  });

  it('“Sıralamayı sil” iki adımlıdır; silince önceki ekrana dönülür, kayıtlar ve öteki sıralama durur', async () => {
    const entries = rated([A, B]);
    const { journal } = start('#/listeler', entries, { rankings: { [SCOPE]: [A, B], 'yer:gol': [LAKE] } });
    await enterAddress(HASH);
    await tap(text.delete);
    expect(shown()).toContain('Yalnızca sıra silinir; kayıtların ve puanların durur.');
    expect(journal().rankings?.[SCOPE]).toEqual([A, B]);
    await wait(350);
    act(() => void target(text.delete)?.dispatch('click'));
    // Geri gidiş sürerken yalnızca başlık durur: ikinci dokunuş yeni bir sıralama başlatamaz.
    expect([texts('h1'), buttons()]).toEqual([['Kaleler'], []]);
    await wait(0);
    expect(hash()).toBe('#/listeler');
    expect(journal().rankings).toEqual({ 'yer:gol': [LAKE] });
    expect(journal().entries).toEqual(entries);
  });

  it('silme onayının ikinci dokunuşu açılan listenin “Düzenle”sine düşmez; süre geçince düğme çalışır', async () => {
    start(`#/liste/${LIST}`, rated([A, B]), { lists: listed([A, B]), rankings: { [`liste:${LIST}`]: [A, B] } });
    await enterAddress(LIST_HASH);
    await tap(text.delete);
    await touch(text.delete);
    await wait(60);
    expect(hash()).toBe(`#/liste/${LIST}`);
    await touch(strings.lists.edit);
    expect(dialog()).toBeNull();
    await wait(350);
    await touch(strings.lists.edit);
    expect(dialog()?.textContent).toContain(strings.lists.form.editTitle);
  });

  it('satırın bağlantısı, “Yerini yeniden sor” ve sonraki satır birbirine değmez', () => {
    start(HASH, rated([A, B]), { rankings: { [SCOPE]: [A, B] } });
    const rows = all('ol').flatMap(({ childNodes }) => childNodes);
    expect(rows).toHaveLength(2);
    for (const row of rows) {
      const classes = (row.attributes.get('class') ?? '').split(' ');
      expect(classes).toEqual(expect.arrayContaining(['flex-col', 'gap-inline', 'pb-inline']));
      expect(row.childNodes.map(({ nodeName }) => nodeName)).toEqual(['A', 'BUTTON']);
    }
  });

  it('tek adayda soru yoktur, nedeni yazar', () => {
    start(HASH, rated([A]));
    expect(texts('h1')).toEqual(['Kaleler']);
    expect(shown()).toContain('Sıralamak için aynı türden en az iki kaydın olmalı.');
    expect(buttons()).toEqual([]);
  });
});

describe('listenin sıralaması', () => {
  it('kendi adıyla sorulur ve listenin kapsamına yazılır; liste sayfasından “Sırala” ile açılır', async () => {
    const { journal } = start(`#/liste/${LIST}`, rated([DISH, DISH_2, A]), { lists: listed([DISH, DISH_2]) });
    await tap('Sırala');
    expect(hash()).toBe(LIST_HASH);
    expect(texts('p')).toEqual(['KEBAPLARIM · 1. SORU, EN ÇOK 1']);
    await prefer([DISH_2, DISH]);
    expect(journal().rankings).toEqual({ [`liste:${LIST}`]: [DISH_2, DISH] });
    expect(texts('h1')).toEqual(['Kebaplarım']);
    await enterAddress('#/listeler');
    expect(texts('li')[0]).toMatch(/^Kebaplarım2 kayıt · .+ · sıralı$/);
    // Listenin sıralaması "SIRALAMALARIN"da satır olmaz.
    expect(all('ul').some(({ attributes }) => attributes.get('aria-label') === text.listLabel)).toBe(false);
  });

  it('karışık listede sıra görünür, soru sorulmaz, nedeni yazar', async () => {
    start(LIST_HASH, rated([DISH, DISH_2, A]), { lists: listed([DISH, DISH_2, A]), rankings: { [`liste:${LIST}`]: [DISH, DISH_2] } });
    expect(order()).toHaveLength(2);
    expect(shown()).toContain('Bu listede birden çok tür var.');
    expect(shown()).not.toContain(text.askAgain);
    expect(buttons()).toEqual([text.delete]);
    // Sırası olduğu için liste sayfasından yine açılır.
    await enterAddress(`#/liste/${LIST}`);
    expect(target('Sırala')?.nodeName).toBe('A');
  });

  it('sırası olmayan karışık ve tek adaylı listede “Sırala” pasiftir, nedeni bağlıdır; boş ve hazır listede yoktur', async () => {
    const reasonOf = () => {
      const button = target('Sırala');
      expect(button?.attributes.has('disabled')).toBe(true);
      return page.descendants().find(({ attributes }) => attributes.get('id') === button?.attributes.get('aria-describedby'))?.textContent;
    };
    const again = { ...rated([DISH, A]), [B]: { again: true, visits: [{}] } };
    start(`#/liste/${LIST}`, again, { lists: { ...listed([DISH, A]), lmja3k9z1: { name: 'Tek', color: 'navy', items: [A, C] }, lmja3k9z2: { name: 'Boş', color: 'navy' } } });
    expect(reasonOf()).toBe('Bu listede birden çok tür var.');
    await enterAddress('#/liste/lmja3k9z1');
    expect(reasonOf()).toBe('Sıralamak için aynı türden en az iki kaydın olmalı.');
    for (const address of ['#/liste/lmja3k9z2', '#/liste/tekrar']) {
      await enterAddress(address);
      expect(target('Sırala'), address).toBeUndefined();
    }
  });

  it('sıralama silinince liste sayfasına dönülür', async () => {
    const { journal } = start(LIST_HASH, rated([DISH, DISH_2]), { lists: listed([DISH, DISH_2]), rankings: { [`liste:${LIST}`]: [DISH, DISH_2] } });
    await tap(text.delete);
    await tap(text.delete);
    expect(hash()).toBe(`#/liste/${LIST}`);
    expect(journal().rankings).toBeUndefined();
    expect(journal().lists).toEqual(listed([DISH, DISH_2]));
  });

  it('bilinmeyen listenin sıralaması bulunamadığını yazar, Listelerim’e bağlanır', async () => {
    start('#/siralama/liste/lyoktur00', rated([A, B]));
    expect(texts('h1')).toEqual(['Liste']);
    expect(shown()).toContain('Bu liste bulunamadı.');
    await tap("Listelerim'i aç");
    expect(hash()).toBe('#/listeler');
  });
});

describe('Listelerim’de SIRALAMALARIN', () => {
  it('türün satırı sayılarıyla sonucu açar', async () => {
    start('#/listeler', rated([A, B, C]), { rankings: { [SCOPE]: [B, A] } });
    expect(texts('h2')).toEqual(['HAZIR LİSTELER', 'SIRALAMALARIN']);
    expect(texts('li').at(-1)).toBe("Kaleler3 kaydın 2'si sıralı");
    await act(async () => void all('li').at(-1)?.querySelector('a')?.dispatch('click'));
    expect(hash()).toBe(HASH);
    expect(texts('h1')).toEqual(['Kaleler']);
    expect(shown()).toContain('1 kayıt sırada değil');
  });

  it('“Yeni sıralama”: sıralanabilir türler aday sayısıyla, sonra listeler; seçilemeyenin nedeni bağlıdır', async () => {
    start('#/listeler', rated([A, B, LAKE, DISH, DISH_2]), {
      lists: { ...listed([DISH, DISH_2]), lmja3k9z1: { name: 'Karışık', color: 'navy', items: [A, DISH] }, lmja3k9z2: { name: 'Tek', color: 'navy', items: [A] } },
    });
    await tap(text.create);
    expect(texts('h2')).toEqual(['Yeni sıralama']);
    expect(buttons()).toEqual(['Kaleler2 kayıt', 'Yemekler2 kayıt', 'Kebaplarım2 kayıt', 'Karışık2 kayıt', 'Tek1 kayıt', 'Kapat']);
    const disabled = all('button').filter(({ attributes }) => attributes.has('disabled'));
    const reasons = disabled.map(({ attributes }) => all('p').find((node) => node.attributes.get('id') === attributes.get('aria-describedby'))?.textContent);
    expect(reasons).toEqual([text.obstacles.mixed, text.obstacles.few]);
    // Türler bölümünün altında neden bir türün eksik olabileceği yazar.
    expect(texts('p')).toHaveLength(3);
    await tap('Yemekler2 kayıt');
    expect(dialog()).toBeNull();
    expect(hash()).toBe('#/siralama/lezzet/yemek');
    expect(texts('p')).toEqual(['YEMEKLER · 1. SORU, EN ÇOK 1']);
  });

  it('listeden seçilir; geri tuşu yalnızca sayfayı kapatır', async () => {
    const { changes } = start('#/listeler', rated([DISH, DISH_2]), { lists: listed([DISH, DISH_2]) });
    await tap(text.create);
    await act(async () => void expect(closeOpenOverlay()).toBe(true));
    await wait(0);
    expect([dialog(), hash()]).toEqual([null, '#/listeler']);
    expect(focused()).toBe('BUTTON Yeni sıralama');
    await tap(text.create);
    await tap('Kebaplarım2 kayıt');
    expect(hash()).toBe(LIST_HASH);
    expect(changes()).toBe(0);
  });

  it('sıralanacak tür yoksa sayfa nedenini yazar', async () => {
    start('#/listeler', {});
    await tap(text.create);
    expect(texts('p')).toEqual([text.obstacles.few]);
    expect(buttons()).toEqual(['Kapat']);
  });
});

describe('defter hazır değilken', () => {
  it.each([[HASH, 'Kaleler'], [LIST_HASH, 'Liste']])('%s yüklenirken yalnızca başlık çizilir', (address, title) => {
    open(address, LOADING_STATE);
    expect([texts('h1'), texts('p'), buttons()]).toEqual([[title], [], []]);
  });

  it('dosya okunamadıysa başlık ve bildirim; değiştiren düğme yoktur', async () => {
    start(HASH, {}, {}, 'load-failed');
    for (const [address, title] of [[HASH, 'Kaleler'], [LIST_HASH, 'Liste']]) {
      await enterAddress(address);
      expect([texts('h1'), texts('p'), buttons()]).toEqual([[title], [strings.journal.notices['load-failed'], ''], [strings.journal.retryLoad]]);
    }
  });

  it('kaydetme kapalıysa sıra okunur, soru ve silme yoktur', async () => {
    start(HASH, rated([A, B, C, DISH, DISH_2]), { rankings: { [SCOPE]: [B, A] }, lists: listed([DISH, DISH_2]) }, 'migration-blocked');
    expect(order()).toHaveLength(2);
    expect(shown()).toContain(strings.journal.notices['migration-blocked']);
    expect(shown()).toContain('1 kayıt sırada değil');
    expect(buttons()).toEqual([]);
    await enterAddress('#/listeler');
    expect(texts('li').at(-1)).toBe("Kaleler3 kaydın 2'si sıralı");
    expect(target(text.create)).toBeUndefined();
    await enterAddress(`#/liste/${LIST}`);
    expect(target('Sırala')).toBeUndefined();
    await enterAddress(LIST_HASH);
    expect(texts('h1')).toEqual(['Kebaplarım']);
  });
});
