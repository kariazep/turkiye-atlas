// Sürüm 1 dosyasının okunması ve bugünkü sürüme çevrilmesi: hiçbir işaret, tarih ya da not kaybolmaz.
import { describe, expect, it } from 'vitest';
import { V1_FIXTURE_NAMES, v1FixtureMarks, v1FixtureText } from './fixtures.testHelper';
import { EMPTY_JOURNAL, MAX_NOTE_LENGTH, migrateV3, parseJournalFile, serializeJournal } from './model';
import { readJournalV1 } from './model.v1';
import { migrateV1 } from './model.v2';
import { migrateV2 } from './model.v3';
import { JournalFormatError } from './parsing';

describe('örnek sürüm 1 dosyaları', () => {
  for (const name of V1_FIXTURE_NAMES) {
    it(`${name}: işaret sayısı, tarihler ve notlar birebir; boş not alan olmaz; gidiş dönüşte aynı`, () => {
      const marks = v1FixtureMarks(name);
      const { journal, sourceVersion } = parseJournalFile(v1FixtureText(name));
      expect(sourceVersion).toBe(1);
      expect(journal.schemaVersion).toBe(4);
      expect(Object.keys(journal.entries).sort()).toEqual(Object.keys(marks).sort());
      for (const [key, mark] of Object.entries(marks)) {
        const visit = mark.note === '' ? { date: mark.date } : { date: mark.date, note: mark.note };
        expect(journal.entries[key], key).toStrictEqual({ visits: [visit] });
      }
      const text = serializeJournal(journal);
      expect(text).not.toContain('"note": ""');
      expect(parseJournalFile(text)).toStrictEqual({ journal, sourceVersion: 4 });
    });
  }

  it('örnekler gereken durumları gerçekten taşır', () => {
    expect(parseJournalFile(v1FixtureText('s1-bos.json')).journal).toEqual(EMPTY_JOURNAL);
    expect(v1FixtureMarks('s1-uzun-not.json')['lezzet:23-harput-koftesi'].note).toHaveLength(MAX_NOTE_LENGTH);
    expect(v1FixtureMarks('s1-ileri-tarih.json')['yer:23-hazar-golu'].date).toBe('2099-01-01');
    expect(Object.keys(v1FixtureMarks('s1-uc-tur.json')).map((key) => key.split(':')[0]).sort()).toEqual(['lezzet', 'mekan', 'yer']);
  });

  it('sondaki boşluğu olan ya da yalnızca boşluk olan eski not da aynen korunur', () => {
    const marks = { 'yer:a': { date: '2026-01-01', note: 'not  \n' }, 'yer:b': { date: '2026-01-02', note: '  ' } };
    const journal = migrateV3(migrateV2(migrateV1({ schemaVersion: 1, marks })));
    expect(journal.entries['yer:a'].visits?.[0].note).toBe('not  \n');
    expect(journal.entries['yer:b'].visits?.[0].note).toBe('  ');
    expect(parseJournalFile(serializeJournal(journal)).journal).toStrictEqual(journal);
  });
});

describe('sürüm 1 dosya biçimi', () => {
  const valid = { schemaVersion: 1, marks: { 'yer:x': { date: '2026-01-01', note: '' } } };
  const invalidCases: [string, string][] = [
    ['JSON değil', '{'],
    ['boş metin', ''],
    ['dizi', '[]'],
    ['null', 'null'],
    ['sürüm yok', JSON.stringify({ marks: {} })],
    ['sürüm 2 başlığıyla sürüm 1 gövdesi', JSON.stringify({ schemaVersion: 2, marks: {} })],
    ['sürüm metin', JSON.stringify({ schemaVersion: '1', marks: {} })],
    ['fazla alan', JSON.stringify({ ...valid, extra: true })],
    ['marks yok', JSON.stringify({ schemaVersion: 1 })],
    ['marks dizi', JSON.stringify({ schemaVersion: 1, marks: [] })],
    ['bozuk anahtar', JSON.stringify({ schemaVersion: 1, marks: { 'sehir:x': { date: '2026-01-01', note: '' } } })],
    ['boş kimlik', JSON.stringify({ schemaVersion: 1, marks: { 'yer:': { date: '2026-01-01', note: '' } } })],
    ['alinir anahtarı (sürüm 1\'de yok)', JSON.stringify({ schemaVersion: 1, marks: { 'alinir:x': { date: '2026-01-01', note: '' } } })],
    ['işaret null', JSON.stringify({ schemaVersion: 1, marks: { 'yer:x': null } })],
    ['işaret metin', JSON.stringify({ schemaVersion: 1, marks: { 'yer:x': '2026-01-01' } })],
    ['tarih yok', JSON.stringify({ schemaVersion: 1, marks: { 'yer:x': { note: '' } } })],
    ['geçersiz tarih', JSON.stringify({ schemaVersion: 1, marks: { 'yer:x': { date: '2026-02-30', note: '' } } })],
    ['tarih biçimi', JSON.stringify({ schemaVersion: 1, marks: { 'yer:x': { date: '01.01.2026', note: '' } } })],
    ['tarih sayı', JSON.stringify({ schemaVersion: 1, marks: { 'yer:x': { date: 20260101, note: '' } } })],
    ['not yok', JSON.stringify({ schemaVersion: 1, marks: { 'yer:x': { date: '2026-01-01' } } })],
    ['not sayı', JSON.stringify({ schemaVersion: 1, marks: { 'yer:x': { date: '2026-01-01', note: 5 } } })],
    ['not null', JSON.stringify({ schemaVersion: 1, marks: { 'yer:x': { date: '2026-01-01', note: null } } })],
    ['not çok uzun', JSON.stringify({ schemaVersion: 1, marks: { 'yer:x': { date: '2026-01-01', note: 'a'.repeat(501) } } })],
    ['işarette fazla alan', JSON.stringify({ schemaVersion: 1, marks: { 'yer:x': { date: '2026-01-01', note: '', puan: 5 } } })],
  ];

  for (const [name, text] of invalidCases) {
    it(`geçersiz dosya reddedilir: ${name}`, () => {
      expect(() => parseJournalFile(text)).toThrow(JournalFormatError);
    });
  }

  it('geçerli örnek kabul edilir', () => {
    expect(readJournalV1(valid)).toEqual(valid);
  });
});
