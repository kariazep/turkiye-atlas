// Yedek alma: telefonda önbelleğe yazıp paylaşım sayfası, tarayıcıda indirme; paylaşım iptali sessiz.
// Eklentiler önce taklitle, sonra gerçek yükleyicilerle (askıda kalmama) sınanır.
import { describe, expect, it } from 'vitest';
import { EMPTY_JOURNAL, addVisit, serializeJournal } from '../journal/model';
import {
  BackupExportError,
  classifyShareError,
  exportBackup,
  loadShare,
  type BackupExporterDeps,
  type ShareRequest,
} from './exporter';
import { loadCacheFiles } from '../share/cacheFiles';

const TODAY = '2026-12-14';
const NOW = 1_800_000_000_000;
const TEXTS = { title: 'Türkiye Atlası yedeği', dialogTitle: 'Yedeği nereye kaydedeceğini seç' };
const journal = addVisit(EMPTY_JOURNAL, 'yer', '23-harput-kalesi', '2026-10-01');

function fakeDeps(overrides: Partial<BackupExporterDeps> & { shareError?: unknown; writeError?: unknown } = {}) {
  const seen = {
    written: [] as { name: string; text: string }[],
    shared: [] as ShareRequest[],
    downloaded: [] as { name: string; text: string }[],
  };
  const deps: BackupExporterDeps = {
    native: true,
    now: () => NOW,
    loadCacheFiles: async () => ({
      list: async () => [],
      async write(path, content) {
        if (overrides.writeError !== undefined) {
          throw overrides.writeError;
        }
        seen.written.push({ name: path, text: content.kind === 'text' ? content.text : '' });
        return `file:///data/user/0/app/cache/${path}`;
      },
      removeFolder: async () => {},
      removeFile: async () => {},
    }),
    loadShare: async () => ({
      async share(request) {
        seen.shared.push(request);
        if (overrides.shareError !== undefined) {
          throw overrides.shareError;
        }
        return { activityType: 'com.google.android.apps.docs' };
      },
    }),
    download: (name, text) => {
      seen.downloaded.push({ name, text });
    },
    ...overrides,
  };
  return { deps, seen };
}

describe('telefonda', () => {
  it('önbelleğe kayıt dosyasının birebir aynısı yazılır, paylaşım sayfası o dosyayla açılır', async () => {
    const { deps, seen } = fakeDeps();
    expect(await exportBackup(journal, TODAY, TEXTS, deps)).toBe('shared');
    expect(seen.written).toEqual([{ name: `paylas/${NOW}/turkiye-atlasi-yedek-2026-12-14.json`, text: serializeJournal(journal) }]);
    expect(seen.shared).toEqual([
      {
        title: TEXTS.title,
        dialogTitle: TEXTS.dialogTitle,
        files: [`file:///data/user/0/app/cache/paylas/${NOW}/turkiye-atlasi-yedek-2026-12-14.json`],
      },
    ]);
    expect(seen.downloaded).toEqual([]);
  });

  it('paylaşım iptal edilirse sessiz: hata yok, sonuç cancelled', async () => {
    for (const error of [new Error('Share canceled'), { message: 'Share cancelled' }, '  share canceled']) {
      const { deps } = fakeDeps({ shareError: error });
      expect(await exportBackup(journal, TODAY, TEXTS, deps)).toBe('cancelled');
    }
  });

  it('tanınmayan paylaşım reddi iptal değildir: menü aşamasında BackupExportError olur', async () => {
    const provider = new Error('Failed to find configured root that contains /data/data/app/cache/yedek.json');
    for (const error of [provider, new Error(''), new Error('bilinmeyen'), { code: 'X' }, 'düz dize', 42, null]) {
      const { deps } = fakeDeps({ shareError: error });
      const result = exportBackup(journal, TODAY, TEXTS, deps);
      await expect(result, String(error)).rejects.toBeInstanceOf(BackupExportError);
      await expect(result, String(error)).rejects.toMatchObject({ stage: 'menu', cause: error });
    }
  });

  it('tanınan paylaşım hatası BackupExportError olur', async () => {
    const { deps } = fakeDeps({ shareError: new Error("Can't share while sharing is in progress") });
    await expect(exportBackup(journal, TODAY, TEXTS, deps)).rejects.toBeInstanceOf(BackupExportError);
  });

  it('dosya yazılamazsa paylaşım açılmaz ve hata fırlar', async () => {
    const { deps, seen } = fakeDeps({ writeError: new Error('disk dolu') });
    const result = exportBackup(journal, TODAY, TEXTS, deps);
    await expect(result).rejects.toBeInstanceOf(BackupExportError);
    await expect(result).rejects.toMatchObject({ stage: 'file' });
    expect(seen.shared).toEqual([]);
  });

  it('eklenti yüklenemezse hata fırlar', async () => {
    const { deps } = fakeDeps({
      loadShare: async () => {
        throw new Error('yok');
      },
    });
    await expect(exportBackup(journal, TODAY, TEXTS, deps)).rejects.toBeInstanceOf(BackupExportError);
  });
});

describe('tarayıcıda (geliştirme)', () => {
  it('eklentiye dokunmadan indirilir', async () => {
    const { deps, seen } = fakeDeps({
      native: false,
      loadCacheFiles: async () => {
        throw new Error('çağrılmamalı');
      },
      loadShare: async () => {
        throw new Error('çağrılmamalı');
      },
    });
    expect(await exportBackup(journal, TODAY, TEXTS, deps)).toBe('downloaded');
    expect(seen.downloaded).toEqual([{ name: 'turkiye-atlasi-yedek-2026-12-14.json', text: serializeJournal(journal) }]);
  });
});

describe('classifyShareError', () => {
  it('yalnızca iptal iletisi iptaldir', () => {
    for (const error of [new Error('Share canceled'), { message: 'Share cancelled' }, '  share canceled']) {
      expect(classifyShareError(error)).toBe('cancelled');
    }
  });

  it('tanınan, tanınmayan ve boş iletili her ret hatadır', () => {
    for (const error of [
      new Error('Must provide a URL or Message or files'),
      new Error('only file urls are supported'),
      new Error('Share API not available in this browser'),
      new Error('"Share" plugin is not implemented on android'),
      new Error('Failed to find configured root that contains /data/data/app/cache/a.json'),
      new Error('Failed to find configured root that contains /data/user/0/app/cache/paylas/1/cancel-listesi.gpx'),
      'canceled',
      new Error('Abort due to cancellation of share.'),
      new Error(''),
      new Error('başka bir şey'),
      { message: null },
      {},
      'düz dize',
      '',
      undefined,
      null,
      42,
    ]) {
      expect(classifyShareError(error), String(error)).toBe('failed');
    }
  });
});

// Regresyon önlemi (F1-05, 0.1.7): eklenti Proxy'si promise'in çözüm değeri olursa "thenable" sanılır ve
// çağrı sonsuza dek askıda kalır. Gerçek yükleyiciler Node'da eklentinin web sürümünü kullanır; çağrı
// reddedilebilir ("not available" ya da depolama yok) ama zaman aşımından önce sonuçlanmalıdır.
async function settlesInTime(work: () => Promise<unknown>): Promise<'sonuçlandı' | 'askıda'> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const hung = new Promise<'askıda'>((resolve) => {
    timer = setTimeout(() => resolve('askıda'), 1500);
  });
  try {
    return await Promise.race([
      work().then(
        () => 'sonuçlandı' as const,
        () => 'sonuçlandı' as const,
      ),
      hung,
    ]);
  } finally {
    clearTimeout(timer);
  }
}

describe('gerçek eklenti yükleyicileri', () => {
  it('loadShare düz nesne döndürür ve share askıda kalmaz', async () => {
    expect(await settlesInTime(() => loadShare())).toBe('sonuçlandı');
    const share = await loadShare();
    expect(Object.keys(share)).toEqual(['share']);
    expect(
      await settlesInTime(() => share.share({ title: 't', files: ['file:///yok.json'], dialogTitle: 'd' })),
    ).toBe('sonuçlandı');
  });

  it('loadCacheFiles düz nesne döndürür ve write askıda kalmaz', async () => {
    expect(await settlesInTime(() => loadCacheFiles())).toBe('sonuçlandı');
    const files = await loadCacheFiles();
    expect(Object.keys(files)).toEqual(['list', 'write', 'removeFolder', 'removeFile']);
    const content = { kind: 'text', text: '{}', mimeType: 'application/json' } as const;
    expect(await settlesInTime(() => files.write('deneme.json', content))).toBe('sonuçlandı');
  });

  it('exportBackup gerçek yükleyicilerle askıda kalmaz (Node: hata ya da sonuç)', async () => {
    const deps: BackupExporterDeps = { native: true, now: Date.now, loadShare, loadCacheFiles, download: () => {} };
    expect(await settlesInTime(() => exportBackup(journal, TODAY, TEXTS, deps))).toBe('sonuçlandı');
  });
});
