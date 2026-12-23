// Yedek dosyası: katı doğrulama, dosya adı ve özet. Kabul ölçütü 9'un (02-urun.md) telefonsuz kanıtı da burada:
// yedek → (uygulama silinip kurulur: boş klasör) → geri yükleme → bütün işaret ve notlar aynen geri gelir.
import { describe, expect, it } from 'vitest';
import {
  MAX_NOTE_LENGTH,
  MAX_VISITS,
  EMPTY_JOURNAL,
  addVisit,
  parseJournalFile,
  serializeJournal,
  setGoal,
  setStampThreshold,
  todayIso,
  updateVisit,
  type Journal,
} from '../journal/model';
import { atlasByPlate } from '../../data/atlas/index';
import { V1_FIXTURE_NAMES, V2_FIXTURE_NAMES, asVersion3, v1FixtureText, v2FixtureText } from '../journal/fixtures.testHelper';
import { CURRENT_FILE, createJournalStorage, createMemoryAdapter } from '../journal/storage';
import {
  MAX_BACKUP_BYTES,
  backupFileName,
  backupText,
  parseBackup,
  readBackupFile,
  restorePanelInputs,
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
    updateVisit(
      addVisit(j, type as 'yer' | 'lezzet' | 'mekan', id, date),
      type as 'yer' | 'lezzet' | 'mekan',
      id,
      0,
      { note },
      TODAY,
    ),
  EMPTY_JOURNAL,
);

function rejectReason(text: string, today = TODAY): BackupError | 'ok' {
  const result = parseBackup(text, today);
  return result.ok ? 'ok' : result.error;
}

function withMarks(marks: unknown): string {
  return JSON.stringify({ schemaVersion: 1, marks });
}

function withEntries(entries: unknown): string {
  return JSON.stringify({ schemaVersion: 3, entries });
}

describe('dosya adı ve içerik', () => {
  it('ad yerel tarihi taşır: turkiye-atlasi-yedek-YYYY-AA-GG.json', () => {
    expect(backupFileName('2026-12-14')).toBe('turkiye-atlasi-yedek-2026-12-14.json');
    // Gece yarısından sonra yerel gün kullanılır (todayIso, UTC değil).
    expect(backupFileName(todayIso(new Date(2027, 0, 1, 0, 15)))).toBe('turkiye-atlasi-yedek-2027-01-01.json');
  });

  it('içerik kayıt dosyasıyla birebir aynı: düz JSON, şema sürümü 3', () => {
    const text = backupText(journal);
    expect(text).toBe(serializeJournal(journal));
    expect(JSON.parse(text).schemaVersion).toBe(3);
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
    expect(Object.keys(result.journal.entries)).toHaveLength(4);
    expect(result.journal.entries['lezzet:23-harput-koftesi'].visits?.[0].note).toBe(
      'İçli, "ekşili" olanı iste.\nİkinci satır: ığüşöç İĞÜŞÖÇ',
    );
    expect(result.journal.entries['yer:81-ileride-gelecek-kayit'].visits?.[0].note).toHaveLength(MAX_NOTE_LENGTH);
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
    expect(result).toEqual({ ok: true, journal: EMPTY_JOURNAL, sourceVersion: 3 });
  });

  it('atlasta bulunmayan kimlikler geçerlidir (ileride gelecek içerik)', () => {
    expect(rejectReason(withMarks({ 'mekan:99-hic-olmayan': { date: '2026-01-01', note: '' } }))).toBe('ok');
  });
});

describe('bütün sürümlerin yedeği', () => {
  it('eski biçimli yedek kabul edilir ve çevrilir; hiçbir işaret kaybolmaz', () => {
    for (const name of V1_FIXTURE_NAMES) {
      // Bir örnek bilerek ileri tarihlidir; bugünü ondan sonraya alıp yapıyı sınarız.
      const result = parseBackup(v1FixtureText(name), '2099-12-31');
      expect(result, name).toStrictEqual({ ok: true, ...parseJournalFile(v1FixtureText(name)) });
      expect(result, name).toMatchObject({ sourceVersion: 1 });
    }
  });

  it('eski biçimli yedekteki ileri tarih reddedilir', () => {
    expect(rejectReason(v1FixtureText('s1-ileri-tarih.json'))).toBe('future-date');
  });

  it('1.9.0 – 1.12.0 yedeği (sürüm 2) kabul edilir ve çevrilir; yalnızca sürüm numarası değişir', () => {
    for (const name of V2_FIXTURE_NAMES) {
      const result = parseBackup(v2FixtureText(name), '2099-12-31');
      expect(result, name).toMatchObject({ ok: true, sourceVersion: 2 });
      expect(result.ok && backupText(result.journal), name).toBe(asVersion3(v2FixtureText(name)));
    }
    expect(rejectReason(v2FixtureText('s2-ileri-tarih.json'))).toBe('future-date');
  });

  it('tarihsiz ziyaret ileri tarih sayılmaz; yanındaki ileri tarih yine reddedilir', () => {
    expect(rejectReason(withEntries({ 'yer:23-x': { visits: [{}, { rating: 5 }] } }))).toBe('ok');
    expect(rejectReason(withEntries({ 'yer:23-x': { visits: [{}, { date: '2026-12-15' }] } }))).toBe('future-date');
  });

  it('hedefler ve damga eşiği yedekle taşınır; bozuksa kendi nedeniyle reddedilir', () => {
    const withGoals = setStampThreshold(setGoal(journal, 2027, 'provinces', 12), { places: 10, foods: 5 });
    const text = backupText(withGoals);
    expect(parseBackup(text, TODAY)).toStrictEqual({ ok: true, journal: withGoals, sourceVersion: 3 });
    expect(rejectReason(text.replace('"provinces": 12', '"provinces": 82'))).toBe('invalid-goals');
    expect(rejectReason(text.replace('"places": 10', '"places": 4'))).toBe('invalid-goals');
  });

  it('yeni biçimli yedek bütün alanlarıyla kabul edilir', () => {
    const entries = {
      'lezzet:23-a': {
        again: true,
        visits: [{ date: '2026-08-14', rating: 4, with: 'Ailemle', where: { venue: '23-b' }, note: 'Örnek not.' }, { date: '2025-01-01' }],
      },
      'yer:23-c': { wish: TODAY },
      'alinir:23-d': { visits: [{ date: '2026-02-02' }] },
    };
    expect(parseBackup(withEntries(entries), TODAY)).toStrictEqual({
      ok: true,
      sourceVersion: 3,
      journal: { schemaVersion: 3, entries },
    });
  });

  it('yeni biçimde ileri tarihli ziyaret ve ileri tarihli istek reddedilir', () => {
    expect(rejectReason(withEntries({ 'yer:23-x': { visits: [{ date: '2026-01-01' }, { date: '2026-12-15' }] } }))).toBe('future-date');
    expect(rejectReason(withEntries({ 'yer:23-x': { wish: '2026-12-15' } }))).toBe('future-date');
  });

  it('yeni biçimin ret nedenleri', () => {
    const visit = { date: '2026-01-01' };
    const cases: [unknown, BackupError][] = [
      [{ 'sehir:x': { visits: [visit] } }, 'invalid-key'],
      [{ 'yer:x': {} }, 'invalid-mark'],
      [{ 'yer:x': { wish: '2026-02-30' } }, 'invalid-date'],
      [{ 'yer:x': { visits: [{ ...visit, note: '' }] } }, 'invalid-note'],
      [{ 'yer:x': { visits: [{ ...visit, rating: 6 }] } }, 'invalid-field'],
      [{ 'yer:x': { again: 1, visits: [visit] } }, 'invalid-field'],
      [[], 'not-backup'],
    ];
    for (const [entries, error] of cases) {
      expect(rejectReason(withEntries(entries)), JSON.stringify(entries)).toBe(error);
    }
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

  it('şema sürümü tanınmıyorsa', () => {
    for (const version of [0, 4, '1', '3', null, 1.5]) {
      expect(rejectReason(JSON.stringify({ schemaVersion: version, entries: {} })), String(version)).toBe('unsupported-version');
      expect(rejectReason(JSON.stringify({ schemaVersion: version, marks: {} })), String(version)).toBe(
        'unsupported-version',
      );
    }
  });

  it('anahtar geçersizse', () => {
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
  it('5 MB üstü dosya okunmadan reddedilir', async () => {
    expect(MAX_BACKUP_BYTES).toBe(5 * 1024 * 1024);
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

describe('yedeğin boyutu', () => {
  it('atlasın her kaydı uzun notlu, en çok gidilen yirmi kayıt ellişer ziyaretli defterin yedeği sınırın altındadır', () => {
    const note = 'Örnek not: gün batımında çık, ışık güzel; çığlık atan kuşları dinle. '.repeat(8).slice(0, MAX_NOTE_LENGTH);
    const visit = { date: '2026-08-14', rating: 5, with: 'Ailemle ve arkadaşlarımla birlikte', note } as const;
    const keys = Object.values(atlasByPlate).flatMap(({ places, foods, venues }) => [
      ...places.map(({ id }) => `yer:${id}`),
      ...foods.map(({ id }) => `lezzet:${id}`),
      ...venues.map(({ id }) => `mekan:${id}`),
    ]);
    const large: Journal = {
      schemaVersion: 3,
      stamp: { places: 10, foods: 5 },
      goals: Object.fromEntries(Array.from({ length: 201 }, (_, index) => [String(1900 + index), { provinces: 81, places: 500, foods: 500 }])),
      entries: Object.fromEntries(
        keys.map((key, index) => [key, { again: true, visits: Array.from({ length: index < 20 ? MAX_VISITS : 1 }, () => visit) }]),
      ),
    };
    const text = backupText(large);
    expect(note).toHaveLength(MAX_NOTE_LENGTH);
    expect(keys.length).toBeGreaterThan(2000);
    expect(new TextEncoder().encode(text).length).toBeLessThan(MAX_BACKUP_BYTES);
    expect(parseBackup(text, TODAY)).toMatchObject({ ok: true });
  });
});

describe('onay panelinin girdileri', () => {
  const plain = parseJournalFile(backupText(journal));
  const withGoal = parseJournalFile(backupText(setGoal(journal, 2026, 'foods', 5)));
  const withStamp = parseJournalFile(backupText(setStampThreshold(journal, { places: 3, foods: 1 })));

  it('hedef ya da eşik şimdiki defterde veya yedekte varsa onların da değişeceği bildirilir', () => {
    expect(restorePanelInputs(plain, journal)).toEqual({
      backup: summarizeJournal(journal),
      sourceVersion: 3,
      currentCount: 4,
      replacesGoals: false,
    });
    for (const other of [withGoal, withStamp]) {
      expect(restorePanelInputs(other, journal).replacesGoals).toBe(true);
      expect(restorePanelInputs(plain, other.journal).replacesGoals).toBe(true);
    }
  });
});

describe('özet', () => {
  it('kayıt, ziyaret ve istek sayısı ve en son tarih', () => {
    expect(summarizeJournal(journal)).toEqual({ records: 4, visits: 4, wishes: 0, latestDate: '2026-12-14' });
    expect(summarizeJournal(EMPTY_JOURNAL)).toEqual({ records: 0, visits: 0, wishes: 0, latestDate: null });
    const mixed: Journal = {
      schemaVersion: 3,
      entries: {
        'yer:a': { visits: [{ date: '2026-03-01' }, { date: '2025-01-01' }] },
        'yer:b': { wish: '2026-04-01' },
      },
    };
    expect(summarizeJournal(mixed)).toEqual({ records: 2, visits: 2, wishes: 1, latestDate: '2026-04-01' });
  });

  it('tarihsiz ziyaret sayılır ama en son tarihi etkilemez; hepsi tarihsizse tarih yoktur', () => {
    const undated: Journal = { schemaVersion: 3, entries: { 'yer:a': { visits: [{}, { rating: 5 }] } } };
    expect(summarizeJournal(undated)).toEqual({ records: 1, visits: 2, wishes: 0, latestDate: null });
    const both: Journal = { schemaVersion: 3, entries: { ...undated.entries, 'yer:b': { visits: [{ date: '2025-01-01' }, {}] } } };
    expect(summarizeJournal(both)).toEqual({ records: 2, visits: 4, wishes: 0, latestDate: '2025-01-01' });
  });
});
