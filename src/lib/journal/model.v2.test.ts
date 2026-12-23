// Sürüm 2 dosyasının (1.9.0 – 1.12.0) okunması ve bugünkü sürüme çevrilmesi: yalnızca sürüm numarası değişir.
import { describe, expect, it } from 'vitest';
import { V2_FIXTURE_NAMES, asCurrentVersion, v2FixtureEntries, v2FixtureText } from './fixtures.testHelper';
import { EMPTY_JOURNAL, parseJournalFile, serializeJournal } from './model';
import { JournalFormatError } from './parsing';

function fileOf(entries: unknown): string {
  return JSON.stringify({ schemaVersion: 2, entries });
}

function rejection(text: string): string {
  try {
    parseJournalFile(text);
  } catch (error) {
    return error instanceof JournalFormatError ? error.code : 'beklenmeyen hata';
  }
  return 'ok';
}

describe('örnek sürüm 2 dosyaları', () => {
  for (const name of V2_FIXTURE_NAMES) {
    it(`${name}: bütün kayıtlar birebir; yazılan dosya yalnızca sürüm numarasında farklı`, () => {
      const text = v2FixtureText(name);
      const { journal, sourceVersion } = parseJournalFile(text);
      expect(sourceVersion).toBe(2);
      expect(journal).toStrictEqual({ schemaVersion: 4, entries: v2FixtureEntries(name) });
      const written = serializeJournal(journal);
      expect(written).toBe(asCurrentVersion(text));
      expect(parseJournalFile(written)).toStrictEqual({ journal, sourceVersion: 4 });
    });
  }

  it('örnekler gereken durumları gerçekten taşır', () => {
    expect(parseJournalFile(v2FixtureText('s2-bos.json')).journal).toStrictEqual({ ...EMPTY_JOURNAL });
    expect(Object.values(v2FixtureEntries('s2-istekli.json')).filter(({ wish }) => wish !== undefined)).toHaveLength(3);
    const many = v2FixtureEntries('s2-cok-ziyaretli.json');
    expect(many['yer:23-harput-kalesi'].visits?.map(({ date }) => date)).toEqual(['2026-08-14', '2025-05-03', '2026-08-14']);
    const fields = Object.values(many).flatMap(({ visits = [] }) => visits.flatMap((visit) => Object.keys(visit)));
    expect(new Set(fields)).toEqual(new Set(['date', 'rating', 'with', 'where', 'note']));
    expect(v2FixtureText('s2-cok-ziyaretli.json')).toMatch(/"venue"[\s\S]*"text"/);
    expect(v2FixtureText('s2-ileri-tarih.json').match(/2099-/g)).toHaveLength(2);
    expect(Object.keys(v2FixtureEntries('s2-atlasta-olmayan.json'))).toEqual(['lezzet:81-ileride-gelecek', 'yer:99-hic-olmayan-yer']);
    expect(Object.keys(v2FixtureEntries('s2-alinir.json'))[0]).toBe('alinir:23-ornek-urun');
  });
});

// Tohumlu rastgele sayı üreteci (mulberry32): her çalıştırmada aynı defterler.
function randomOf(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// 1.12.0'ın yazdığı sıra ve girintiyle sürüm 2 metni: anahtarlar sıralı, alanlar sabit sırada.
function randomV2Text(random: () => number): string {
  const int = (limit: number) => Math.floor(random() * limit);
  const pick = <T,>(items: readonly T[]) => items[int(items.length)];
  const maybe = <T extends object>(value: () => T) => (random() < 0.5 ? value() : {});
  const date = () => `${pick([1950, 2024, 2025, 2026, 2099])}-${pick(['01', '06', '12'])}-${pick(['01', '15', '28'])}`;
  const text = (max: number) =>
    Array.from({ length: max }, () => pick(['a', 'ğ', 'İ', ' ', '\n', '"', '\\', '\ud83c', '\u2028', '"schemaVersion": 2,']))
      .join('')
      .slice(0, 1 + int(max));
  const visit = (type: string) => ({
    date: date(),
    ...maybe(() => ({ rating: 1 + int(5) })),
    ...maybe(() => ({ with: text(40) })),
    ...(type === 'lezzet' ? maybe(() => ({ where: random() < 0.5 ? { venue: text(120) } : { text: text(60) } })) : {}),
    ...maybe(() => ({ note: text(500) })),
  });
  const keys = new Set(
    Array.from({ length: int(12) }, () => `${pick(['yer', 'lezzet', 'mekan', 'alinir'])}:${pick(['23-a', '99-ş', 'a:b', '7'])}${int(9)}`),
  );
  const entries = [...keys].sort().map((key) => [
    key,
    random() < 0.3
      ? { wish: date() }
      : { ...maybe(() => ({ again: random() < 0.5 })), visits: Array.from({ length: 1 + int(5) }, () => visit(key.split(':')[0])) },
  ]);
  return `${JSON.stringify({ schemaVersion: 2, entries: Object.fromEntries(entries) }, null, 2)}\n`;
}

describe('rastgele sürüm 2 defterleri', () => {
  it('200 defterin yeni metni yalnızca sürüm numarasında farklıdır; yeniden okunup yazılınca bayt bayt aynıdır', () => {
    const random = randomOf(20261223);
    let visits = 0;
    for (let round = 0; round < 200; round += 1) {
      const text = randomV2Text(random);
      const { journal } = parseJournalFile(text);
      const written = serializeJournal(journal);
      if (written !== asCurrentVersion(text) || serializeJournal(parseJournalFile(written).journal) !== written) {
        expect.fail(`Fark: ${text}`);
      }
      visits += Object.values(journal.entries).reduce((total, record) => total + (record.visits?.length ?? 0), 0);
    }
    expect(visits).toBeGreaterThan(1000);
  });
});

describe('sürüm 2 kuralları donmuştur', () => {
  const ok = { date: '2026-01-01' };
  const visitOf = (extra: object) => ({ 'lezzet:x': { visits: [{ ...ok, ...extra }] } });
  const cases: [name: string, code: string, text: string][] = [
    ['tarihsiz ziyaret', 'invalid-mark', fileOf({ 'yer:x': { visits: [{ note: 'n' }] } })],
    ['boş ziyaret', 'invalid-mark', fileOf({ 'yer:x': { visits: [{}] } })],
    ['kökte hedef', 'not-journal', JSON.stringify({ schemaVersion: 2, goals: { 2026: { foods: 1 } }, entries: {} })],
    ['kökte eşik', 'not-journal', JSON.stringify({ schemaVersion: 2, stamp: { places: 3, foods: 1 }, entries: {} })],
    ['sürüm 1 gövdesi', 'not-journal', JSON.stringify({ schemaVersion: 2, marks: {} })],
    ['entries dizi', 'not-journal', fileOf([])],
    ['geçersiz tür', 'invalid-key', fileOf({ 'sehir:x': { wish: '2026-01-01' } })],
    ['türün başı eksik', 'invalid-key', fileOf({ 'ye:x': { wish: '2026-01-01' } })],
    ['boş kimlik', 'invalid-key', fileOf({ 'yer:': { wish: '2026-01-01' } })],
    ['ayraçsız anahtar', 'invalid-key', fileOf({ yer: { wish: '2026-01-01' } })],
    ['boş kayıt', 'invalid-mark', fileOf({ 'yer:x': {} })],
    ['boş visits', 'invalid-mark', fileOf({ 'yer:x': { visits: [] } })],
    ['wish ile visits', 'invalid-mark', fileOf({ 'yer:x': { wish: '2026-01-01', visits: [ok] } })],
    ['visits olmadan again', 'invalid-mark', fileOf({ 'yer:x': { again: true } })],
    ['ziyarette bilinmeyen anahtar', 'invalid-mark', fileOf(visitOf({ ek: 1 }))],
    ['tarih null', 'invalid-date', fileOf(visitOf({ date: null }))],
    ['tarih boş', 'invalid-date', fileOf(visitOf({ date: '' }))],
    ['geçersiz istek günü', 'invalid-date', fileOf({ 'yer:x': { wish: '2027-02-29' } })],
    ['again metin', 'invalid-field', fileOf({ 'yer:x': { again: 'evet', visits: [ok] } })],
    ['6 puan', 'invalid-field', fileOf(visitOf({ rating: 6 }))],
    ['51 ziyaret', 'invalid-field', fileOf({ 'yer:x': { visits: Array.from({ length: 51 }, () => ok) } })],
    ['uzun kiminle', 'invalid-field', fileOf(visitOf({ with: 'k'.repeat(41) }))],
    ['uzun nerede', 'invalid-field', fileOf(visitOf({ where: { text: 't'.repeat(61) } }))],
    ['uzun mekân kimliği', 'invalid-field', fileOf(visitOf({ where: { venue: 'v'.repeat(121) } }))],
    ['yer kaydında nerede', 'invalid-field', fileOf({ 'yer:x': { visits: [{ ...ok, where: { text: 'Evde' } }] } })],
    ['boş not', 'invalid-note', fileOf(visitOf({ note: '' }))],
    ['uzun not', 'invalid-note', fileOf(visitOf({ note: 'n'.repeat(501) }))],
  ];
  for (const [name, code, text] of cases) {
    it(`geçersiz dosya reddedilir: ${name}`, () => {
      expect(rejection(text)).toBe(code);
    });
  }

  it('sınırdaki değerler kabul edilir', () => {
    const visit = { date: '2028-02-29', rating: 5, with: 'k'.repeat(40), where: { venue: 'v'.repeat(120) }, note: 'n'.repeat(500) };
    const visits = Array.from({ length: 50 }, (_, index) => (index === 0 ? { ...visit, where: { text: 't'.repeat(60) } } : visit));
    expect(rejection(fileOf({ 'lezzet:x': { visits } }))).toBe('ok');
  });
});
