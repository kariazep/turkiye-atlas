// Yedek dosyası: katı doğrulama, dosya adı ve özet. Kabul ölçütü 9'un (02-urun.md) telefonsuz kanıtı da burada:
// yedek → (uygulama silinip kurulur: boş klasör) → geri yükleme → bütün işaret ve notlar aynen geri gelir.
import { describe, expect, it } from 'vitest';
import {
  MAX_CLOSED,
  MAX_DISTRICT_LENGTH,
  MAX_LISTS,
  MAX_LIST_ITEMS,
  MAX_LIST_NAME_LENGTH,
  MAX_NOTE_LENGTH,
  MAX_OWN_NAME_LENGTH,
  MAX_OWN_PLACES,
  MAX_RANKED,
  MAX_RANKINGS,
  MAX_SECTION_NOTE_LENGTH,
  MAX_TRIPS,
  MAX_TRIP_NAME_LENGTH,
  MAX_TRIP_STOPS,
  MAX_VENUE_ID_LENGTH,
  MAX_VISITS,
  MAX_WITH_LENGTH,
  EMPTY_JOURNAL,
  addVisit,
  createList,
  createTrip,
  parseJournalFile,
  serializeJournal,
  setGoal,
  setStampThreshold,
  todayIso,
  updateVisit,
  type Journal,
} from '../journal/model';
import { atlasByPlate } from '../../data/atlas/index';
import { PLACE_KINDS } from '../../data/atlas/types';
import {
  V1_FIXTURE_NAMES,
  V2_FIXTURE_NAMES,
  V3_FIXTURE_NAMES,
  asCurrentVersion,
  v1FixtureText,
  v2FixtureText,
  v3FixtureText,
} from '../journal/fixtures.testHelper';
import { CURRENT_FILE, createJournalStorage, createMemoryAdapter } from '../journal/storage';
import {
  MAX_BACKUP_BYTES,
  backupFileName,
  backupText,
  exceedsBackupLimit,
  parseBackup,
  readBackupFile,
  restorePanelInputs,
  summarizeJournal,
  type BackupError,
  type FutureDates,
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

// Kabul edilen yedeğin ileri tarih bilgisi; reddedilen dosyada ret nedeni.
function futureOf(text: string, today = TODAY): FutureDates | BackupError | undefined {
  const result = parseBackup(text, today);
  return result.ok ? result.future : result.error;
}

function withMarks(marks: unknown): string {
  return JSON.stringify({ schemaVersion: 1, marks });
}

function withEntries(entries: unknown): string {
  return JSON.stringify({ schemaVersion: 4, entries });
}

describe('dosya adı ve içerik', () => {
  it('ad yerel tarihi taşır: turkiye-atlasi-yedek-YYYY-AA-GG.json', () => {
    expect(backupFileName('2026-12-14')).toBe('turkiye-atlasi-yedek-2026-12-14.json');
    // Gece yarısından sonra yerel gün kullanılır (todayIso, UTC değil).
    expect(backupFileName(todayIso(new Date(2027, 0, 1, 0, 15)))).toBe('turkiye-atlasi-yedek-2027-01-01.json');
  });

  it('içerik kayıt dosyasıyla birebir aynı: düz JSON, şema sürümü 4', () => {
    const text = backupText(journal);
    expect(text).toBe(serializeJournal(journal));
    expect(JSON.parse(text).schemaVersion).toBe(4);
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
    expect(result).toEqual({ ok: true, journal: EMPTY_JOURNAL, sourceVersion: 4 });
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

  it('eski biçimli yedekteki ileri tarih uyarıyla kabul edilir', () => {
    expect(parseBackup(v1FixtureText('s1-ileri-tarih.json'), TODAY)).toMatchObject({ ok: true, sourceVersion: 1 });
    expect(futureOf(v1FixtureText('s1-ileri-tarih.json'))).toEqual({ records: 1, latestDate: '2099-01-01' });
  });

  it('1.9.0 – 1.12.0 yedeği (sürüm 2) kabul edilir ve çevrilir; yalnızca sürüm numarası değişir', () => {
    for (const name of V2_FIXTURE_NAMES) {
      const result = parseBackup(v2FixtureText(name), '2099-12-31');
      expect(result, name).toMatchObject({ ok: true, sourceVersion: 2 });
      expect(result.ok && backupText(result.journal), name).toBe(asCurrentVersion(v2FixtureText(name)));
    }
    // Bir kayıtta istek, ötekinde ziyaret ileri tarihli.
    expect(futureOf(v2FixtureText('s2-ileri-tarih.json'))).toEqual({ records: 2, latestDate: '2099-01-02' });
  });

  it('1.13.0 yedeği (sürüm 3) kabul edilir ve çevrilir; yalnızca sürüm numarası değişir', () => {
    for (const name of V3_FIXTURE_NAMES) {
      const result = parseBackup(v3FixtureText(name), '2099-12-31');
      expect(result, name).toMatchObject({ ok: true, sourceVersion: 3 });
      expect(result.ok && backupText(result.journal), name).toBe(asCurrentVersion(v3FixtureText(name)));
    }
    expect(futureOf(v3FixtureText('s3-ileri-tarih.json'))).toEqual({ records: 2, latestDate: '2099-02-28' });
  });

  it('gezi, rota ve liste yedekle taşınır; ileri tarihli gezi uyarı vermez, ileri tarihli ziyaret verir', () => {
    const planned = createTrip(journal, 'gmja3k2x1', { name: 'Gezi', start: '2027-04-10', end: '2027-04-11', route: { stops: ['yer:23-a'] } });
    const full = createList(planned, 'lmja3k9z0', { name: 'Liste', color: 'teal', items: ['yer:23-a'] });
    const text = backupText(full);
    expect(parseBackup(text, TODAY)).toStrictEqual({ ok: true, journal: full, sourceVersion: 4 });
    expect(futureOf(text.replace('"date": "2026-10-01"', '"date": "2026-12-15"'))).toEqual({ records: 1, latestDate: '2026-12-15' });
  });

  it('bozuk yeni alan kendi nedeniyle reddedilir', () => {
    const roots: object[] = [
      { trips: {} },
      { trips: { gmja3k2x1: { name: 'Gezi', start: '2026-07-12' } } },
      { lists: { lmja3k9z0: { name: 'Liste', color: 'red' } } },
      { own: { 'yer:kmja3kb12': { name: 'Bağ', province: 82 } } },
      { rankings: { 'yer:diger-yok': ['yer:a'] } },
      { closed: ['lezzet:a'] },
    ];
    for (const root of roots) {
      expect(rejectReason(JSON.stringify({ schemaVersion: 4, ...root, entries: {} })), JSON.stringify(root)).toBe('invalid-section');
    }
    expect(rejectReason(withEntries({ 'yer:a': { visits: [{ trip: 'yok' }] } }))).toBe('invalid-section');
  });

  it('tarihsiz ziyaret ileri tarih sayılmaz; yanındaki ileri tarih yine sayılır', () => {
    expect(futureOf(withEntries({ 'yer:23-x': { visits: [{}, { rating: 5 }] } }))).toBeUndefined();
    expect(futureOf(withEntries({ 'yer:23-x': { visits: [{}, { date: '2026-12-15' }] } }))).toEqual({
      records: 1,
      latestDate: '2026-12-15',
    });
  });

  it('hedefler ve damga eşiği yedekle taşınır; bozuksa kendi nedeniyle reddedilir', () => {
    const withGoals = setStampThreshold(setGoal(journal, 2027, 'provinces', 12), { places: 10, foods: 5 });
    const text = backupText(withGoals);
    expect(parseBackup(text, TODAY)).toStrictEqual({ ok: true, journal: withGoals, sourceVersion: 4 });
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
      sourceVersion: 4,
      journal: { schemaVersion: 4, entries },
    });
  });

  it('yeni biçimde ileri tarihli ziyaret ve ileri tarihli istek uyarıyla kabul edilir', () => {
    const visited = withEntries({ 'yer:23-x': { visits: [{ date: '2026-01-01' }, { date: '2026-12-15' }] } });
    const wished = withEntries({ 'yer:23-x': { wish: '2026-12-15' } });
    for (const text of [visited, wished]) {
      expect(parseBackup(text, TODAY), text).toMatchObject({ ok: true, future: { records: 1, latestDate: '2026-12-15' } });
    }
  });

  it('bugünün tarihi ileri sayılmaz', () => {
    const today = withEntries({ 'yer:23-x': { visits: [{ date: TODAY }] }, 'yer:23-y': { wish: TODAY } });
    expect(parseBackup(today, TODAY)).not.toHaveProperty('future');
  });

  it('sayılan kayıttır: aynı kayıttaki iki ileri tarih bir sayılır; en ileri tarih bütün kayıtlardan seçilir', () => {
    const entries = {
      'yer:23-x': { visits: [{ date: '2027-03-01' }, { date: '2026-12-15' }, { date: '2026-01-01' }] },
      'lezzet:23-y': { wish: '2027-01-05' },
      'mekan:23-z': { visits: [{ date: '2026-01-01' }] },
    };
    expect(futureOf(withEntries(entries))).toEqual({ records: 2, latestDate: '2027-03-01' });
  });

  it('planlanan gezinin ileri tarihi sayılmaz', () => {
    const planned = createTrip(journal, 'gmja3k2x1', { name: 'Gezi', start: '2027-04-10', end: '2027-04-11' });
    expect(parseBackup(backupText(planned), TODAY)).not.toHaveProperty('future');
  });

  it('ileri tarihli kayıt geri yüklenince dosyaya yazılır ve açılışta aynen gelir', async () => {
    const text = v3FixtureText('s3-ileri-tarih.json');
    const result = await readBackupFile({ size: text.length, text: async () => text }, TODAY);
    if (!result.ok) {
      throw new Error(result.error);
    }
    const fresh = createMemoryAdapter();
    await createJournalStorage(fresh).save(result.journal);
    expect((await createJournalStorage(fresh).load()).journal).toEqual(result.journal);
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

describe('ileri tarih: ret değil uyarı', () => {
  it('yalnızca bugünden sonraki tarih sayılır', () => {
    expect(futureOf(withMarks({ 'yer:23-x': { date: '2026-12-15', note: '' } }))).toEqual({ records: 1, latestDate: '2026-12-15' });
    expect(futureOf(withMarks({ 'yer:23-x': { date: '2026-12-14', note: '' } }))).toBeUndefined();
    expect(futureOf(withMarks({ 'yer:23-x': { date: '2028-02-29', note: '' } }), '2028-02-29')).toBeUndefined();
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
    for (const version of [0, 5, '1', '4', null, 1.5]) {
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
  it('32 MB üstü dosya okunmadan reddedilir', async () => {
    expect(MAX_BACKUP_BYTES).toBe(32 * 1024 * 1024);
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
  it('atlasın her kaydı uzun notlu, en çok gidilen yirmi kayıt ellişer ziyaretli defterin yedeği, geziler, listeler ve kendi yerlerle de sınırın altındadır', () => {
    const note = 'Örnek not: gün batımında çık, ışık güzel; çığlık atan kuşları dinle. '.repeat(8).slice(0, MAX_NOTE_LENGTH);
    const visit = { date: '2026-08-14', rating: 5, with: 'Ailemle ve arkadaşlarımla birlikte', note } as const;
    const keys = Object.values(atlasByPlate).flatMap(({ places, foods, venues }) => [
      ...places.map(({ id }) => `yer:${id}`),
      ...foods.map(({ id }) => `lezzet:${id}`),
      ...venues.map(({ id }) => `mekan:${id}`),
    ]);
    const large: Journal = {
      schemaVersion: 4,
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

    // Aynı deftere 50 liste (yüzer kayıt), 50 gezi (uzun not, 30 durak) ve 100 kendi yer (uzun not, konum).
    const range = (length: number) => Array.from({ length }, (_, index) => index);
    const id = (prefix: string, index: number) => `${prefix}mja3k${String(index).padStart(3, '0')}`;
    const stopKeys = keys.filter((key) => !key.startsWith('lezzet:'));
    const slice = (from: readonly string[], index: number, size: number) => range(size).map((offset) => from[(index * size + offset) % from.length]);
    const larger: Journal = {
      ...large,
      trips: Object.fromEntries(
        range(50).map((index) => [
          id('g', index),
          {
            name: 'Ş'.repeat(MAX_TRIP_NAME_LENGTH),
            start: '2026-07-12',
            end: '2026-07-16',
            note,
            route: { stops: slice(stopKeys, index, MAX_TRIP_STOPS), start: 'first', manual: true },
          },
        ]),
      ),
      lists: Object.fromEntries(
        range(50).map((index) => [id('l', index), { name: 'Ş'.repeat(MAX_LIST_NAME_LENGTH), color: 'mustard', items: slice(keys, index, 100) }]),
      ),
      own: Object.fromEntries(
        range(100).map((index) => [
          `yer:${id('k', index)}`,
          { name: 'Ş'.repeat(MAX_OWN_NAME_LENGTH), province: 23, district: 'Sivrice', kind: 'tarihi-alan', lat: 38.44512, lon: 39.31243, note },
        ]),
      ),
    };
    const largerText = backupText(larger);
    expect(new TextEncoder().encode(largerText).length).toBeLessThan(MAX_BACKUP_BYTES);
    expect(parseBackup(largerText, TODAY)).toStrictEqual({ ok: true, journal: larger, sourceVersion: 4 });
  });
});

describe('yedek alırken boyut denetimi', () => {
  it('UTF-8 bayt boyutu sınırdan büyükse aşar; sınıra eşitse aşmaz', () => {
    // "ğ" iki bayttır: harf sayısı değil bayt sayılır.
    expect(exceedsBackupLimit('ğğ', 4)).toBe(false);
    expect(exceedsBackupLimit('ğğ', 3)).toBe(true);
  });

  it('sınır verilmezse MAX_BACKUP_BYTES kullanılır', () => {
    expect(exceedsBackupLimit('a'.repeat(MAX_BACKUP_BYTES))).toBe(false);
    expect(exceedsBackupLimit('a'.repeat(MAX_BACKUP_BYTES + 1))).toBe(true);
  });
});

// Değişmez: "çok yoğun defter"in yedeği geri yükleme sınırının altında kalır.
// Bu sınama her geçerli defteri KAPSAMAZ. Kurduğu defter: atlastaki her kayıt (sayı veriden alınır) beşer ziyaretli,
// ziyaretin bütün alanları dolu ve notu MAX_NOTE_LENGTH harf (Türkçe harfli); üstüne gezi, liste, kendi yer,
// sıralama, kapandı notu ve hedef bölümlerinin hepsi modelin üst sınırında.
// Model sınırları (ya da atlas), bu defteri 32 MB'ın üstüne taşıyacak kadar büyürse sınama kırmızı olur. Bugünkü pay
// yaklaşık %35'tir; daha küçük büyümeler yeşil kalır.
// Ziyaret sayısı bilerek 5'te sabittir, MAX_VISITS bu sınamaya bağlı değildir: bütün atlas kayıt başına 50 ziyaretle
// 150 MB'ı aşar ve modelde kayıt sayısının üst sınırı da olmadığından hiçbir sabit sınır her defteri kapsamaz.
// O durumun güvencesi, yedek alınırken gösterilen uyarıdır (exceedsBackupLimit).
describe('değişmez: çok yoğun defterin yedeği geri yüklenebilir', () => {
  const VISITS_PER_RECORD = 5;
  const range = (length: number) => Array.from({ length }, (_, index) => index);
  const id = (prefix: string, index: number) => `${prefix}mja3k${String(index).padStart(3, '0')}`;
  // Tam istenen uzunlukta Türkçe metin. Uzunluk burada doğrulanır: kısa kalan metin defteri sessizce küçültürdü.
  const texts = new Map<number, string>();
  const filled = (length: number): string => {
    let text = texts.get(length);
    if (text === undefined) {
      const sentence = 'Gün batımında çık; ışık güzel, çığlık atan kuşları dinle. ';
      text = sentence.repeat(Math.ceil(length / sentence.length)).slice(0, length);
      expect(text).toHaveLength(length);
      texts.set(length, text);
    }
    return text;
  };

  it(`atlasın her kaydı ${VISITS_PER_RECORD} dolu ziyaretli ve bütün bölümler üst sınırda`, () => {
    const keys = Object.values(atlasByPlate).flatMap(({ places, foods, venues, buys = [] }) => [
      ...places.map((record) => `yer:${record.id}`),
      ...foods.map((record) => `lezzet:${record.id}`),
      ...venues.map((record) => `mekan:${record.id}`),
      ...buys.map((record) => `alinir:${record.id}`),
    ]);
    const longestFirst = (list: readonly string[]) => [...list].sort((a, b) => b.length - a.length);
    const stops = longestFirst(keys.filter((key) => key.startsWith('yer:') || key.startsWith('mekan:')));
    const items = longestFirst(keys.filter((key) => !key.startsWith('alinir:')));
    const visit = (key: string) => ({
      date: '2026-08-14',
      rating: 5 as const,
      with: filled(MAX_WITH_LENGTH),
      ...(key.startsWith('lezzet:') && { where: { venue: 'v'.repeat(MAX_VENUE_ID_LENGTH) } }),
      note: filled(MAX_NOTE_LENGTH),
      trip: id('g', 0),
    });
    const scopes = [...PLACE_KINDS.map((kind) => `yer:${kind}`), ...range(MAX_RANKINGS).map((index) => `liste:${id('l', index)}`)];
    const kind = [...PLACE_KINDS].sort((a, b) => b.length - a.length)[0];
    const dense: Journal = {
      schemaVersion: 4,
      stamp: { places: 10, foods: 5 },
      goals: Object.fromEntries(range(201).map((index) => [String(1900 + index), { provinces: 81, places: 500, foods: 500 }])),
      trips: Object.fromEntries(
        range(MAX_TRIPS).map((index) => [
          id('g', index),
          {
            name: filled(MAX_TRIP_NAME_LENGTH),
            start: '2026-07-12',
            end: '2026-07-16',
            note: filled(MAX_SECTION_NOTE_LENGTH),
            route: { stops: stops.slice(0, MAX_TRIP_STOPS), start: 'first' as const, manual: true as const },
          },
        ]),
      ),
      lists: Object.fromEntries(
        range(MAX_LISTS).map((index) => [
          id('l', index),
          { name: filled(MAX_LIST_NAME_LENGTH), color: 'mustard' as const, items: items.slice(0, MAX_LIST_ITEMS) },
        ]),
      ),
      own: Object.fromEntries(
        range(MAX_OWN_PLACES).map((index) => [
          `yer:${id('k', index)}`,
          {
            name: filled(MAX_OWN_NAME_LENGTH),
            province: 23,
            district: filled(MAX_DISTRICT_LENGTH),
            kind,
            lat: 38.44512,
            lon: 39.31243,
            note: filled(MAX_SECTION_NOTE_LENGTH),
          },
        ]),
      ),
      rankings: Object.fromEntries(scopes.slice(0, MAX_RANKINGS).map((scope) => [scope, items.slice(0, MAX_RANKED)])),
      closed: stops.slice(0, MAX_CLOSED),
      entries: Object.fromEntries(
        keys.map((key) => [key, { again: false, visits: range(Math.min(VISITS_PER_RECORD, MAX_VISITS)).map(() => visit(key)) }]),
      ),
    };
    expect(dense.entries[stops[0]].visits?.[0].note).toHaveLength(MAX_NOTE_LENGTH);
    expect(dense.trips?.[id('g', 0)].note).toHaveLength(MAX_SECTION_NOTE_LENGTH);
    expect(dense.own?.[`yer:${id('k', 0)}`].note).toHaveLength(MAX_SECTION_NOTE_LENGTH);
    const text = backupText(dense);
    expect(exceedsBackupLimit(text)).toBe(false);
    // Tanımlanan defter modelin kurallarına uyar: sınırın altında olması, geri yüklenebilmesi demektir.
    expect(parseBackup(text, TODAY).ok).toBe(true);
  });
});

describe('onay panelinin girdileri', () => {
  const plain = parseJournalFile(backupText(journal));
  const withGoal = parseJournalFile(backupText(setGoal(journal, 2026, 'foods', 5)));
  const withStamp = parseJournalFile(backupText(setStampThreshold(journal, { places: 3, foods: 1 })));

  it('hedef ya da eşik şimdiki defterde veya yedekte varsa onların da değişeceği bildirilir', () => {
    expect(restorePanelInputs(plain, journal)).toEqual({
      backup: summarizeJournal(journal),
      sourceVersion: 4,
      currentCount: 4,
      replacesGoals: false,
      replacesSections: false,
      replacesOwn: false,
    });
    for (const other of [withGoal, withStamp]) {
      expect(restorePanelInputs(other, journal).replacesGoals).toBe(true);
      expect(restorePanelInputs(plain, other.journal).replacesGoals).toBe(true);
    }
  });

  it('gezi, liste ve öteki bölümler ikisinden birinde varsa bildirilir; kendi yerin ayrıca', () => {
    const sections: [Partial<Journal>, boolean][] = [
      [{ trips: { gmja3k2x1: { name: 'Gezi' } } }, false],
      [{ lists: { lmja3k9z0: { name: 'Liste', color: 'teal' } } }, false],
      [{ rankings: { 'yer:kale': ['yer:a'] } }, false],
      [{ closed: ['yer:a'] }, false],
      [{ own: { 'yer:kmja3kb12': { name: 'Bağ', province: 23 } } }, true],
    ];
    for (const [section, replacesOwn] of sections) {
      const other = parseJournalFile(backupText({ ...journal, ...section }));
      const expected = { replacesGoals: false, replacesSections: true, replacesOwn };
      expect(restorePanelInputs(other, journal), JSON.stringify(section)).toMatchObject(expected);
      expect(restorePanelInputs(plain, other.journal), JSON.stringify(section)).toMatchObject(expected);
    }
  });
});

describe('onay panelinin girdileri: ileri tarih', () => {
  it('ileri tarih bilgisi panele taşınır; yoksa alan da yoktur', () => {
    const result = parseBackup(v3FixtureText('s3-ileri-tarih.json'), TODAY);
    if (!result.ok) {
      throw new Error(result.error);
    }
    expect(restorePanelInputs(result, journal).future).toEqual({ records: 2, latestDate: '2099-02-28' });
    expect(restorePanelInputs(parseJournalFile(backupText(journal)), journal)).not.toHaveProperty('future');
  });
});

describe('özet', () => {
  it('kayıt, ziyaret ve istek sayısı ve en son tarih', () => {
    expect(summarizeJournal(journal)).toEqual({ records: 4, visits: 4, wishes: 0, latestDate: '2026-12-14' });
    expect(summarizeJournal(EMPTY_JOURNAL)).toEqual({ records: 0, visits: 0, wishes: 0, latestDate: null });
    const mixed: Journal = {
      schemaVersion: 4,
      entries: {
        'yer:a': { visits: [{ date: '2026-03-01' }, { date: '2025-01-01' }] },
        'yer:b': { wish: '2026-04-01' },
      },
    };
    expect(summarizeJournal(mixed)).toEqual({ records: 2, visits: 2, wishes: 1, latestDate: '2026-04-01' });
  });

  it('tarihsiz ziyaret sayılır ama en son tarihi etkilemez; hepsi tarihsizse tarih yoktur', () => {
    const undated: Journal = { schemaVersion: 4, entries: { 'yer:a': { visits: [{}, { rating: 5 }] } } };
    expect(summarizeJournal(undated)).toEqual({ records: 1, visits: 2, wishes: 0, latestDate: null });
    const both: Journal = { schemaVersion: 4, entries: { ...undated.entries, 'yer:b': { visits: [{ date: '2025-01-01' }, {}] } } };
    expect(summarizeJournal(both)).toEqual({ records: 2, visits: 4, wishes: 0, latestDate: '2025-01-01' });
  });
});
