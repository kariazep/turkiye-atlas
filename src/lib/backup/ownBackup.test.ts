// Kendi eklediğin yerler yedekte: her yerde geçtikleri defter başka kuruluma eksiksiz geçer ve dosya, bu biçimi okuyan
// daha eski sürümün (1.14.0) tanıdığı alanların dışına çıkmaz. O sürüm yerleri göstermez ama okur, saklar, geri yazar.
import { describe, expect, it } from 'vitest';
import { atlasFor } from '../../data/atlas/merged';
import { createJournalController, readyState } from '../journal/controller';
import { EMPTY_JOURNAL, parseJournalFile, type Journal } from '../journal/model';
import { CURRENT_FILE, createJournalStorage, createMemoryAdapter } from '../journal/storage';
import { backupText, parseBackup } from './backup';

const [YER, MEKAN, ATLAS] = ['yer:kmja3kb12', 'mekan:kmja3kb13', 'yer:23-harput-kalesi'];
const journal: Journal = {
  ...EMPTY_JOURNAL,
  trips: { gmja3k2x1: { name: 'Harput', start: '2026-12-19', end: '2026-12-21', route: { stops: [YER, ATLAS, MEKAN], manual: true } } },
  lists: { lmja3k9z0: { name: 'Aile', color: 'teal', items: [YER, MEKAN, ATLAS] } },
  own: {
    [YER]: { name: 'Dedemin bağı 🍇', province: 23, district: 'Sivrice', kind: 'doga', lat: 38.5, lon: 39.25, note: 'Anahtar\nkomşuda.' },
    [MEKAN]: { name: 'Köşedeki fırın', province: 23 },
  },
  rankings: { 'yer:doga': [YER], 'liste:lmja3k9z0': [YER, ATLAS] },
  closed: [MEKAN],
  entries: {
    [YER]: { visits: [{ date: '2026-12-20', note: 'Güzeldi', rating: 5, trip: 'gmja3k2x1' }, {}], again: true },
    [MEKAN]: { wish: '2026-12-20' },
    [ATLAS]: { visits: [{ date: '2026-12-20' }] },
  },
};
const TODAY = '2026-12-23';

describe('kendi yerin yedekte', () => {
  it('yedek başka kurulumda geri yüklenir: defter, dosya ve birleşik dizin aynıdır', async () => {
    const text = backupText(journal);
    const parsed = parseBackup(text, TODAY);
    if (!parsed.ok) {
      throw new Error(parsed.error);
    }
    expect(parsed.journal).toEqual(journal);
    const adapter = createMemoryAdapter();
    const controller = createJournalController({ storage: createJournalStorage(adapter), initialState: readyState(EMPTY_JOURNAL) });
    await expect(controller.replaceJournal(parsed.journal)).resolves.toBe('saved');
    expect(adapter.files.get(CURRENT_FILE)).toBe(text);
    expect(atlasFor(controller.getState().journal)[23]).toEqual(atlasFor(journal)[23]);
    controller.dispose();
  });

  it('dosyanın sürümü ve alan adları 1.14.0’ın okuduklarıdır: yeni alan, o sürümde yedeği okunmaz yapar', () => {
    const file = JSON.parse(backupText(journal)) as Record<string, unknown> & { own: Record<string, object> };
    expect(file.schemaVersion).toBe(4);
    expect(Object.keys(file).sort()).toEqual(['closed', 'entries', 'lists', 'own', 'rankings', 'schemaVersion', 'trips']);
    expect(Object.keys(file.own[YER]).sort()).toEqual(['district', 'kind', 'lat', 'lon', 'name', 'note', 'province']);
    expect(Object.keys(file.own[MEKAN]).sort()).toEqual(['name', 'province']);
  });

  it('okunup yeniden yazılan dosya bayt bayt aynıdır', () => {
    const text = backupText(journal);
    expect(backupText(parseJournalFile(text).journal)).toBe(text);
  });
});
