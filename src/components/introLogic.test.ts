import { describe, expect, it } from 'vitest';
import { readyState, type JournalNotice } from '../lib/journal/controller';
import { EMPTY_JOURNAL, type Journal, type JournalRecord } from '../lib/journal/model';
import { EMPTY_PREFS, type Prefs } from '../lib/prefs/prefs';
import { strings } from '../strings';
import { shouldShowIntro } from './introLogic';

const journalWith = (key: string, record: JournalRecord): Journal => ({ schemaVersion: 3, entries: { [key]: record } });
const empty = readyState(EMPTY_JOURNAL);

describe('tanıtım kendiliğinden açılsın mı', () => {
  it('ayarlar okunmuş, tanıtım görülmemiş, defter sorunsuz ve boşsa açılır; öteki ayarlar engel değildir', () => {
    expect(shouldShowIntro(EMPTY_PREFS, empty)).toBe(true);
    const chosen: Prefs = { ...EMPTY_PREFS, appearance: { theme: 'dark', textSize: 'normal', contrast: 'normal', motion: 'normal' } };
    expect(shouldShowIntro(chosen, empty)).toBe(true);
  });

  it('ayarlar okunmadıysa açılmaz', () => {
    expect(shouldShowIntro(null, empty)).toBe(false);
  });

  it('tanıtım daha önce görüldüyse açılmaz', () => {
    expect(shouldShowIntro({ ...EMPTY_PREFS, introSeen: true }, empty)).toBe(false);
  });

  it('defter yüklenirken açılmaz', () => {
    expect(shouldShowIntro(EMPTY_PREFS, { ...empty, status: 'loading' })).toBe(false);
  });

  // Bütün bildirimler: metin tablosu her bildirim türünü taşımak zorundadır.
  for (const notice of Object.keys(strings.journal.notices) as JournalNotice[]) {
    it(`defterin "${notice}" bildirimi varsa açılmaz`, () => {
      expect(shouldShowIntro(EMPTY_PREFS, readyState(EMPTY_JOURNAL, notice))).toBe(false);
    });
  }

  it('defterde ziyaret varsa açılmaz', () => {
    const journal = journalWith('yer:23-harput-kalesi', { visits: [{ date: '2026-08-14' }] });
    expect(shouldShowIntro(EMPTY_PREFS, readyState(journal))).toBe(false);
  });

  it('defterde istek varsa açılmaz; atlasta bulunmayan kayıt da sayılır', () => {
    expect(shouldShowIntro(EMPTY_PREFS, readyState(journalWith('yer:23-harput-kalesi', { wish: '2026-12-01' })))).toBe(false);
    expect(shouldShowIntro(EMPTY_PREFS, readyState(journalWith('yer:99-artik-yok', { wish: '2026-12-01' })))).toBe(false);
  });
});
