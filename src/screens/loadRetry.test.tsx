// Okunamayan defter dosyası: uyarının altındaki "Yeniden dene". Gerçek denetleyici ve depo, bellekteki dosyayla.
import { act } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { all, manageApps, openApp, tap as tapByName, target } from './app.testHelper';
import { FakeNode, mount, page } from './dom.testHelper';
import { JournalNotice } from '../components/JournalNotice';
import { Screen } from '../components/Screen';
import { createJournalController, type JournalController } from '../lib/journal/controller';
import { EMPTY_JOURNAL, addVisit, parseJournalFile, serializeJournal } from '../lib/journal/model';
import { JournalProvider } from '../lib/journal/react';
import { CURRENT_FILE, createJournalStorage, createMemoryAdapter } from '../lib/journal/storage';
import { JOURNAL_ROUTE, formatRoute } from '../lib/route';
import { strings } from '../strings';

vi.mock('../data/districts', () => ({ loadDistricts: () => Promise.resolve(null), peekDistricts: () => null }));

const { journal: text } = strings;
const SAVED = serializeJournal(addVisit(EMPTY_JOURNAL, 'yer', '23-harput-kalesi', '2026-10-01'));

let cleanup = () => {};
afterEach(() => {
  cleanup();
  cleanup = () => {};
});

// Okuması "heals" çağrılana kadar hata veren defter dosyası.
async function open() {
  const files = createMemoryAdapter({ [CURRENT_FILE]: SAVED });
  const read = files.readText;
  const reads = vi.spyOn(files, 'readText').mockImplementation(() => Promise.reject(new Error('okunamıyor')));
  const writes = [vi.spyOn(files, 'writeText'), vi.spyOn(files, 'rename'), vi.spyOn(files, 'remove')];
  const controller: JournalController = createJournalController({ storage: createJournalStorage(files) });
  const unmount = mount(
    <JournalProvider controller={controller}>
      <main tabIndex={-1}>
        <JournalNotice />
        <a href="#baska">başka denetim</a>
      </main>
    </JournalProvider>,
  );
  cleanup = () => {
    unmount();
    controller.dispose();
  };
  await act(async () => {});
  return {
    files,
    controller,
    reads,
    writeCount: () => writes.reduce((sum, spy) => sum + spy.mock.calls.length, 0),
    heals: () => void reads.mockImplementation(read),
  };
}

const find = (test: (node: FakeNode) => boolean) => page.descendants().find(test);
const button = () => find((node) => node.nodeName === 'BUTTON') as FakeNode;
const statusLine = () => find((node) => node.attributes.get('role') === 'status') as FakeNode;
// Kutu, düğme ve durum satırını saran öğenin sınıfları: aralığı gap değil bunlar verir.
const spacing = () => {
  const holder = (child: FakeNode) => find((node) => node.childNodes.includes(child)) as FakeNode;
  const wrapper = holder(statusLine());
  const classes = (node: FakeNode) => (node.attributes.get('class') ?? '').split(' ');
  return {
    boxGap: classes(holder(wrapper)).some((name) => name.startsWith('gap-')),
    button: classes(button()).includes('mt-inline'),
    status: classes(wrapper).includes('mt-inline'),
    hidden: [wrapper, statusLine()].some((node) => node.attributes.has('hidden') || classes(node).includes('hidden')),
  };
};
const tap = () =>
  act(async () => {
    button().focus();
    button().dispatch('click');
  });

describe('okunamayan defter: “Yeniden dene”', () => {
  it('uyarı, 48 pikselik düğme ve boş duran durum satırıyla gelir', async () => {
    await open();
    expect(page.textContent).toContain(text.notices['load-failed']);
    expect(button().textContent).toBe(text.retryLoad);
    expect(button().attributes.get('class')).toContain('min-h-touch');
    expect(statusLine().textContent).toBe('');
    // Boş durum satırı yer açmaz: düğmenin altında yalnız kutunun iç boşluğu kalır.
    expect(spacing()).toEqual({ boxGap: false, button: true, status: false, hidden: false });
  });

  it('okuma düzelince uyarı kalkar, odak ana bölgeye geçer ve sonraki değişiklik diske yazılır', async () => {
    const app = await open();
    // Boş defterde kalan değişiklik (bekleyen not da), okunan defterin üzerine yazılmaz.
    act(() => app.controller.setWish('yer', '23-buzluk-magarasi', true));
    act(() => void app.controller.addVisit('yer', '23-buzluk-magarasi'));
    act(() => app.controller.updateVisit('yer', '23-buzluk-magarasi', 0, { note: 'bekleyen not' }));
    app.heals();
    await tap();
    await act(async () => expect(await app.controller.flush()).toEqual(app.controller.getState().journal));
    expect(button()).toBeUndefined();
    expect(page.textContent).not.toContain(text.notices['load-failed']);
    expect(document.activeElement).toBe(find((node) => node.nodeName === 'MAIN'));
    expect(app.controller.getState()).toMatchObject({ notice: null, saveState: 'idle', undoable: null });
    expect(app.writeCount()).toBe(0);
    expect(app.files.files.get(CURRENT_FILE)).toBe(SAVED);

    await act(async () => {
      app.controller.setWish('yer', '23-buzluk-magarasi', true);
      await app.controller.flush();
    });
    const { entries } = parseJournalFile(app.files.files.get(CURRENT_FILE) as string).journal;
    expect(Object.keys(entries).sort()).toEqual(['yer:23-buzluk-magarasi', 'yer:23-harput-kalesi']);
  });

  it('yine okunamazsa uyarı kalır, bu duyurulur, kaydetme kapalı kalır ve dosyaya dokunulmaz', async () => {
    const app = await open();
    await tap();
    expect(page.textContent).toContain(text.notices['load-failed']);
    expect(statusLine().textContent).toBe(text.retryLoadFailed);
    expect(statusLine().attributes.get('aria-live')).toBe('polite');
    expect(spacing()).toEqual({ boxGap: false, button: true, status: true, hidden: false });
    expect(button().attributes.has('aria-disabled')).toBe(false);
    await act(async () => {
      app.controller.setWish('yer', '23-buzluk-magarasi', true);
      expect(await app.controller.flush()).toBeNull();
    });
    expect(app.controller.getState().notice).toBe('load-failed');
    expect(app.writeCount()).toBe(0);
    expect([...app.files.files]).toEqual([[CURRENT_FILE, SAVED]]);
  });

  it('yine okunamazsa okunamazken yapılan işaretler ve geri al olduğu gibi kalır', async () => {
    const app = await open();
    act(() => app.controller.setWish('yer', '23-buzluk-magarasi', true));
    act(() => void app.controller.addVisit('yer', '23-harput-kalesi'));
    const before = app.controller.getState();
    expect(Object.keys(before.journal.entries)).toHaveLength(2);
    expect(before.undoable).not.toBeNull();
    await tap();
    expect(app.controller.getState().journal).toBe(before.journal);
    expect(app.controller.getState().undoable).toBe(before.undoable);
    expect(app.controller.getState().saveState).toBe(before.saveState);
    act(() => app.controller.undo());
    expect(Object.keys(app.controller.getState().journal.entries)).toEqual(['yer:23-buzluk-magarasi']);
    expect(app.writeCount()).toBe(0);
  });

  it.each([
    ['gövdeye düşmüşse ana bölgeye geçer', 'BODY', 'MAIN'],
    ['başka bir denetimdeyse orada kalır', 'A', 'A'],
  ])('okuma sürerken odak %s', async (_name, moved, expected) => {
    const app = await open();
    let succeed = () => {};
    app.heals();
    const healed = app.reads.getMockImplementation() as (name: string) => Promise<string>;
    app.reads.mockImplementation((name) => new Promise((resolve) => void (succeed = () => resolve(healed(name)))));
    await tap();
    act(() => (moved === 'BODY' ? page.body : (find((node) => node.nodeName === moved) as FakeNode)).focus());
    await act(async () => succeed());
    expect(button()).toBeUndefined();
    expect(document.activeElement).toBe(find((node) => node.nodeName === expected));
  });

  it('okunan dosyanın kopyası alınamadıysa retryLoad true döner ve uyarı kaydetmenin kapalı olduğunu söyler', async () => {
    const storage = createJournalStorage(createMemoryAdapter());
    vi.spyOn(storage, 'load')
      .mockRejectedValueOnce(new Error('okunamıyor'))
      .mockResolvedValueOnce({ journal: parseJournalFile(SAVED).journal, migration: 'copy-failed' });
    const controller = createJournalController({ storage });
    await controller.load();
    expect(controller.getState().notice).toBe('load-failed');
    expect(await controller.retryLoad()).toBe(true);
    expect(controller.getState().notice).toBe('migration-blocked');
    controller.dispose();
  });

  it('okuma sürerken düğme edilgendir ve ikinci dokunuş ikinci okumayı başlatmaz; önceki sonuç silinir', async () => {
    const app = await open();
    await tap();
    let fail = () => {};
    app.reads.mockClear();
    app.reads.mockImplementation(() => new Promise<string>((_resolve, reject) => void (fail = () => reject(new Error('yine')))));
    await tap();
    expect(button().attributes.get('aria-disabled')).toBe('true');
    expect(button().attributes.has('disabled')).toBe(false);
    expect(statusLine().textContent).toBe('');
    await tap();
    expect(app.reads).toHaveBeenCalledTimes(1);
    await act(async () => fail());
    expect(statusLine().textContent).toBe(text.retryLoadFailed);
    expect(button().attributes.has('aria-disabled')).toBe(false);
  });

  it('defter okunmuşken yeniden okumaz', async () => {
    const app = await open();
    app.heals();
    await tap();
    app.reads.mockClear();
    await act(async () => expect(await app.controller.retryLoad()).toBe(true));
    expect(app.reads).not.toHaveBeenCalled();
  });
});

describe('“Kaydedilemedi.” çubuğu', () => {
  // Uyarı ve çubuk birlikte: ekran gövdesi, gerçek denetleyici.
  async function openScreen(storage: ReturnType<typeof createJournalStorage>) {
    const controller = createJournalController({ storage });
    const unmount = mount(
      <JournalProvider controller={controller}>
        <Screen>
          <JournalNotice />
        </Screen>
      </JournalProvider>,
    );
    cleanup = () => {
      unmount();
      controller.dispose();
    };
    await act(async () => {});
    await act(async () => void controller.addVisit('yer', '23-buzluk-magarasi'));
    return controller;
  }
  const bar = () => find((node) => node.attributes.get('role') === 'alert') as FakeNode;
  const retryButtons = () => page.descendants().filter((node) => node.nodeName === 'BUTTON' && node.textContent === text.retrySave);

  it('dosya okunamadıysa düğmesizdir; “Yeniden dene” yalnız uyarıdadır', async () => {
    const storage = createJournalStorage(createMemoryAdapter());
    vi.spyOn(storage, 'load').mockRejectedValue(new Error('okunamıyor'));
    await openScreen(storage);
    // Düğmenin yerinde bağlantı vardır.
    expect(bar().textContent).toBe(`${text.saveFailed}${text.blockedReason}`);
    expect(retryButtons()).toHaveLength(1);
    expect(bar().descendants()).not.toContain(retryButtons()[0]);
  });

  it('dosyanın kopyası alınamadıysa düğmesizdir ve ekranda “Yeniden dene” yoktur', async () => {
    const storage = createJournalStorage(createMemoryAdapter());
    vi.spyOn(storage, 'load').mockResolvedValue({ journal: EMPTY_JOURNAL, migration: 'copy-failed' });
    await openScreen(storage);
    expect(bar().textContent).toBe(`${text.saveFailed}${text.blockedReason}`);
    expect(retryButtons()).toEqual([]);
  });

  // Uyarı olsa da kaydetme açıksa düğme durur.
  it.each([
    ['uyarı yokken', undefined],
    ['önceki kopyadan açılan defterde', 'from-previous'],
    ['bozuk dosya kenara alınıp boş açılan defterde', 'corrupt-set-aside'],
  ] as const)('olağan yazma hatasında (%s) düğmesi durur ve dokununca yazar', async (_name, recovered) => {
    const files = createMemoryAdapter();
    const write = vi.spyOn(files, 'writeText').mockRejectedValueOnce(new Error('yer yok'));
    const storage = createJournalStorage(files);
    if (recovered) {
      vi.spyOn(storage, 'load').mockResolvedValue({ journal: EMPTY_JOURNAL, recovered });
    }
    const controller = await openScreen(storage);
    expect(controller.getState().notice).toBe(recovered ?? null);
    expect(bar().textContent).toBe(`${text.saveFailed}${text.retrySave}`);
    await act(async () => {
      retryButtons()[0].dispatch('click');
      await controller.flush();
    });
    expect(write.mock.calls.length).toBeGreaterThan(1);
    expect(bar()).toBeUndefined();
    expect(Object.keys(parseJournalFile(files.files.get(CURRENT_FILE) as string).journal.entries)).toEqual(['yer:23-buzluk-magarasi']);
  });
});

describe('“Kaydedilemedi.” çubuğundaki Defterim bağlantısı', () => {
  manageApps();

  // Uygulama, verilen adreste ve gerçek denetleyiciyle; bir işaret konmuş, yani kaydetme hatası çubuğu çıkmıştır.
  async function openBlocked(hash: string, load: 'unreadable' | 'copy-failed') {
    const storage = createJournalStorage(createMemoryAdapter());
    const spy = vi.spyOn(storage, 'load');
    if (load === 'unreadable') {
      spy.mockRejectedValue(new Error('okunamıyor'));
    } else {
      spy.mockResolvedValue({ journal: EMPTY_JOURNAL, migration: 'copy-failed' });
    }
    const controller = createJournalController({ storage });
    await openApp(hash, { around: (app) => <JournalProvider controller={controller}>{app}</JournalProvider> });
    await act(async () => void controller.addVisit('yer', '23-buzluk-magarasi'));
  }
  const bar = () => all('div').find((node) => node.attributes.get('role') === 'alert') as FakeNode;
  const link = () => bar().descendants().find((node) => node.nodeName === 'A');

  it.each([
    ['il ekranında', '#/il/23', 'unreadable'],
    // Alt gezinmede "Defterim" etkin ama ekran Defterim değil.
    ['Geziler ekranında', '#/geziler', 'unreadable'],
    ['il ekranında, kopya alınamayınca', '#/il/23', 'copy-failed'],
  ] as const)('%s bağlantı Defterim’e gider', async (_name, hash, load) => {
    await openBlocked(hash, load);
    expect(bar().textContent).toBe(`${text.saveFailed}${text.blockedReason}`);
    expect(link()).toBe(target(text.blockedReason));
    expect(link()?.attributes.get('href')).toBe(formatRoute(JOURNAL_ROUTE));
    expect(link()?.attributes.get('class')).toContain('min-h-touch-min');
  });

  it('dokununca Defterim açılır: uyarı ve tek “Yeniden dene” oradadır, bağlantı kalkar', async () => {
    await openBlocked('#/il/23', 'unreadable');
    expect(page.textContent).not.toContain(text.notices['load-failed']);
    await tapByName(text.blockedReason);
    expect(window.location.hash).toBe(formatRoute(JOURNAL_ROUTE));
    expect(page.textContent).toContain(text.notices['load-failed']);
    expect(all('button').filter((node) => node.textContent === text.retrySave)).toHaveLength(1);
    expect(bar().textContent).toBe(text.saveFailed);
    expect(link()).toBeUndefined();
  });

  it.each(['unreadable', 'copy-failed'] as const)('Defterim’de (%s) bağlantı yoktur', async (load) => {
    await openBlocked('#/defterim', load);
    expect(bar().textContent).toBe(text.saveFailed);
    expect(link()).toBeUndefined();
  });
});
