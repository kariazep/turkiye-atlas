// "Eski kopyalar" ekranı ve Ayarlar'daki bağlantısı: liste, geri yükleme, paylaşma, silme. Gerçek react-dom istemcisi
// küçük bir DOM taklidiyle çalışır; yalnızca paylaşmanın telefondaki yüzü sahtedir.
import { act, type ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FakeNode, mount, page } from './dom.testHelper';
import { useCopyDetails, type CopyDetail } from './copies/useCopyDetails';
import { useLoaded } from './copies/useLoaded';
import { MAX_BACKUP_BYTES } from '../lib/backup/backup';
import { ImportProvider, createImportStore } from '../lib/importState';
import { createJournalController, readyState } from '../lib/journal/controller';
import { corruptFileName, keptCopyFileName, olderCopyFileName } from '../lib/journal/copies';
import { v3FixtureText } from '../lib/journal/fixtures.testHelper';
import { EMPTY_JOURNAL, addVisit, serializeJournal, type Journal } from '../lib/journal/model';
import { JournalProvider } from '../lib/journal/react';
import { CURRENT_FILE, createJournalStorage, createMemoryAdapter, type JournalStorage } from '../lib/journal/storage';
import { NEW_PLACE, OwnDraftProvider, createOwnDraftStore } from '../lib/ownDrafts';
import { EMPTY_OWN_FORM } from '../lib/ownForm';
import { createPrefsController } from '../lib/prefs/controller';
import { EMPTY_PREFS } from '../lib/prefs/prefs';
import { PrefsProvider } from '../lib/prefs/react';
import type { FileContent } from '../lib/share/cacheFiles';
import { isShareFileName } from '../lib/share/fileName';
import { strings } from '../strings';
import { CopiesScreen, copyShareName, copyTimeText } from './CopiesScreen';
import { SettingsScreen } from './SettingsScreen';

const download = vi.hoisted(() => vi.fn<(name: string, content: FileContent) => void>());
// Verilirse telefon gibi davranılır ve paylaşma menüsü bu reddi döndürür.
const menu = vi.hoisted(() => ({ rejection: null as Error | null }));

vi.mock('../lib/share/shareFile', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../lib/share/shareFile')>();
  return {
    ...actual,
    platformShareDeps: () => {
      const { rejection } = menu;
      const base = { ...actual.platformShareDeps(), native: false, download };
      if (rejection === null) {
        return base;
      }
      return {
        ...base,
        native: true,
        loadShare: async () => ({ share: () => Promise.reject(rejection) }),
        loadCacheFiles: async () => ({
          list: async () => [],
          write: async (path: string) => `file:///cache/${path}`,
          removeFolder: async () => {},
          removeFile: async () => {},
        }),
      };
    },
  };
});

const NOW = new Date(2026, 11, 22, 15, 30);
const TIME = NOW.getTime() - 100_000;
const current: Journal = addVisit(EMPTY_JOURNAL, 'yer', '23-harput-kalesi', '2026-10-01');
const saved: Journal = addVisit(addVisit(EMPTY_JOURNAL, 'yer', '23-hazar-golu', '2026-10-02'), 'yer', '23-x', '2026-10-03');
const KEPT = keptCopyFileName(TIME, 0);
const CORRUPT = corruptFileName(TIME - 60_000, 0);
const OLDER = olderCopyFileName(3, TIME - 120_000, 0);
const BROKEN = '﻿{ yarım kalmış "ğ"\n\n';

let cleanup: (() => void)[] = [];

function world(files: Record<string, string>, override: Partial<JournalStorage> = {}, screen: ReactNode = <CopiesScreen />) {
  const memory = createMemoryAdapter({ [CURRENT_FILE]: serializeJournal(current), ...files });
  const controller = createJournalController({
    storage: { ...createJournalStorage(memory, () => NOW), ...override },
    now: () => NOW,
    initialState: readyState(current),
  });
  const drafts = createOwnDraftStore();
  const imported = createImportStore();
  const clearImport = vi.spyOn(imported, 'clear');
  const prefs = createPrefsController(createMemoryAdapter(), EMPTY_PREFS);
  const recordBackup = vi.spyOn(prefs, 'recordBackup');
  const unmount = mount(
    <JournalProvider controller={controller}>
      <PrefsProvider controller={prefs}>
        <OwnDraftProvider store={drafts}>
          <ImportProvider store={imported}>{screen}</ImportProvider>
        </OwnDraftProvider>
      </PrefsProvider>
    </JournalProvider>,
  );
  cleanup.push(unmount, controller.dispose);
  return { memory, controller, drafts, clearImport, prefs, recordBackup };
}

const wait = (ms = 500) => act(async () => void (await vi.advanceTimersByTimeAsync(ms)));
const nodes = (tag: string, root: FakeNode = page) => root.descendants().filter((node) => node.nodeName === tag);
const buttons = (name: string, root: FakeNode = page) => nodes('BUTTON', root).filter((node) => node.textContent === name);
const rows = () => nodes('LI');
const titles = () => rows().map((row) => nodes('H2', row)[0].textContent);
const focused = () => (document as unknown as { activeElement: FakeNode }).activeElement;
const restoreButton = (row = 0) => buttons(settings.restore, rows()[row])[0];
const confirmButton = () => buttons(text.panel.confirm, nodes('SECTION')[0])[0];
const disabled = (node: FakeNode) => node.attributes.has('disabled');
// Geç gelen yanıt: çağrı ms sonra sürer.
const late = <T,>(value: () => Promise<T>, ms = 1000) => new Promise<void>((resolve) => setTimeout(resolve, ms)).then(value);
const shown = () => page.textContent;
// Düğme, liste yüklendikten sonra aranır.
async function tap(find: () => FakeNode | undefined) {
  await wait();
  const node = find();
  expect(node).toBeDefined();
  await act(async () => void node?.dispatch('click'));
  await wait();
}

const { copies: text, settings } = strings;

beforeEach(() => {
  vi.useFakeTimers({ now: NOW });
  download.mockReset();
  menu.rejection = null;
});

afterEach(() => {
  cleanup.forEach((run) => run());
  cleanup = [];
  vi.useRealTimers();
});

describe('liste', () => {
  it('her satırda tür, tarih ve saat, okunabiliyorsa kayıt sayısı; yeniden eskiye', async () => {
    const { memory } = world({ [OLDER]: v3FixtureText('s3-cok-ziyaretli.json'), [CORRUPT]: BROKEN, [KEPT]: serializeJournal(saved), 'ayarlar.json': '{}' });
    const before = new Map(memory.files);
    await wait();
    expect(titles()).toEqual([text.kinds.kept, text.kinds.corrupt, text.kinds.older]);
    expect(copyTimeText(TIME)).toBe('22.12.2026 15:28');
    expect(rows()[0].textContent).toContain(`22.12.2026 15:28 · ${text.records(2)}`);
    expect(rows()[1].textContent).not.toContain('kayıt ·');
    expect(rows()[1].textContent).not.toContain(text.readableNow);
    expect(rows()[2].textContent).toMatch(/\d+ kayıt/);
    expect(memory.files).toEqual(before);
  });

  it('boş, yükleniyor ve okunamadı; yeniden deneyince liste gelir', async () => {
    world({});
    await wait();
    expect(shown()).toContain(text.empty);
    cleanup.forEach((run) => run());

    world({}, { listCopies: () => new Promise(() => {}) });
    await wait();
    expect(shown()).toContain(text.loading);
    cleanup.forEach((run) => run());

    let fail = true;
    world({}, { listCopies: async () => (fail ? Promise.reject(new Error('okunamadı')) : []) });
    await wait();
    expect(shown()).toContain(text.loadFailed);
    fail = false;
    await tap(() => buttons(text.retry)[0]);
    expect(shown()).toContain(text.empty);
    expect(shown()).not.toContain(text.loadFailed);
  });

  it('sınırdan büyük kopya okunmaz; geri yükleme sunulmaz', async () => {
    const readCopy = vi.fn(async () => serializeJournal(saved));
    world({}, { listCopies: async () => [{ name: KEPT, kind: 'kept', time: TIME, attempt: 0, size: MAX_BACKUP_BYTES + 1 }], readCopy });
    await wait();
    expect(rows()).toHaveLength(1);
    expect(buttons(settings.restore)).toHaveLength(0);
    expect(readCopy).not.toHaveBeenCalled();
  });
});

describe('geri yükleme', () => {
  it('onay paneli, sonra defter kopyanın içeriği olur; o anki defter yeni bir kopyada durur', async () => {
    const { memory, controller, drafts } = world({ [KEPT]: serializeJournal(saved) });
    drafts.edit(NEW_PLACE, EMPTY_OWN_FORM, { name: 'yarım' });
    await tap(() => buttons(settings.restore)[0]);
    expect(shown()).toContain(text.panel.confirmBody(1, 2));
    expect(controller.getState().journal).toEqual(current);
    expect(memory.files.size).toBe(2);
    await tap(confirmButton);
    expect(controller.getState().journal).toEqual(saved);
    expect(memory.files.get(keptCopyFileName(NOW.getTime(), 0))).toBe(serializeJournal(current));
    expect(memory.files.get(KEPT)).toBe(serializeJournal(saved));
    expect(drafts.getState().drafts).toEqual({});
    expect(shown()).toContain(text.restored(2));
    expect(rows()).toHaveLength(2);
  });

  it('vazgeçince hiçbir şey değişmez', async () => {
    const { memory, controller } = world({ [KEPT]: serializeJournal(saved) });
    const before = new Map(memory.files);
    await tap(() => buttons(settings.restore)[0]);
    expect(buttons(text.delete)[0].attributes.has('disabled')).toBe(true);
    await tap(() => buttons(text.panel.cancel, nodes('SECTION')[0])[0]);
    expect(shown()).not.toContain(text.panel.confirmTitle);
    expect(controller.getState().journal).toEqual(current);
    expect(memory.files).toEqual(before);
  });

  it('kenara alınmış ama bugün okunan dosya: sayı ve geri yükleme sunulur, aynı yoldan yüklenir', async () => {
    const { memory, controller } = world({ [CORRUPT]: serializeJournal(saved) });
    await wait();
    expect(rows()[0].textContent).toContain(text.records(2));
    expect(rows()[0].textContent).toContain(text.readableNow);
    await tap(() => buttons(settings.restore)[0]);
    await tap(confirmButton);
    expect(controller.getState().journal).toEqual(saved);
    expect(memory.files.get(keptCopyFileName(NOW.getTime(), 0))).toBe(serializeJournal(current));
  });

  it('kopya yazılamazsa defter değişmez ve neden yazılır', async () => {
    const { controller } = world({ [KEPT]: serializeJournal(saved) }, { keepCopy: () => Promise.reject(new Error('dolu')) });
    await tap(() => buttons(settings.restore)[0]);
    await tap(confirmButton);
    expect(controller.getState().journal).toEqual(current);
    expect(shown()).toContain(settings.copyFailed);
  });
});

describe('paylaşma ve silme', () => {
  it('okunamayan dosyada geri yükleme yoktur; paylaşma metni değiştirmeden, kurala uyan adla verir', async () => {
    for (const name of [CORRUPT, KEPT, OLDER]) {
      download.mockReset();
      world({ [name]: BROKEN });
      await wait();
      expect(buttons(settings.restore)).toHaveLength(0);
      await tap(() => buttons(text.share)[0]);
      const [shared, content] = download.mock.calls[0];
      expect(isShareFileName(shared)).toBe(true);
      expect(content).toEqual({ kind: 'text', text: BROKEN, mimeType: 'application/json' });
      expect(shown()).toContain(strings.share.downloaded);
      cleanup.forEach((run) => run());
    }
  });

  it('okunabilen kopya da yeniden yazılmadan, diskteki metinle paylaşılır', async () => {
    // Uygulamanın yazmayacağı bir biçim: tek satır yerine dört boşluk girinti, ters anahtar sırası, sonda boş satırlar.
    const reordered = Object.fromEntries(Object.entries(JSON.parse(serializeJournal(saved)) as object).reverse());
    const disk = `${JSON.stringify(reordered, null, 4)}\n\n\n`;
    world({ [KEPT]: disk });
    await wait();
    expect(restoreButton()).toBeDefined();
    await tap(() => buttons(text.share)[0]);
    expect(disk).not.toBe(serializeJournal(saved));
    expect(download.mock.calls[0][1]).toEqual({ kind: 'text', text: disk, mimeType: 'application/json' });
  });

  it('telefonda tanınmayan menü reddi satırda yazar; vazgeçilince satır çıkmaz', async () => {
    for (const [message, expected] of [['Failed to find configured root', true], ['Share canceled', false]] as const) {
      menu.rejection = new Error(message);
      world({ [KEPT]: serializeJournal(saved) });
      await tap(() => buttons(text.share)[0]);
      expect(shown().includes(strings.share.menuFailed), message).toBe(expected);
      expect(shown()).not.toContain(strings.share.failed);
      expect(shown()).not.toContain(strings.share.shared);
      cleanup.forEach((run) => run());
      cleanup = [];
    }
  });

  it('paylaşım adı türü, sürümü, zamanı ve eki taşır', () => {
    const name = (kind: 'kept' | 'corrupt' | 'older', attempt: number) =>
      copyShareName({ name: '', size: 0, kind, time: 5, attempt, ...(kind === 'older' && { version: 3 }) });
    expect(name('kept', 0)).toBe('turkiye-atlasi-onceki-kayit-5.json');
    expect(name('corrupt', 1)).toBe('turkiye-atlasi-okunamayan-dosya-5-2.json');
    expect(name('older', 0)).toBe('turkiye-atlasi-eski-bicim-s3-5.json');
  });

  it('silme onay ister ve yalnız seçilen dosyayı kaldırır; liste yenilenir', async () => {
    const { memory } = world({ [KEPT]: serializeJournal(saved), [CORRUPT]: BROKEN });
    await tap(() => buttons(text.delete, rows()[1])[0]);
    expect(shown()).toContain(text.deleteWarning);
    expect(memory.files.has(CORRUPT)).toBe(true);
    await tap(() => buttons(text.delete, rows()[1])[0]);
    expect([...memory.files.keys()].sort()).toEqual([CURRENT_FILE, KEPT].sort());
    expect(titles()).toEqual([text.kinds.kept]);
    expect(shown()).toContain(text.deleted);
  });

  it('silinemezse satır durur ve neden yazılır', async () => {
    world({ [KEPT]: serializeJournal(saved) }, { removeCopy: () => Promise.reject(new Error('silinemedi')) });
    await tap(() => buttons(text.delete)[0]);
    await tap(() => buttons(text.delete)[0]);
    expect(rows()).toHaveLength(1);
    expect(shown()).toContain(text.deleteFailed);
  });
});

describe("Ayarlar'daki bağlantı", () => {
  const link = () => nodes('A').filter((node) => node.textContent.startsWith(text.title));

  it('kopya yokken gizli', async () => {
    world({}, {}, <SettingsScreen />);
    await wait();
    expect(link()).toEqual([]);
  });

  it('kopya varken sayıyı söyler ve ekrana gider', async () => {
    world({ [KEPT]: TIME.toString(), [CORRUPT]: BROKEN, [OLDER]: BROKEN }, {}, <SettingsScreen />);
    await wait();
    expect(link().map((node) => [node.textContent, node.attributes.get('href')])).toEqual([[text.link(3), '#/eski-kopyalar']]);
  });

  it('liste okunamazsa gizli', async () => {
    world({ [KEPT]: BROKEN }, { listCopies: () => Promise.reject(new Error('okunamadı')) }, <SettingsScreen />);
    await wait();
    expect(link()).toEqual([]);
  });
});

describe('satır satır okuma', () => {
  const files = () => ({ [KEPT]: serializeJournal(saved), [CORRUPT]: serializeJournal(saved), [OLDER]: BROKEN });

  it('liste hemen görünür; ayrıntılar teker teker dolar; Paylaş ve Sil beklemez', async () => {
    const memory = createMemoryAdapter(files());
    let open = 0;
    let most = 0;
    const readCopy = vi.fn(async (name: string) => {
      most = Math.max(most, ++open);
      await late(async () => {});
      open -= 1;
      return memory.readText(name);
    });
    world(files(), { readCopy });
    await wait(0);
    expect(rows()).toHaveLength(3);
    expect(rows().every((row) => row.textContent.includes(text.reading))).toBe(true);
    expect(buttons(text.share).some(disabled)).toBe(false);
    expect(buttons(text.delete).some(disabled)).toBe(false);
    await wait(1000);
    expect(rows()[0].textContent).toContain(text.records(2));
    expect(rows()[1].textContent).toContain(text.reading);
    // Her okuma, bir öncekinin sonucu yazıldıktan sonra başlar.
    await wait(1000);
    await wait(1000);
    expect(shown()).not.toContain(text.reading);
    expect([most, readCopy.mock.calls.length]).toEqual([1, 3]);
  });

  it('silmeden sonra kalanlar yeniden okunmaz; geri yüklemeden sonra yalnız yeni kopya okunur', async () => {
    const storage = createMemoryAdapter(files());
    const reads: string[] = [];
    const memory = world(files(), {
      readCopy: async (name) => {
        reads.push(name);
        return name in Object.fromEntries(storage.files) ? storage.readText(name) : memory.memory.readText(name);
      },
    });
    await wait();
    expect(reads).toEqual([KEPT, CORRUPT, OLDER]);
    await tap(() => buttons(text.delete, rows()[2])[0]);
    await tap(() => buttons(text.delete, rows()[2])[0]);
    expect(reads).toHaveLength(3);
    reads.length = 0;
    await tap(() => restoreButton(0));
    await tap(confirmButton);
    // Onaydan önceki taze okuma ve yeni çıkan kopya.
    expect(reads).toEqual([KEPT, keptCopyFileName(NOW.getTime(), 0)]);
  });

  it('ekran sökülünce sıradaki dosya okunmaz', async () => {
    const readCopy = vi.fn(() => late(async () => serializeJournal(saved)));
    world(files(), { readCopy });
    await wait(0);
    cleanup.forEach((run) => run());
    cleanup = [];
    await wait(5000);
    expect(readCopy).toHaveBeenCalledTimes(1);
  });
});

describe('geri yüklenememe nedeni', () => {
  it('okunamadı: metin ve satırda yeniden deneme; düzelince geri yükleme gelir', async () => {
    let fail = true;
    world({ [KEPT]: serializeJournal(saved) }, { readCopy: async () => (fail ? Promise.reject(new Error('meşgul')) : serializeJournal(saved)) });
    await wait();
    expect(rows()[0].textContent).toContain(text.unreadable);
    expect(restoreButton()).toBeUndefined();
    fail = false;
    await tap(() => buttons(text.retry, rows()[0])[0]);
    expect(rows()[0].textContent).not.toContain(text.unreadable);
    expect(rows()[0].textContent).toContain(text.records(2));
    expect(restoreButton()).toBeDefined();
  });

  it('sınırdan büyük ve okunamayan biçim ayrı cümlelerdir; yeniden deneme sunulmaz', async () => {
    const big = { name: KEPT, kind: 'kept' as const, time: TIME, attempt: 0, size: MAX_BACKUP_BYTES + 1 };
    world({}, { listCopies: async () => [big] });
    await wait();
    expect(rows()[0].textContent).toContain(text.tooLarge);
    expect(buttons(text.retry)).toEqual([]);
    cleanup.forEach((run) => run());

    world({ [KEPT]: BROKEN });
    await wait();
    expect(rows()[0].textContent).toContain(text.invalid);
    expect(buttons(text.retry)).toEqual([]);
    expect(restoreButton()).toBeUndefined();
  });

  it('dokununca okunamazsa neden satırda yazar, onay açılmaz, odak yeniden denemeye gider', async () => {
    let fail = false;
    world({ [KEPT]: serializeJournal(saved) }, { readCopy: async () => (fail ? Promise.reject(new Error('meşgul')) : serializeJournal(saved)) });
    await wait();
    fail = true;
    await tap(() => restoreButton());
    expect(nodes('SECTION')).toEqual([]);
    expect(rows()[0].textContent).toContain(text.unreadable);
    expect(focused()).toBe(buttons(text.retry, rows()[0])[0]);
  });
});

describe('durum, kilit ve odak', () => {
  const two = () => ({ [KEPT]: serializeJournal(saved), [CORRUPT]: serializeJournal(saved) });

  it('başarılı silmede satır hemen kalkar; yavaş depoda ikinci silme olmaz', async () => {
    const memory = createMemoryAdapter(two());
    const real = createJournalStorage(memory);
    const removeCopy = vi.fn((name: string) => real.removeCopy(name));
    world({}, { listCopies: () => late(() => real.listCopies()), readCopy: (name) => late(async () => serializeJournal(saved) + name.slice(0, 0)), removeCopy });
    await wait(5000);
    await tap(() => buttons(text.delete, rows()[0])[0]);
    await wait();
    await act(async () => void buttons(text.delete, rows()[0])[0].dispatch('click'));
    await wait(0);
    expect(titles()).toEqual([text.kinds.corrupt]);
    expect(shown()).toContain(text.deleted);
    expect(shown()).not.toContain(text.deleteFailed);
    expect(removeCopy).toHaveBeenCalledTimes(1);
    expect(focused().nodeName).toBe('MAIN');
  });

  it('silme sürerken öteki eylemler pasif', async () => {
    world(two(), { removeCopy: () => late(async () => {}, 60_000) });
    await tap(() => buttons(text.delete, rows()[0])[0]);
    await tap(() => buttons(text.delete, rows()[0])[0]);
    for (const name of [settings.restore, text.share, text.delete]) {
      expect(buttons(name).every(disabled), name).toBe(true);
    }
  });

  it('bir satırda geri yükleme açıkken öteki satırların Geri yükle düğmesi pasif', async () => {
    world(two());
    await tap(() => restoreButton(0));
    expect(disabled(restoreButton(1))).toBe(true);
    expect(disabled(buttons(text.delete, rows()[1])[0])).toBe(false);
  });

  it('silinemezse neden satırın içinde yazar', async () => {
    world(two(), { removeCopy: () => Promise.reject(new Error('silinemedi')) });
    await tap(() => buttons(text.delete, rows()[1])[0]);
    await tap(() => buttons(text.delete, rows()[1])[0]);
    expect(rows()[1].textContent).toContain(text.deleteFailed);
    expect(rows()[0].textContent).not.toContain(text.deleteFailed);
  });

  it('Vazgeç ve onaydan sonra odak satırın Geri yükle düğmesine döner', async () => {
    world(two());
    await tap(() => restoreButton(1));
    const cancel = buttons(text.panel.cancel, nodes('SECTION')[0])[0];
    cancel.focus();
    await tap(() => cancel);
    expect(focused()).toBe(restoreButton(1));

    await tap(() => restoreButton(1));
    confirmButton().focus();
    await tap(confirmButton);
    // Yeni kopya listenin başına eklenir; aynı satır bir aşağıdadır.
    expect(focused()).toBe(restoreButton(2));
  });

  it('sonuç ekranın başında yazar, satırlarda değil; son yedek kaydı yazılmaz; içe alınan dosya bırakılır', async () => {
    const { prefs, recordBackup, clearImport } = world(two());
    const before = prefs.getState();
    await tap(() => restoreButton(0));
    await tap(confirmButton);
    expect(shown()).toContain(text.restored(2));
    expect(rows().some((row) => row.textContent.includes(text.restored(2)))).toBe(false);
    expect(recordBackup).not.toHaveBeenCalled();
    expect(prefs.getState()).toBe(before);
    expect(clearImport).toHaveBeenCalledTimes(1);
  });

  it('dosyaya yazılamazsa sonuç hata tonunda', async () => {
    const { controller } = world(two(), { save: () => Promise.reject(new Error('dolu')) });
    await tap(() => restoreButton(0));
    await tap(confirmButton);
    expect(controller.getState().journal).toEqual(saved);
    const line = nodes('P').find((node) => node.textContent === text.restoredUnsaved(2));
    expect(line?.attributes.get('class')).toContain('text-accent');
  });

  it('kopya ekranındaki onay ve sonuç metinleri "yedek" demez', async () => {
    world(two());
    await tap(() => restoreButton(0));
    expect(nodes('SECTION')[0].textContent).not.toMatch(/yedek/i);
    expect(nodes('H3').map((node) => node.textContent)).toEqual([text.panel.confirmTitle]);
    await tap(confirmButton);
    expect(shown().replace(text.intro, '')).not.toMatch(/yedek/i);
  });

  it('aynı adlı düğmeler satırın türü ve tarihiyle ayırt edilir', async () => {
    world({ [KEPT]: serializeJournal(saved), [keptCopyFileName(TIME - 3_600_000, 0)]: serializeJournal(saved) });
    await wait();
    const describe_ = (node: FakeNode) =>
      (node.attributes.get('aria-describedby') ?? '')
        .split(' ')
        .map((id) => page.descendants().find((item) => item.attributes.get('id') === id)?.textContent)
        .join(' ');
    for (const name of [settings.restore, text.share, text.delete]) {
      const [first, second] = buttons(name).map(describe_);
      expect(first, name).toContain(copyTimeText(TIME));
      expect(second, name).toContain(copyTimeText(TIME - 3_600_000));
    }
  });
});

describe('useLoaded', () => {
  it('geç gelen eski okuma yeni sonucu ezmez', async () => {
    const pending: ((value: string) => void)[] = [];
    const load = () => new Promise<string>((resolve) => void pending.push(resolve));
    let reload = () => {};
    function Probe() {
      const [state, again] = useLoaded(load, true);
      reload = again;
      return <p>{state.status === 'ready' ? state.value : state.status}</p>;
    }
    cleanup.push(mount(<Probe />));
    act(() => reload());
    await act(async () => pending[1]('yeni'));
    await act(async () => pending[0]('eski'));
    expect(shown()).toBe('yeni');
  });
});

describe("Ayarlar'da geri yüklemeden sonra", () => {
  it('bağlantıdaki sayı yenilenir', async () => {
    world({ [KEPT]: serializeJournal(saved) }, {}, <SettingsScreen />);
    await wait();
    expect(shown()).toContain(text.link(1));
    const backup = serializeJournal(saved);
    const input = nodes('INPUT')[0];
    Object.assign(input, { files: [{ size: backup.length, text: async () => backup }] });
    await act(async () => void input.dispatch('change'));
    await tap(() => buttons(settings.confirm, nodes('SECTION').find((node) => node.attributes.get('aria-label') === settings.confirmTitle))[0]);
    expect(shown()).toContain(text.link(2));
  });
});

const live = () => page.descendants().filter((item) => ['status', 'alert'].includes(item.attributes.get('role') ?? ''));
const announced = (line: string) => live().some((item) => item.textContent.includes(line));
const description = (node: FakeNode) =>
  (node.attributes.get('aria-describedby') ?? '')
    .split(' ')
    .map((id) => page.descendants().find((item) => item.attributes.get('id') === id)?.textContent)
    .join(' ');

describe('sonuç kaydırması', () => {
  it('geri yükleme sonucu görünür yere, durum çubuğunun altına kaydırılır; silmede kaydırılmaz', async () => {
    const scrolls: FakeNode[] = [];
    const spy = vi.spyOn(FakeNode.prototype, 'scrollIntoView').mockImplementation(function (this: FakeNode) {
      scrolls.push(this);
    });
    cleanup.push(() => spy.mockRestore());
    world({ [KEPT]: serializeJournal(saved), [OLDER]: BROKEN });
    await tap(() => buttons(text.delete, rows()[1])[0]);
    await tap(() => buttons(text.delete, rows()[1])[0]);
    expect(scrolls).toEqual([]);
    await tap(() => restoreButton());
    await tap(confirmButton);
    expect(scrolls).toHaveLength(1);
    expect(scrolls[0].textContent).toBe(text.restored(2));
    expect(scrolls[0].attributes.get('class')).toMatch(/(^| )scroll-mt-\[calc\(.*env\(safe-area-inset-top\)\)\]( |$)/);
  });
});

describe('silme ile geri yükleme birbirini kilitler', () => {
  const two = () => ({ [KEPT]: serializeJournal(saved), [CORRUPT]: serializeJournal(saved) });

  it('silme sürerken onay panelinin düğmeleri pasif', async () => {
    world(two(), { removeCopy: () => late(async () => {}, 60_000) });
    await tap(() => restoreButton(0));
    await tap(() => buttons(text.delete, rows()[1])[0]);
    await tap(() => buttons(text.delete, rows()[1])[0]);
    expect(disabled(confirmButton())).toBe(true);
    expect(disabled(buttons(text.panel.cancel, nodes('SECTION')[0])[0])).toBe(true);
  });

  it('geri yükleme sürerken silme pasif; açık silme onayı da', async () => {
    world(two(), { save: () => late(async () => {}, 60_000) });
    await tap(() => buttons(text.delete, rows()[1])[0]);
    await tap(() => restoreButton(0));
    await tap(confirmButton);
    expect(buttons(text.delete).length).toBeGreaterThan(0);
    expect(buttons(text.delete).every(disabled)).toBe(true);
  });
});

describe('satır okumasının duyurusu ve odağı', () => {
  it('kendiliğinden okumanın nedeni canlı bölgede değil; Yeniden dene sonrası canlı bölgede ve odak satırda', async () => {
    let fail = true;
    world({ [KEPT]: serializeJournal(saved) }, { readCopy: () => late(async () => (fail ? Promise.reject(new Error('meşgul')) : serializeJournal(saved))) });
    await wait(0);
    await wait(2000);
    expect(shown()).toContain(text.unreadable);
    expect(announced(text.unreadable)).toBe(false);

    buttons(text.retry)[0].focus();
    await tap(() => buttons(text.retry)[0]);
    // Okuma sürerken odak satırda bekler.
    expect(focused()).toBe(rows()[0]);
    await wait(2000);
    expect(announced(text.unreadable)).toBe(true);
    expect(focused()).toBe(buttons(text.retry)[0]);

    fail = false;
    await tap(() => buttons(text.retry)[0]);
    await wait(2000);
    expect(focused()).toBe(restoreButton());
  });

  it('Geri yükle ile çıkan hata canlı bölgede', async () => {
    let fail = false;
    world({ [KEPT]: serializeJournal(saved) }, { readCopy: async () => (fail ? Promise.reject(new Error('meşgul')) : serializeJournal(saved)) });
    await wait();
    fail = true;
    await tap(() => restoreButton());
    expect(announced(text.unreadable)).toBe(true);
  });

  it('silme onayı düğmeleri ve Yeniden dene kendi satırını tarif eder', async () => {
    world({ [KEPT]: serializeJournal(saved), [OLDER]: BROKEN }, { readCopy: () => Promise.reject(new Error('meşgul')) });
    await wait();
    const older = copyTimeText(Number(/\d+/.exec(OLDER.replace('.s3-', '-'))?.[0]));
    const retry = description(buttons(text.retry, rows()[1])[0]);
    expect(retry).toContain(text.kinds.older);
    expect(retry).toContain(older);
    await tap(() => buttons(text.delete, rows()[1])[0]);
    const confirming = [buttons(text.delete, rows()[1])[0], buttons(settings.cancel, rows()[1])[0]];
    for (const node of confirming) {
      expect(description(node)).toContain(text.kinds.older);
      expect(description(node)).toContain(older);
    }
    expect(description(confirming[1])).toContain(text.deleteWarning);
  });
});

describe('sıralı okumanın sınırları', () => {
  // İlk satır okunamaz; ikinci satırın okuması uzun sürer.
  const setup = () => {
    let open = 0;
    let most = 0;
    let first = true;
    const reads: string[] = [];
    const readCopy = async (name: string) => {
      reads.push(name);
      most = Math.max(most, ++open);
      try {
        if (name === KEPT && first) {
          first = false;
          throw new Error('meşgul');
        }
        if (name === CORRUPT) {
          await late(async () => {}, 5000);
        }
        return serializeJournal(saved);
      } finally {
        open -= 1;
      }
    };
    world({ [KEPT]: serializeJournal(saved), [CORRUPT]: serializeJournal(saved) }, { readCopy });
    return { reads, most: () => most };
  };

  it('bir okuma sürerken istenen yeniden deneme onun bitmesini bekler', async () => {
    const { reads, most } = setup();
    await wait();
    await tap(() => buttons(text.retry, rows()[0])[0]);
    expect(reads).toEqual([KEPT, CORRUPT]);
    await wait(10_000);
    expect(reads).toEqual([KEPT, CORRUPT, KEPT]);
    expect(most()).toBe(1);
  });

  it('sırasını beklerken silinen satır okunmaz; süren okuma da yinelenmez', async () => {
    const { reads } = setup();
    await wait();
    await tap(() => buttons(text.retry, rows()[0])[0]);
    await tap(() => buttons(text.delete, rows()[0])[0]);
    await tap(() => buttons(text.delete, rows()[0])[0]);
    await wait(10_000);
    expect(titles()).toEqual([text.kinds.corrupt]);
    expect(reads).toEqual([KEPT, CORRUPT]);
  });

  it('aynı adla boyutu değişen dosya yeniden okunur', async () => {
    let size = 10;
    const readCopy = vi.fn(async () => serializeJournal(saved));
    const entry = (name: string, time: number) => ({ name, kind: 'kept' as const, time, attempt: 0, size });
    const other = keptCopyFileName(TIME - 5000, 0);
    let listed = [KEPT, other];
    world({}, {
      readCopy,
      listCopies: async () => listed.map((name) => entry(name, TIME)),
      removeCopy: async (name) => {
        listed = listed.filter((item) => item !== name);
        size = 11;
      },
    });
    await wait();
    expect(readCopy).toHaveBeenCalledTimes(2);
    await tap(() => buttons(text.delete, rows()[1])[0]);
    await tap(() => buttons(text.delete, rows()[1])[0]);
    expect(readCopy).toHaveBeenCalledTimes(3);
  });
});

describe('useCopyDetails hata veren okumaya dayanır', () => {
  const files = [
    { name: 'a', size: 1 },
    { name: 'b', size: 1 },
  ];

  it.each([
    ['reddeden', () => Promise.reject(new Error('olmadı'))],
    [
      'eşzamanlı fırlatan',
      (): Promise<CopyDetail> => {
        throw new Error('olmadı');
      },
    ],
  ])('%s inspect: o satır okunamadı olur, sonrakiler okunur', async (_, fail) => {
    const inspect = (file: { name: string }): Promise<CopyDetail> =>
      file.name === 'a' ? fail() : Promise.resolve({ kind: 'ok', records: 2 });
    function Probe() {
      const { detailOf } = useCopyDetails(files, inspect);
      return <p>{files.map((file) => detailOf(file)?.kind ?? 'bekliyor').join(' ')}</p>;
    }
    cleanup.push(mount(<Probe />));
    await wait(0);
    await wait(0);
    expect(shown()).toBe('unreadable ok');
  });
});

describe('odak başka yere geçtiyse', () => {
  it('Yeniden dene bitince geri alınmaz', async () => {
    let first = true;
    world(
      { [KEPT]: serializeJournal(saved), [CORRUPT]: serializeJournal(saved) },
      {
        readCopy: async (name) => {
          if (name === KEPT && first) {
            first = false;
            throw new Error('meşgul');
          }
          if (name === KEPT) {
            await late(async () => {});
          }
          return serializeJournal(saved);
        },
      },
    );
    await wait();
    await tap(() => buttons(text.retry, rows()[0])[0]);
    const elsewhere = buttons(text.share, rows()[1])[0];
    elsewhere.focus();
    await wait(2000);
    expect(rows()[0].textContent).toContain(text.records(2));
    expect(focused()).toBe(elsewhere);
  });
});
