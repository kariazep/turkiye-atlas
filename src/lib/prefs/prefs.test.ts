// Cihaz ayarları dosyasının saf işlevleri: katı okuma, defter özeti ve son yedeğin durumu.
import { describe, expect, it } from 'vitest';
import { EMPTY_JOURNAL, addVisit, setAgain, setWish, todayIso, updateVisit, type Journal } from '../journal/model';
import { EMPTY_PREFS, backupStatus, fingerprint, fnv1a, parsePrefs, serializePrefs, type Prefs } from './prefs';

const TODAY = '2026-12-22';
const journal: Journal = addVisit(EMPTY_JOURNAL, 'lezzet', '23-harput-koftesi', '2026-10-05');

describe('ayar dosyasının biçimi', () => {
  it('yazılan metin sabit biçimdedir ve aynen geri okunur', () => {
    const prefs: Prefs = { schemaVersion: 1, backup: { on: TODAY, fingerprint: '0a1b2c3d' } };
    expect(JSON.parse(serializePrefs(prefs))).toStrictEqual({
      schemaVersion: 1,
      backup: { on: '2026-12-22', fingerprint: '0a1b2c3d' },
    });
    expect(parsePrefs(serializePrefs(prefs))).toStrictEqual(prefs);
    expect(parsePrefs(serializePrefs(EMPTY_PREFS))).toStrictEqual({ schemaVersion: 1 });
  });

  it('boş ya da bozuk metin boş ayar sayılır, hata fırlamaz', () => {
    const backup = { on: TODAY, fingerprint: '0a1b2c3d' };
    const broken = [
      '',
      ' ',
      '{',
      'null',
      '[]',
      '1',
      '{}',
      JSON.stringify({ backup }),
      JSON.stringify({ schemaVersion: 2, backup }),
      JSON.stringify({ schemaVersion: 1, backup, ek: true }),
      JSON.stringify({ schemaVersion: 1, backup: null }),
      JSON.stringify({ schemaVersion: 1, backup: [] }),
      JSON.stringify({ schemaVersion: 1, backup: { on: TODAY } }),
      JSON.stringify({ schemaVersion: 1, backup: { ...backup, ek: 1 } }),
      JSON.stringify({ schemaVersion: 1, backup: { ...backup, on: '2026-02-30' } }),
      JSON.stringify({ schemaVersion: 1, backup: { ...backup, on: 20261222 } }),
      JSON.stringify({ schemaVersion: 1, backup: { ...backup, fingerprint: '0A1B2C3D' } }),
      JSON.stringify({ schemaVersion: 1, backup: { ...backup, fingerprint: 'abc' } }),
      JSON.stringify({ schemaVersion: 1, backup: { ...backup, fingerprint: 12345678 } }),
    ];
    for (const text of broken) {
      expect(parsePrefs(text), text).toStrictEqual(EMPTY_PREFS);
    }
  });
});

describe('defter özeti', () => {
  it('FNV-1a 32 bit: bilinen örnekler, UTF-8 baytları üzerinden, baştan sıfırla doldurulur', () => {
    expect(fnv1a('')).toBe('811c9dc5');
    expect(fnv1a('a')).toBe('e40c292c');
    expect(fnv1a('foobar')).toBe('bf9cf968');
    // "ş" iki bayttır (c5 9f); beklenen değer aynı kuralın BigInt ile elle işletilmesidir.
    const expected = [0xc5n, 0x9fn].reduce((hash, byte) => ((hash ^ byte) * 0x01000193n) & 0xffffffffn, 0x811c9dc5n);
    expect(fnv1a('ş')).toBe(expected.toString(16).padStart(8, '0'));
    const samples = Array.from({ length: 200 }, (_, index) => fnv1a(String(index)));
    expect(samples.some((hash) => hash.startsWith('0'))).toBe(true);
    for (const hash of samples) {
      expect(hash).toMatch(/^[0-9a-f]{8}$/);
    }
  });

  it('aynı defter için aynıdır; kayıtların eklenme sırası sonucu değiştirmez', () => {
    const one = addVisit(journal, 'yer', '23-harput-kalesi', '2026-10-01');
    const other = addVisit(
      addVisit(EMPTY_JOURNAL, 'yer', '23-harput-kalesi', '2026-10-01'),
      'lezzet',
      '23-harput-koftesi',
      '2026-10-05',
    );
    expect(fingerprint(one)).toBe(fingerprint(other));
    expect(fingerprint(one)).toMatch(/^[0-9a-f]{8}$/);
  });

  it('tek alanı değişen defter için farklıdır', () => {
    const patch = (value: Parameters<typeof updateVisit>[4]) =>
      updateVisit(journal, 'lezzet', '23-harput-koftesi', 0, value, TODAY);
    const variants = [
      journal,
      patch({ date: '2026-10-06' }),
      patch({ rating: 4 }),
      patch({ with: 'Ailemle' }),
      patch({ where: { text: 'Evde' } }),
      patch({ note: 'Örnek not.' }),
      setAgain(journal, 'lezzet', '23-harput-koftesi', true),
      setWish(journal, 'yer', '23-hazar-golu', true, TODAY),
      EMPTY_JOURNAL,
    ];
    expect(new Set(variants.map(fingerprint)).size).toBe(variants.length);
  });
});

describe('son yedeğin durumu', () => {
  const saved = (on: string, of: Journal = journal): Prefs => ({
    schemaVersion: 1,
    backup: { on, fingerprint: fingerprint(of) },
  });

  it('yedek yoksa never, defter aynıysa same, değişmişse changed', () => {
    expect(backupStatus(EMPTY_PREFS, journal, TODAY)).toEqual({ kind: 'never', days: 0 });
    expect(backupStatus(saved('2026-12-10'), journal, TODAY)).toEqual({ kind: 'same', days: 12 });
    expect(backupStatus(saved('2026-12-10', EMPTY_JOURNAL), journal, TODAY)).toEqual({ kind: 'changed', days: 12 });
  });

  it('gün farkı takvim günüdür: ay, yıl ve artık gün geçişleri', () => {
    const days = (on: string, today: string) => backupStatus(saved(on), journal, today).days;
    expect(days(TODAY, TODAY)).toBe(0);
    expect(days('2026-12-31', '2027-01-01')).toBe(1);
    expect(days('2028-02-28', '2028-03-01')).toBe(2);
    expect(days('2026-01-01', '2027-01-01')).toBe(365);
    // Gece yarısından iki dakika sonra bile bir gün sayılır (yerel gün).
    expect(days(todayIso(new Date(2026, 11, 21, 23, 59)), todayIso(new Date(2026, 11, 22, 0, 1)))).toBe(1);
  });

  it('telefonun tarihi yedekten gerideyse 0 gün sayılır', () => {
    expect(backupStatus(saved('2026-12-25'), journal, TODAY)).toEqual({ kind: 'same', days: 0 });
    expect(backupStatus(saved('2026-12-25', EMPTY_JOURNAL), journal, TODAY)).toEqual({ kind: 'changed', days: 0 });
  });
});
