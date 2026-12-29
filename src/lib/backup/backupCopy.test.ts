// Yedek almanın önbellekteki yeri ve temizliği: gerçek yükleyici, eklentinin Android davranışını taklit eden sahte
// dosya sistemi üstünde çalışır. Menüye verilen her yol dosya sağlayıcısının kökünün (paylas/) altında olmalıdır.
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { EMPTY_JOURNAL, addVisit, serializeJournal } from '../journal/model';
import { CURRENT_FILE, createMemoryAdapter } from '../journal/storage';
import { createFakeFilesystem, type FakeFilesystem } from '../share/fakeFilesystem.testHelper';
import { platformShareDeps, shareFile } from '../share/shareFile';
import type { ShareRequest } from '../share/shareMenu';
import { backupFileName } from './backup';
import { exportBackup, platformExporterDeps, type BackupExporterDeps } from './exporter';
import { rescueBackup } from './rescue';

const current = vi.hoisted(() => ({ fake: null as unknown as FakeFilesystem }));

vi.mock('@capacitor/filesystem', async (importOriginal) => {
  const { asPlugin } = await import('../share/fakeFilesystem.testHelper');
  return { ...(await importOriginal<typeof import('@capacitor/filesystem')>()), Filesystem: asPlugin(() => current.fake.plugin) };
});

const NOW = Date.UTC(2026, 11, 23, 12, 0);
const DAY = 24 * 60 * 60 * 1000;
const CACHE = 'file:///data/user/0/app/cache/';
const TODAY = '2026-12-23';
const NAME = backupFileName(TODAY);
const TEXTS = { title: 'başlık', dialogTitle: 'seç' };
const journal = addVisit(EMPTY_JOURNAL, 'yer', '23-harput-kalesi', '2026-10-01');

let fake: FakeFilesystem;
let clock: number;
let menus: ShareRequest[];

const loadShare = async () => ({
  share: async (request: ShareRequest) => {
    menus.push(request);
    return {};
  },
});

const deps = (): BackupExporterDeps => ({ ...platformExporterDeps(), native: true, now: () => clock, loadShare });

beforeEach(() => {
  fake = createFakeFilesystem('file://');
  clock = NOW;
  menus = [];
  current.fake = fake;
});

describe('yedeğin önbellekteki kopyası', () => {
  it('anın klasörüne birebir yazılır, menü o dosyayı alır; kökte dosya kalmaz', async () => {
    expect(await exportBackup(journal, TODAY, TEXTS, deps())).toBe('shared');
    expect(menus.map(({ files }) => files)).toEqual([[`${CACHE}paylas/${NOW}/${NAME}`]]);
    expect(new TextDecoder().decode(fake.bytesAt(menus[0].files[0]))).toBe(serializeJournal(journal));
    expect(fake.has('CACHE', NAME)).toBe(false);
    expect(fake.calls.filter(({ directory }) => directory !== 'CACHE')).toEqual([]);
  });

  it('aynı gün alınan iki yedek iki ayrı klasördedir', async () => {
    await exportBackup(journal, TODAY, TEXTS, deps());
    clock += 1;
    await exportBackup(journal, TODAY, TEXTS, deps());
    expect(menus.map(({ files }) => files[0])).toEqual([`${CACHE}paylas/${NOW}/${NAME}`, `${CACHE}paylas/${NOW + 1}/${NAME}`]);
    expect(fake.has('CACHE', `paylas/${NOW}/${NAME}`)).toBe(true);
  });

  it('yedek alınırken eski klasörler ve kökte kalan eski kopyalar silinir; yenisi ve taze olanlar kalır', async () => {
    const oldBackup = backupFileName('2026-12-01');
    const freshBackup = backupFileName('2026-12-22');
    fake.seedFile('CACHE', `paylas/${NOW - 2 * DAY}/a.png`);
    fake.seedFile('CACHE', `paylas/${NOW - 60_000}/a.png`);
    fake.seedFile('CACHE', oldBackup, NOW - 2 * DAY);
    fake.seedFile('CACHE', freshBackup, NOW - 60_000);
    await exportBackup(journal, TODAY, TEXTS, deps());
    expect(fake.has('CACHE', `paylas/${NOW - 2 * DAY}`)).toBe(false);
    expect(fake.has('CACHE', oldBackup)).toBe(false);
    expect(fake.has('CACHE', `paylas/${NOW - 60_000}/a.png`)).toBe(true);
    expect(fake.has('CACHE', freshBackup)).toBe(true);
    expect(fake.has('CACHE', `paylas/${NOW}/${NAME}`)).toBe(true);
  });

  it('platformExporterDeps’in saati gerçek saattir: klasör o anın adını alır, eskilik ona göre ölçülür', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    try {
      vi.setSystemTime(NOW);
      const oldBackup = backupFileName('2026-12-01');
      fake.seedFile('CACHE', `paylas/${NOW - DAY - 1}/a.png`);
      fake.seedFile('CACHE', `paylas/${NOW - DAY}/a.png`);
      fake.seedFile('CACHE', oldBackup, NOW - DAY - 1);
      // now ezilmez: sınanan platformExporterDeps’in kendi saatidir.
      await exportBackup(journal, TODAY, TEXTS, { ...platformExporterDeps(), native: true, loadShare });
      expect(menus.map(({ files }) => files)).toEqual([[`${CACHE}paylas/${NOW}/${NAME}`]]);
      expect(fake.has('CACHE', `paylas/${NOW - DAY - 1}`)).toBe(false);
      expect(fake.has('CACHE', oldBackup)).toBe(false);
      expect(fake.has('CACHE', `paylas/${NOW - DAY}/a.png`)).toBe(true);
    } finally {
      vi.useRealTimers();
    }
  });

  it('temizliğin hatası yedeği engellemez', async () => {
    fake.seedFile('CACHE', `paylas/${NOW - 2 * DAY}/a.png`);
    fake.seedFile('CACHE', backupFileName('2026-12-01'), NOW - 2 * DAY);
    fake.failWhen(({ method }) => ['readdir', 'rmdir', 'deleteFile'].includes(method));
    expect(await exportBackup(journal, TODAY, TEXTS, deps())).toBe('shared');
    fake.failWhen(({ method }) => ['rmdir', 'deleteFile'].includes(method));
    clock += 1;
    expect(await exportBackup(journal, TODAY, TEXTS, deps())).toBe('shared');
    expect(menus).toHaveLength(2);
  });
});

describe('menüye verilen yollar', () => {
  it('paylaşım, yedek alma ve kurtarma yedeği yalnız paylas/<an>/ altını verir', async () => {
    const share = { ...platformShareDeps(), native: true, now: () => clock, loadShare };
    await shareFile(
      { name: 'turkiye-atlasi-2026.png', content: { kind: 'binary', bytes: new Uint8Array([1]), mimeType: 'image/png' }, title: 't', dialogTitle: 'd' },
      share,
    );
    clock += 1;
    await exportBackup(journal, TODAY, TEXTS, deps());
    clock += 1;
    const adapter = createMemoryAdapter({ [CURRENT_FILE]: serializeJournal(journal) });
    expect(await rescueBackup(adapter, TODAY, TEXTS, deps(), async () => {})).toEqual({ outcome: 'shared', fromCopy: false });
    expect(menus.flatMap(({ files }) => files)).toEqual([
      `${CACHE}paylas/${NOW}/turkiye-atlasi-2026.png`,
      `${CACHE}paylas/${NOW + 1}/${NAME}`,
      `${CACHE}paylas/${NOW + 2}/${NAME}`,
    ]);
  });
});
