// Yedek dosyası: katı doğrulama, dosya adı ve özet. Kabul ölçütü 9'un (02-urun.md) telefonsuz kanıtı da burada:
// yedek → (uygulama silinip kurulur: boş klasör) → geri yükleme → bütün işaret ve notlar aynen geri gelir.
import { describe, expect, it } from 'vitest';
import { MAX_NOTE_LENGTH, addMark, serializeJournal, setMarkNote, EMPTY_JOURNAL, todayIso, type Journal } from '../journal/model';
import { CURRENT_FILE, createJournalStorage, createMemoryAdapter } from '../journal/storage';
import {
  MAX_BACKUP_BYTES,
  backupFileName,
  backupText,
  parseBackup,
  readBackupFile,
  summarizeJournal,
  type BackupError,
} from './backup';

const TODAY = '2026-12-14';

// Gerçekçi bir defter: üç tür, Türkçe harfler, satır sonu, tırnak ve en uzun not.
const journal: Journal = [
  ['yer', '23-harput-kalesi', '2026-10-01', 'Gün batımında çık; surlar güzel.'],
  ['lezzet', '23-harput-koftesi', '2026-10-05', 'İçli, "ekşili" olanı iste.\nİkinci satır: ığüşöç İĞÜŞÖÇ'],
  ['mekan', '23-bir-mekan', '2026-09-30', ''],
  ['yer', '81-ileride-gelecek-kayit', '2026-12-14', 'x'.repeat(MAX_NOTE_LENGTH)],
].reduce(
  (j, [type, id, date, note]) =>
    setMarkNote(addMark(j, type as 'yer' | 'lezzet' | 'mekan', id, date), type as 'yer' | 'lezzet' | 'mekan', id, note),
  EMPTY_JOURNAL,
);

function rejectReason(text: string, today = TODAY): BackupError | 'ok' {
  const result = parseBackup(text, today);
  return result.ok ? 'ok' : result.error;
}

function withMarks(marks: unknown): string {
  return JSON.stringify({ schemaVersion: 1, marks });
}

describe('dosya adı ve içerik', () => {
  it('ad yerel tarihi taşır: turkiye-atlasi-yedek-YYYY-AA-GG.json', () => {
    expect(backupFileName('2026-12-14')).toBe('turkiye-atlasi-yedek-2026-12-14.json');
    // Gece yarısından sonra yerel gün kullanılır (todayIso, UTC değil).
    expect(backupFileName(todayIso(new Date(2027, 0, 1, 0, 15)))).toBe('turkiye-atlasi-yedek-2027-01-01.json');
  });

  it('içerik kayıt dosyasıyla birebir aynı: düz JSON, şema sürümü 1', () => {
    const text = backupText(journal);
    expect(text).toBe(serializeJournal(journal));
    expect(JSON.parse(text).schemaVersion).toBe(1);
    expect(text.endsWith('\n')).toBe(true);
  });
});

describe('ölçüt 9: yedek ve geri yükleme gidiş-dönüşü', () => {
  it('yedek → parse → serialize: bütün işaret, tarih ve notlar aynen gelir', () => {
    const text = backupText(journal);
    const result = parseBackup(text, TODAY);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.journal).toEqual(journal);
    expect(serializeJournal(result.journal)).toBe(text);
    expect(Object.keys(result.journal.marks)).toHaveLength(4);
    expect(result.journal.marks['lezzet:23-harput-koftesi'].note).toBe(
      'İçli, "ekşili" olanı iste.\nİkinci satır: ığüşöç İĞÜŞÖÇ',
    );
    expect(result.journal.marks['yer:81-ileride-gelecek-kayit'].note).toHaveLength(MAX_NOTE_LENGTH);
  });

  it('uygulama silinip kurulunca (boş klasör) yedekten yüklenen defter dosyaya yazılır ve açılışta aynen gelir', async () => {
    const text = backupText(journal);
    const fresh = createMemoryAdapter();
    const storage = createJournalStorage(fresh);
    expect((await storage.load()).journal).toEqual(EMPTY_JOURNAL);
    const result = await readBackupFile({ size: text.length, text: async () => text }, TODAY);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    await storage.save(result.journal);
    expect(fresh.files.get(CURRENT_FILE)).toBe(text);
    expect((await createJournalStorage(fresh).load()).journal).toEqual(journal);
  });

  it('boş defterin yedeği de geçerlidir', () => {
    const result = parseBackup(backupText(EMPTY_JOURNAL), TODAY);
    expect(result).toEqual({ ok: true, journal: EMPTY_JOURNAL });
  });

  it('atlasta bulunmayan kimlikler geçerlidir (ileride gelecek içerik)', () => {
    expect(rejectReason(withMarks({ 'mekan:99-hic-olmayan': { date: '2026-01-01', note: '' } }))).toBe('ok');
  });
});

describe('katı doğrulama: dosyanın tamamı reddedilir', () => {
  it('JSON değilse', () => {
    for (const text of ['', 'merhaba', '{', '{"schemaVersion":1,"marks":{}', '\u0000']) {
      expect(rejectReason(text), JSON.stringify(text)).toBe('not-json');
    }
  });

  it('yedek yapısında değilse', () => {
    const cases = [
      'null',
      '[]',
      '1',
      '"metin"',
      '{}',
      JSON.stringify({ marks: {} }),
      JSON.stringify({ schemaVersion: 1 }),
      JSON.stringify({ schemaVersion: 1, marks: {}, ek: true }),
      JSON.stringify({ schemaVersion: 1, marks: [] }),
      JSON.stringify({ schemaVersion: 1, marks: null }),
      JSON.stringify({ schemaVersion: 1, marks: 'x' }),
    ];
    for (const text of cases) {
      expect(rejectReason(text), text).toBe('not-backup');
    }
  });

  it('şema sürümü 1 değilse', () => {
    for (const version of [0, 2, '1', null, 1.5]) {
      expect(rejectReason(JSON.stringify({ schemaVersion: version, marks: {} })), String(version)).toBe(
        'unsupported-version',
      );
    }
  });

  it('anahtar parseMarkKey ile geçersizse', () => {
    for (const key of ['', 'yer', 'yer:', ':23-x', 'sehir:23-x', 'Yer:23-x', '__proto__']) {
      expect(rejectReason(withMarks({ [key]: { date: '2026-01-01', note: '' } })), key).toBe('invalid-key');
    }
  });

  it('işaret nesnesi biçimsizse', () => {
    for (const value of [null, [], 'x', 1, { date: '2026-01-01' }, { note: '' }, { date: '2026-01-01', note: '', ek: 1 }]) {
      expect(rejectReason(withMarks({ 'yer:23-x': value })), JSON.stringify(value)).toBe('invalid-mark');
    }
  });

  it('tarih gerçek bir takvim günü değilse', () => {
    for (const date of ['2026-02-30', '2027-02-29', '2026-13-01', '26-01-01', '01.01.2026', '', 20260101, null]) {
      expect(rejectReason(withMarks({ 'yer:23-x': { date, note: '' } })), String(date)).toBe('invalid-date');
    }
  });

  it('tarih bugünden sonraysa', () => {
    expect(rejectReason(withMarks({ 'yer:23-x': { date: '2026-12-15', note: '' } }))).toBe('future-date');
    expect(rejectReason(withMarks({ 'yer:23-x': { date: '2026-12-14', note: '' } }))).toBe('ok');
    expect(rejectReason(withMarks({ 'yer:23-x': { date: '2028-02-29', note: '' } }), '2028-02-29')).toBe('ok');
  });

  it('not dize değilse ya da 500 karakteri aşıyorsa', () => {
    for (const note of [null, 1, ['a'], { a: 1 }, 'x'.repeat(MAX_NOTE_LENGTH + 1)]) {
      const label = typeof note === 'string' ? `uzunluk ${note.length}` : JSON.stringify(note);
      expect(rejectReason(withMarks({ 'yer:23-x': { date: '2026-01-01', note } })), label).toBe('invalid-note');
    }
  });

  it('tek bir geçersiz kayıt bütün dosyayı reddeder; geçerliler yüklenmez', () => {
    const text = withMarks({
      'yer:23-a': { date: '2026-01-01', note: 'sağlam' },
      'yer:23-b': { date: '2026-01-02', note: 'sağlam' },
      'yer:23-c': { date: '2026-02-30', note: 'bozuk tarih' },
    });
    expect(parseBackup(text, TODAY)).toEqual({ ok: false, error: 'invalid-date' });
  });
});

describe('dosyayı okuma', () => {
  it('1 MB üstü dosya okunmadan reddedilir', async () => {
    let read = false;
    const result = await readBackupFile(
      {
        size: MAX_BACKUP_BYTES + 1,
        text: async () => {
          read = true;
          return backupText(journal);
        },
      },
      TODAY,
    );
    expect(result).toEqual({ ok: false, error: 'too-large' });
    expect(read).toBe(false);
    const exact = backupText(journal);
    expect((await readBackupFile({ size: MAX_BACKUP_BYTES, text: async () => exact }, TODAY)).ok).toBe(true);
  });

  it('okuma hatası read-failed olur', async () => {
    const result = await readBackupFile(
      {
        size: 10,
        text: async () => {
          throw new Error('okunamadı');
        },
      },
      TODAY,
    );
    expect(result).toEqual({ ok: false, error: 'read-failed' });
  });
});

describe('özet', () => {
  it('işaret sayısı ve en son tarih', () => {
    expect(summarizeJournal(journal)).toEqual({ count: 4, latestDate: '2026-12-14' });
    expect(summarizeJournal(EMPTY_JOURNAL)).toEqual({ count: 0, latestDate: null });
  });
});
