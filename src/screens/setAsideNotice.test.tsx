// Bozuk defter uyarısı: açılış ekranında (Yakınımda), uyarıdaki "Eski kopyalar" bağlantısı ve Defterim'deki kalıcı ipucu.
import { act } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { manageApps, openApp, shown, wait } from './app.testHelper';
import { descendants, parseMarkup, textOf, type Element } from './a11yRules.testHelper';
import { mount, page } from './dom.testHelper';
import { NearbyScreen } from './NearbyScreen';
import { JournalNotice } from '../components/JournalNotice';
import { corruptFileName, keptCopyFileName, olderCopyFileName } from '../lib/journal/copies';
import { createJournalController, readyState, type JournalNotice as Notice } from '../lib/journal/controller';
import { EMPTY_JOURNAL, addVisit, serializeJournal, type Journal } from '../lib/journal/model';
import { JournalProvider } from '../lib/journal/react';
import { CURRENT_FILE, createJournalStorage, createMemoryAdapter } from '../lib/journal/storage';
import { IDLE_STATE, type LocationState } from '../lib/location/controller';
import { LocationProvider } from '../lib/location/react';
import { COPIES_ROUTE, formatRoute } from '../lib/route';
import { strings } from '../strings';

vi.mock('../data/districts', () => ({ loadDistricts: () => Promise.resolve(null), peekDistricts: () => null }));

const { notices, setAsideHint } = strings.journal;
const COPIES_HREF = formatRoute(COPIES_ROUTE);
const LOSS: Notice[] = ['corrupt-set-aside', 'load-failed', 'migration-blocked'];
const RECOVERED: Notice[] = ['from-new', 'from-previous'];
const ALL_NOTICES = [...LOSS, ...RECOVERED];

const located: LocationState = {
  ...IDLE_STATE,
  status: 'ready',
  position: { lat: 38.6748, lon: 39.2225, accuracy: 12, at: new Date(2026, 11, 22, 10, 52).getTime() },
};

const nearby = (notice: Notice | null, location: LocationState = IDLE_STATE) =>
  parseMarkup(
    renderToStaticMarkup(
      <JournalProvider initialState={readyState(EMPTY_JOURNAL, notice)}>
        <LocationProvider initialState={location}>
          <NearbyScreen />
        </LocationProvider>
      </JournalProvider>,
    ),
  );

const links = (root: Element) => descendants(root).filter((item) => item.tag === 'a' && item.attrs.href === COPIES_HREF);
const paragraphs = (root: Element) => descendants(root).filter((item) => item.tag === 'p').map(textOf);
const main = (root: Element) => descendants(root).find((item) => item.tag === 'main') as Element;
// <main> içindeki sıra: başlıktan hemen sonraki öğe.
const afterHeader = (root: Element) => main(root).children[1] as Element;

describe('Yakınımda: açılış uyarısı', () => {
  it.each(LOSS)('%s: uyarı, konum varken de yokken de başlığın hemen altındadır', (notice) => {
    for (const location of [IDLE_STATE, located, { ...IDLE_STATE, status: 'denied' as const }]) {
      const root = nearby(notice, location);
      expect((main(root).children[0] as Element).tag).toBe('header');
      expect(textOf(afterHeader(root))).toContain(notices[notice]);
      expect(paragraphs(root).filter((text) => text === notices[notice])).toHaveLength(1);
    }
  });

  it.each([...RECOVERED, null])('%s: uyarı çizilmez', (notice) => {
    const text = textOf(nearby(notice, located));
    for (const other of ALL_NOTICES) {
      expect(text).not.toContain(notices[other]);
    }
    expect(links(nearby(notice))).toEqual([]);
  });

  it('corrupt-set-aside: “Eski kopyalar” bağlantısı en az 48 pikseldir', () => {
    const [link, ...rest] = links(nearby('corrupt-set-aside'));
    expect(rest).toEqual([]);
    expect(link.attrs.href).toBe('#/eski-kopyalar');
    expect(textOf(link)).toBe(strings.copies.title);
    expect(link.attrs.class).toContain('min-h-touch-min');
  });

  it('load-failed: “Yeniden dene” düğmesi ve boş durum satırı vardır', () => {
    const items = descendants(afterHeader(nearby('load-failed')));
    expect(items.filter((item) => item.tag === 'button').map(textOf)).toEqual([strings.journal.retryLoad]);
    expect(items.filter((item) => item.attrs.role === 'status')).toHaveLength(1);
  });
});

describe('JournalNotice: “Eski kopyalar” bağlantısı', () => {
  const draw = (notice: Notice, textId?: string) =>
    parseMarkup(
      renderToStaticMarkup(
        <JournalProvider initialState={readyState(EMPTY_JOURNAL, notice)}>
          <JournalNotice textId={textId} />
        </JournalProvider>,
      ),
    );

  it.each(ALL_NOTICES)('%s: bağlantı yalnız kenara ayrılan dosyada vardır; kimlik yalnız metindedir', (notice) => {
    const root = draw(notice, 'neden');
    expect(links(root)).toHaveLength(notice === 'corrupt-set-aside' ? 1 : 0);
    expect(descendants(root).filter((item) => item.attrs.id === 'neden').map(textOf)).toEqual([notices[notice]]);
  });
});

describe('Defterim: ayrılan dosya ipucu', () => {
  manageApps();

  const CORRUPT = corruptFileName(1797230000000, 0);
  const NOT_CORRUPT = [keptCopyFileName(1797240000000, 0), olderCopyFileName(3, 1797220000000, 0)];

  // Defterim'i, verilen kopya dosyaları olan bir depoyla açar.
  async function open(copies: string[], { journal = EMPTY_JOURNAL, notice, fails = false }: { journal?: Journal; notice?: Notice; fails?: boolean } = {}) {
    const files = createMemoryAdapter(Object.fromEntries(copies.map((name) => [name, serializeJournal(EMPTY_JOURNAL)])));
    const storage = createJournalStorage(files);
    const list = vi.spyOn(storage, 'listCopies');
    if (fails) {
      list.mockRejectedValue(new Error('okunamıyor'));
    }
    const controller = createJournalController({ storage, initialState: readyState(journal, notice) });
    await openApp('#/defterim', { around: (app) => <JournalProvider controller={controller}>{app}</JournalProvider> });
    await wait(500);
    return list;
  }
  const times = (part: string) => shown().split(part).length - 1;

  it('metin', () => {
    expect(setAsideHint).toBe(
      'Daha önce okunamayan bir kayıt dosyası ayrılmıştı; defterin bu yüzden boş olabilir. Dosya “Eski kopyalar” ekranında duruyor.',
    );
  });

  it.each([undefined, ...RECOVERED])('boş defter ve ayrılan dosya (uyarı: %s): ipucu ve bağlantı', async (notice) => {
    await open([CORRUPT, ...NOT_CORRUPT], { notice });
    expect(times(setAsideHint)).toBe(1);
    const link = document.querySelectorAll('a');
    expect([...link].filter((node) => node.getAttribute('href') === COPIES_HREF).map((node) => node.textContent)).toEqual([strings.copies.title]);
  });

  it.each([
    ['gidilen kayıt', addVisit(EMPTY_JOURNAL, 'yer', '23-harput-kalesi', '2026-10-01')],
    ['yalnızca istek', { ...EMPTY_JOURNAL, entries: { 'yer:23-hazar-golu': { wish: '2026-10-07' } } } as Journal],
    ['yalnızca gezi', { ...EMPTY_JOURNAL, trips: { g1: { name: 'Bahar', start: '2026-05-01', end: '2026-05-02' } } } as Journal],
    ['yalnızca hedef', { ...EMPTY_JOURNAL, goals: { 2026: { provinces: 8 } } } as Journal],
  ])('%s varsa ipucu yoktur ve kopya listesi okunmaz', async (_name, journal) => {
    const list = await open([CORRUPT], { journal });
    expect(times(setAsideHint)).toBe(0);
    expect(list).not.toHaveBeenCalled();
  });

  it.each([
    ['kopya yok', []],
    ['yalnızca kept ve older', NOT_CORRUPT],
  ])('%s: ipucu yoktur', async (_name, copies) => {
    const list = await open(copies);
    expect(list).toHaveBeenCalled();
    expect(times(setAsideHint)).toBe(0);
  });

  it('liste okunamazsa ipucu da hata da çizilmez', async () => {
    const list = await open([CORRUPT], { fails: true });
    expect(list).toHaveBeenCalled();
    expect(times(setAsideHint)).toBe(0);
    expect(shown()).toContain(strings.journal.emptyTitle);
    expect(shown()).not.toContain('okunamıyor');
  });

  it.each(LOSS)('%s uyarısı ekrandayken ipucu yoktur ve liste okunmaz', async (notice) => {
    const list = await open([CORRUPT], { notice });
    expect(times(notices[notice])).toBe(1);
    expect(times(setAsideHint)).toBe(0);
    expect(list).not.toHaveBeenCalled();
  });
});

describe('oturum içinde kalkış', () => {
  manageApps();

  it('Defterim’deki ipucu bir kayıt işaretlenince kalkar', async () => {
    const storage = createJournalStorage(createMemoryAdapter({ [corruptFileName(1797230000000, 0)]: 'bozuk' }));
    const controller = createJournalController({ storage, initialState: readyState(EMPTY_JOURNAL) });
    await openApp('#/defterim', { around: (app) => <JournalProvider controller={controller}>{app}</JournalProvider> });
    await wait(500);
    expect(shown()).toContain(setAsideHint);
    await act(async () => controller.setWish('yer', '23-hazar-golu', true));
    await wait(500);
    expect(shown()).not.toContain(setAsideHint);
  });

  it('Yakınımda’daki uyarı geri yüklemeden sonra kalkar', async () => {
    const controller = createJournalController({ storage: createJournalStorage(createMemoryAdapter({ [CURRENT_FILE]: 'bozuk' })) });
    const unmount = mount(
      <JournalProvider controller={controller}>
        <LocationProvider initialState={IDLE_STATE}>
          <NearbyScreen />
        </LocationProvider>
      </JournalProvider>,
    );
    await wait(500);
    expect(page.textContent).toContain(notices['corrupt-set-aside']);
    await act(async () => void (await controller.replaceJournal(addVisit(EMPTY_JOURNAL, 'yer', '23-harput-kalesi', '2026-10-01'))));
    await wait(500);
    expect(page.textContent).not.toContain(notices['corrupt-set-aside']);
    unmount();
    controller.dispose();
  });
});
