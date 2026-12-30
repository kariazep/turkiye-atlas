// Kurtarma ekranının "Yedek al" eylemi: defteri okur, verir, deftere yazmaz.
import { describe, expect, it, vi } from 'vitest';
import { EMPTY_JOURNAL, addVisit, serializeJournal } from '../journal/model';
import { CURRENT_FILE, NEW_FILE, PREVIOUS_FILE, createMemoryAdapter } from '../journal/storage';
import { v3FixtureText } from '../journal/fixtures.testHelper';
import type { BackupExporterDeps } from './exporter';
import { rescueBackup } from './rescue';

const TODAY = '2026-12-14';
const TEXTS = { title: 'başlık', dialogTitle: 'seç' };
const TEXT = serializeJournal(addVisit(EMPTY_JOURNAL, 'yer', '23-harput-kalesi', '2026-10-01'));

function setup(files: Record<string, string>, download: BackupExporterDeps['download'] = () => {}) {
  const adapter = createMemoryAdapter(files);
  const writes = [vi.spyOn(adapter, 'writeText'), vi.spyOn(adapter, 'rename'), vi.spyOn(adapter, 'remove')];
  const deps: BackupExporterDeps = {
    native: false,
    now: () => 1,
    loadShare: async () => ({ share: async () => ({}) }),
    loadCacheFiles: async () => ({
      list: async () => [],
      write: async (path) => `file:///cache/${path}`,
      removeFolder: async () => {},
      removeFile: async () => {},
    }),
    download: vi.fn(download),
  };
  const record = vi.fn(async () => {});
  const run = () => rescueBackup(adapter, TODAY, TEXTS, deps, record);
  const untouched = () => {
    writes.forEach((spy) => expect(spy).not.toHaveBeenCalled());
    expect(Object.fromEntries(adapter.files)).toEqual(files);
  };
  return { adapter, deps, record, run, untouched };
}

describe('rescueBackup', () => {
  it('defteri doğru dosya adı ve metinle verir, deftere yazmaz, son yedeği kaydeder', async () => {
    const { deps, record, run, untouched } = setup({ [CURRENT_FILE]: TEXT });
    expect(await run()).toEqual({ outcome: 'downloaded', fromCopy: false });
    expect(deps.download).toHaveBeenCalledWith(`turkiye-atlasi-yedek-${TODAY}.json`, TEXT);
    expect(record).toHaveBeenCalledTimes(1);
    untouched();
  });

  it('eski biçimli dosyada hiçbir şey yazmaz', async () => {
    const { run, untouched } = setup({ [CURRENT_FILE]: v3FixtureText('s3-cok-ziyaretli.json') });
    expect(await run()).toEqual({ outcome: 'downloaded', fromCopy: false });
    untouched();
  });

  it.each([
    ['asıl dosya bozuk, yeni dosya sağlam', { [CURRENT_FILE]: 'bozuk', [NEW_FILE]: TEXT }, false],
    ['asıl dosya yok, yeni dosya sağlam', { [NEW_FILE]: TEXT }, false],
    ['asıl dosya bozuk, yalnız önceki kopya sağlam', { [CURRENT_FILE]: 'bozuk', [PREVIOUS_FILE]: TEXT }, true],
    ['asıl dosya yok, yalnız önceki kopya sağlam', { [PREVIOUS_FILE]: TEXT }, true],
  ] as [string, Record<string, string>, boolean][])('%s: yedek oradan verilir, diske yazılmaz', async (_name, files, fromCopy) => {
    const { deps, record, run, untouched } = setup(files);
    expect(await run()).toEqual({ outcome: 'downloaded', fromCopy });
    expect(deps.download).toHaveBeenCalledWith(`turkiye-atlasi-yedek-${TODAY}.json`, TEXT);
    expect(record).toHaveBeenCalledTimes(1);
    untouched();
  });

  it('asıl dosya geçerli, yeni dosya farklı: yedek yeni dosyanın içeriğiyle alınır, diske yazılmaz, not yok', async () => {
    const newer = serializeJournal(addVisit(EMPTY_JOURNAL, 'yer', '23-daha-yeni', '2026-10-02'));
    const { deps, record, run, untouched } = setup({ [CURRENT_FILE]: TEXT, [NEW_FILE]: newer });
    expect(await run()).toEqual({ outcome: 'downloaded', fromCopy: false });
    expect(deps.download).toHaveBeenCalledWith(`turkiye-atlasi-yedek-${TODAY}.json`, newer);
    expect(record).toHaveBeenCalledTimes(1);
    untouched();
  });

  it('okunamayan dosyada ve sağlam kopyası olmayan bozuk dosyada hata sonucu döner; hiçbir şey verilmez', async () => {
    const unreadable = setup({ [CURRENT_FILE]: TEXT });
    vi.spyOn(unreadable.adapter, 'readText').mockRejectedValue(new Error('okunamadı'));
    const corrupt = setup({ [CURRENT_FILE]: 'bozuk' });
    const emptyCopy = setup({ [CURRENT_FILE]: 'bozuk', [PREVIOUS_FILE]: serializeJournal(EMPTY_JOURNAL) });
    for (const { deps, record, run, untouched } of [unreadable, corrupt, emptyCopy]) {
      expect(await run()).toEqual({ outcome: 'read-failed', fromCopy: false });
      expect(deps.download).not.toHaveBeenCalled();
      expect(record).not.toHaveBeenCalled();
      untouched();
    }
  });

  it('boş defterde dosya vermez', async () => {
    const { deps, run, untouched } = setup({});
    expect(await run()).toEqual({ outcome: 'empty', fromCopy: false });
    untouched();
    expect(deps.download).not.toHaveBeenCalled();
  });

  it('telefonda menü reddi ile dosyanın yazılamaması ayrı sonuçtur; vazgeçme iptaldir; yalnızca teslimde kayıt yazılır', async () => {
    const reject = (error: Error) => async () => {
      throw error;
    };
    for (const [outcome, override] of [
      ['menu-failed', { loadShare: async () => ({ share: reject(new Error('Failed to find configured root')) }) }],
      ['menu-failed', { loadShare: async () => ({ share: reject(new Error('')) }) }],
      ['cancelled', { loadShare: async () => ({ share: reject(new Error('Share canceled')) }) }],
      ['export-failed', { loadCacheFiles: reject(new Error('disk dolu')) }],
    ] as [string, Partial<BackupExporterDeps>][]) {
      const { deps, record, untouched } = setup({ [CURRENT_FILE]: TEXT });
      const adapter = createMemoryAdapter({ [CURRENT_FILE]: TEXT });
      const result = await rescueBackup(adapter, TODAY, TEXTS, { ...deps, native: true, ...override }, record);
      expect(result, outcome).toEqual({ outcome, fromCopy: false });
      expect(record).not.toHaveBeenCalled();
      untouched();
    }
  });

  it('dosya verilemezse hata sonucu döner, son yedek kaydedilmez', async () => {
    const { record, run, untouched } = setup({ [CURRENT_FILE]: TEXT }, () => {
      throw new Error('indirilemedi');
    });
    expect(await run()).toEqual({ outcome: 'export-failed', fromCopy: false });
    expect(record).not.toHaveBeenCalled();
    untouched();
  });
});
