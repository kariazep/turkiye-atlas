// Ayarlar ekranının uçtan uca yanı: "Yedek al" ve "Geri yükle" bitince son yedek kaydı yazılır ve satır değişir.
// Gerçek react-dom istemcisi küçük bir DOM taklidiyle çalışır; yalnızca Android'in dosya ve paylaşım yüzü sahtedir.
import { act, useLayoutEffect } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FakeNode, mount, page } from './dom.testHelper';
import { backupText } from '../lib/backup/backup';
import type { ShareRequest } from '../lib/backup/exporter';
import { createJournalController, readyState, type JournalNotice } from '../lib/journal/controller';
import { EMPTY_JOURNAL, addVisit, type Journal } from '../lib/journal/model';
import { JournalProvider } from '../lib/journal/react';
import { createJournalStorage, createMemoryAdapter } from '../lib/journal/storage';
import { NEW_PLACE, OwnDraftProvider, createOwnDraftStore } from '../lib/ownDrafts';
import { EMPTY_OWN_FORM } from '../lib/ownForm';
import { EMPTY_PREFS, fingerprint, type Prefs } from '../lib/prefs/prefs';
import { PrefsProvider, usePrefs } from '../lib/prefs/react';
import { strings } from '../strings';
import { SettingsScreen } from './SettingsScreen';

const share = vi.hoisted(() => vi.fn<(request: ShareRequest) => Promise<unknown>>());

vi.mock('../lib/backup/exporter', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../lib/backup/exporter')>()),
  platformExporterDeps: () => ({
    native: true,
    now: () => 1,
    loadShare: async () => ({ share }),
    loadCacheFiles: async () => ({
      list: async () => [],
      write: async (path: string) => {
        if (disk.full) {
          throw new Error('disk dolu');
        }
        return `file:///cache/${path}`;
      },
      removeFolder: async () => {},
      removeFile: async () => {},
    }),
    download: () => {},
  }),
}));

const disk = vi.hoisted(() => ({ full: false }));

// Boyut sınırı sınamada küçültülebilir: 32 MB'lık defter kurulmaz. undefined: gerçek sınır.
const limit = vi.hoisted(() => ({ bytes: undefined as number | undefined, fails: false }));

vi.mock('../lib/backup/backup', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../lib/backup/backup')>();
  return {
    ...actual,
    exceedsBackupLimit: (text: string) => {
      if (limit.fails) {
        throw new RangeError('Bellek yetmedi');
      }
      return actual.exceedsBackupLimit(text, limit.bytes);
    },
  };
});

const NOW = new Date(2026, 11, 22, 15, 30);
const TODAY = '2026-12-22';
const journal: Journal = addVisit(EMPTY_JOURNAL, 'yer', '23-harput-kalesi', '2026-10-01');
const other: Journal = addVisit(EMPTY_JOURNAL, 'yer', '23-hazar-golu', '2026-10-02');
const NEVER = 'Henüz yedek almadın.';
const SAME = 'Son yedek: 22.12.2026. Defterin yedekle aynı.';

let cleanup: (() => void)[] = [];
let prefs: Prefs | null = null;

function CapturePrefs() {
  const current = usePrefs().prefs;
  useLayoutEffect(() => {
    prefs = current;
  }, [current]);
  return null;
}

function start(notice: JournalNotice | null = null, drafts = createOwnDraftStore()) {
  const controller = createJournalController({
    storage: createJournalStorage(createMemoryAdapter(), () => NOW),
    now: () => NOW,
    initialState: readyState(journal, notice),
  });
  const unmount = mount(
    <JournalProvider controller={controller}>
      <PrefsProvider initialPrefs={EMPTY_PREFS}>
        <OwnDraftProvider store={drafts}>
          <CapturePrefs />
          <SettingsScreen />
        </OwnDraftProvider>
      </PrefsProvider>
    </JournalProvider>,
  );
  cleanup.push(unmount, controller.dispose);
  return controller;
}

beforeEach(() => {
  vi.useFakeTimers({ now: NOW });
  share.mockReset();
  disk.full = false;
});

afterEach(() => {
  cleanup.forEach((run) => run());
  cleanup = [];
  vi.useRealTimers();
});

function tap(text: string) {
  const found = page.descendants().filter((node) => node.nodeName === 'BUTTON' && node.textContent === text);
  expect(found, text).not.toHaveLength(0);
  // Onay panelindeki düğme, aynı adlı açma düğmesinden sonra gelir.
  return act(async () => {
    found.at(-1)?.dispatch('click');
    await vi.advanceTimersByTimeAsync(0);
  });
}

function chooseFile(text: string) {
  const input = page.querySelector('input') as FakeNode;
  return act(async () => {
    Object.assign(input, { files: [{ size: text.length, text: async () => text }] });
    input.dispatch('change');
    await vi.advanceTimersByTimeAsync(0);
  });
}

describe('“Yedek al”', () => {
  it('başarıyla bitince son yedek kaydı yazılır; satır “Defterin yedekle aynı.” olur', async () => {
    share.mockResolvedValue({});
    start();
    expect(page.textContent).toContain(NEVER);
    await tap('Yedek al');
    expect(share).toHaveBeenCalledTimes(1);
    expect(page.textContent).toContain('Yedek hazırlandı.');
    expect(page.textContent).toContain(SAME);
    expect(page.textContent).not.toContain(NEVER);
    expect(prefs?.backup).toEqual({ on: TODAY, fingerprint: fingerprint(journal) });
  });

  it('paylaşım iptal edilince yazılmaz', async () => {
    share.mockRejectedValue(new Error('Share canceled'));
    start();
    await tap('Yedek al');
    expect(share).toHaveBeenCalledTimes(1);
    expect(page.textContent).toContain(NEVER);
    expect(prefs).toEqual(EMPTY_PREFS);
  });

  it('tanınmayan paylaşım reddinde menüye verilemediği yazar, son yedek kaydı yazılmaz', async () => {
    share.mockRejectedValue(new Error('Failed to find configured root that contains /data/cache/yedek.json'));
    start();
    await tap('Yedek al');
    expect(page.textContent).toContain(strings.share.menuFailed);
    expect(page.textContent).not.toContain(strings.settings.backupFailed);
    expect(page.textContent).toContain(NEVER);
    expect(prefs).toEqual(EMPTY_PREFS);
  });

  it('dosya yazılamazsa yedeğin hazırlanamadığı yazar, menü açılmaz', async () => {
    disk.full = true;
    start();
    await tap('Yedek al');
    expect(page.textContent).toContain(strings.settings.backupFailed);
    expect(page.textContent).not.toContain(strings.share.menuFailed);
    expect(share).not.toHaveBeenCalled();
    expect(prefs).toEqual(EMPTY_PREFS);
  });

  it('defter dosyası okunamamışken yedek alınır ama son yedek kaydı yazılmaz', async () => {
    share.mockResolvedValue({});
    start('load-failed');
    await tap('Yedek al');
    expect(share).toHaveBeenCalledTimes(1);
    expect(page.textContent).toContain('Yedek hazırlandı.');
    expect(prefs).toEqual(EMPTY_PREFS);
  });
});

describe('“Yedek al”: boyut uyarısı', () => {
  const WARNING = 'Bu yedek dosyası çok büyük; uygulamanın bu sürümünde geri yüklenemeyebilir.';
  const SHARED = 'Yedek hazırlandı. Kaydettiğin yeri unutma.';

  afterEach(() => {
    limit.bytes = undefined;
    limit.fails = false;
  });

  // Ekran okuyucuya tek duyuru: iki cümle aynı canlı bölgede.
  const liveRegions = () => page.descendants().filter((node) => node.nodeName === 'P' && node.textContent.includes(SHARED));

  it('sınırın altındaki yedekte uyarı yok', async () => {
    share.mockResolvedValue({});
    start();
    await tap('Yedek al');
    expect(page.textContent).toContain(SHARED);
    expect(page.textContent).not.toContain(WARNING);
  });

  it('sınırın üstündeki yedek yine verilir ve kaydedilir; başarı satırına ek olarak uyarı yazar', async () => {
    limit.bytes = 10;
    share.mockResolvedValue({});
    start();
    await tap('Yedek al');
    expect(share).toHaveBeenCalled();
    expect(prefs?.backup).toEqual({ on: TODAY, fingerprint: fingerprint(journal) });
    expect(liveRegions().map((node) => node.textContent)).toEqual([`${SHARED} ${WARNING}`]);
  });

  it('boyut denetimi hata verirse yedek başarılı sayılır: başarı satırı durur, hata ya da uyarı yazmaz', async () => {
    limit.fails = true;
    share.mockResolvedValue({});
    start();
    await tap('Yedek al');
    expect(liveRegions().map((node) => node.textContent)).toEqual([SHARED]);
    expect(page.textContent).not.toContain(strings.settings.backupFailed);
    expect(page.textContent).not.toContain(WARNING);
  });

  it('yedek hazırlanamazsa boyut uyarısı yazılmaz', async () => {
    limit.bytes = 10;
    share.mockRejectedValue(new Error('Sharing is not available'));
    start();
    await tap('Yedek al');
    expect(page.textContent).toContain(strings.share.menuFailed);
    expect(page.textContent).not.toContain(WARNING);
  });

  it('sınırın altındaki sonraki yedek önceki uyarıyı temizler', async () => {
    limit.bytes = 10;
    share.mockResolvedValue({});
    start();
    await tap('Yedek al');
    expect(page.textContent).toContain(WARNING);
    limit.bytes = undefined;
    await tap('Yedek al');
    expect(page.textContent).toContain(SHARED);
    expect(page.textContent).not.toContain(WARNING);
  });

  it('paylaşım iptal edilince uyarı yazılmaz', async () => {
    limit.bytes = 10;
    share.mockRejectedValue(new Error('Share canceled'));
    start();
    await tap('Yedek al');
    expect(page.textContent).not.toContain(WARNING);
  });
});

describe('“Geri yükle”', () => {
  it('onaylanıp başarıyla bitince son yedek kaydı yüklenen defterle yazılır', async () => {
    const controller = start();
    await chooseFile(backupText(other));
    expect(page.textContent).toContain('Defterindeki 1 kaydın yerine yedekteki 1 kayıt gelir.');
    expect(prefs).toEqual(EMPTY_PREFS);
    await tap('Geri yükle');
    expect(controller.getState().journal).toEqual(other);
    expect(page.textContent).toContain('Yedekten 1 kayıt geri yüklendi.');
    expect(page.textContent).toContain(SAME);
    expect(prefs?.backup).toEqual({ on: TODAY, fingerprint: fingerprint(other) });
  });

  it('kendi yerin yarım kalan formlarını siler; vazgeçilince ve başarısız olunca durur', async () => {
    const drafts = createOwnDraftStore();
    drafts.edit(NEW_PLACE, EMPTY_OWN_FORM, { name: 'Yarım' });
    const controller = start(null, drafts);
    await chooseFile(backupText(other));
    await tap('Vazgeç');
    vi.spyOn(controller, 'replaceJournal').mockRejectedValueOnce(new Error('kopya yazılamadı'));
    await chooseFile(backupText(other));
    await tap('Geri yükle');
    expect(drafts.getState().drafts[NEW_PLACE]?.name).toBe('Yarım');
    await chooseFile(backupText(other));
    await tap('Geri yükle');
    expect(drafts.getState().drafts).toEqual({});
  });

  it('sürüm numarası bozuk dosyada nedenini yazar, “okunuyor” durumunda kalmaz ve sağlam dosya yeniden seçilebilir', async () => {
    const controller = start();
    for (const version of ['{"toString": 1}', '{"toString": 1, "valueOf": 1}', '[]', '"3"', '3.5', 'null']) {
      await chooseFile(`{"schemaVersion": ${version}, "entries": {}}`);
      expect(page.textContent, version).toContain('Bu yedek, uygulamanın bu sürümünün tanımadığı bir biçimde. Hiçbir şey değişmedi.');
      expect(page.textContent, version).not.toContain('Geri yükleniyor…');
      const open = page.descendants().find((node) => node.nodeName === 'BUTTON' && node.textContent === 'Geri yükle');
      expect(open?.attributes.has('disabled'), version).toBe(false);
    }
    expect(controller.getState().journal).toBe(journal);
    await chooseFile(backupText(other));
    expect(page.textContent).toContain('Defterindeki 1 kaydın yerine yedekteki 1 kayıt gelir.');
  });

  it('vazgeçilince defter ve son yedek kaydı değişmez', async () => {
    const controller = start();
    await chooseFile(backupText(other));
    await tap('Vazgeç');
    expect(controller.getState().journal).toEqual(journal);
    expect(prefs).toEqual(EMPTY_PREFS);
  });
});
