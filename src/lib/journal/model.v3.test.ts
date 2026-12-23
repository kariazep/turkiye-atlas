// Sürüm 3 dosyasının (1.13.0) okunması ve bugünkü sürüme çevrilmesi: yalnızca sürüm numarası değişir.
import { describe, expect, it } from 'vitest';
import { V3_FIXTURE_NAMES, asCurrentVersion, v3FixtureText, type V3FixtureName } from './fixtures.testHelper';
import { EMPTY_JOURNAL, parseJournalFile, serializeJournal } from './model';
import { JournalFormatError } from './parsing';

function fileOf(entries: unknown): string {
  return JSON.stringify({ schemaVersion: 3, entries });
}

function rejection(text: string): string {
  try {
    parseJournalFile(text);
  } catch (error) {
    return error instanceof JournalFormatError ? error.code : 'beklenmeyen hata';
  }
  return 'ok';
}

describe('örnek sürüm 3 dosyaları', () => {
  for (const name of V3_FIXTURE_NAMES) {
    it(`${name}: kayıt, ziyaret, hedef ve eşik birebir; yazılan dosya yalnızca sürüm numarasında farklı`, () => {
      const text = v3FixtureText(name);
      const { journal, sourceVersion } = parseJournalFile(text);
      expect(sourceVersion).toBe(3);
      // Uygulama kodundan bağımsız okunmuş içerik.
      expect(journal).toStrictEqual({ ...JSON.parse(text), schemaVersion: 4 });
      const written = serializeJournal(journal);
      expect(written).toBe(asCurrentVersion(text));
      expect(parseJournalFile(written)).toStrictEqual({ journal, sourceVersion: 4 });
    });
  }

  it('örnekler gereken durumları gerçekten taşır', () => {
    const journalOf = (name: V3FixtureName) => parseJournalFile(v3FixtureText(name)).journal;
    expect(journalOf('s3-bos.json')).toStrictEqual({ ...EMPTY_JOURNAL });
    const goals = journalOf('s3-hedefli-esikli.json');
    expect([goals.stamp, Object.keys(goals.goals ?? {})]).toEqual([{ places: 10, foods: 5 }, ['2026', '2027']]);
    expect(journalOf('s3-tarihsiz.json').entries['yer:23-harput-kalesi'].visits?.map(({ date }) => date)).toEqual([
      undefined,
      '2026-08-14',
      undefined,
    ]);
    const many = Object.values(journalOf('s3-cok-ziyaretli.json').entries).flatMap(({ visits = [] }) => visits);
    expect(new Set(many.flatMap((visit) => Object.keys(visit)))).toEqual(new Set(['date', 'rating', 'with', 'where', 'note']));
    expect(v3FixtureText('s3-cok-ziyaretli.json')).toMatch(/"text"[\s\S]*"venue"/);
    expect(v3FixtureText('s3-ileri-tarih.json').match(/2099-/g)).toHaveLength(2);
    expect(Object.keys(journalOf('s3-atlasta-olmayan.json').entries)).toEqual(['lezzet:81-ileride-gelecek', 'yer:99-hic-olmayan-yer']);
    expect(Object.keys(journalOf('s3-alinir.json').entries)[0]).toBe('alinir:23-ornek-urun');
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

// 1.13.0'ın yazdığı sıra ve girintiyle sürüm 3 metni: anahtarlar sıralı, alanlar sabit sırada; varsayılan eşik yok.
function randomV3Text(random: () => number): string {
  const int = (limit: number) => Math.floor(random() * limit);
  const pick = <T,>(items: readonly T[]) => items[int(items.length)];
  const maybe = <T extends object>(value: () => T) => (random() < 0.5 ? value() : {});
  const date = () => `${pick([1950, 2024, 2025, 2026, 2099])}-${pick(['01', '06', '12'])}-${pick(['01', '15', '28'])}`;
  const text = (max: number) =>
    Array.from({ length: max }, () => pick(['a', 'ğ', 'İ', ' ', '\n', '"', '\\', '\ud83c', '\u2028', '"schemaVersion": 3,']))
      .join('')
      .slice(0, 1 + int(max));
  const visit = (type: string) => ({
    ...(random() < 0.8 ? { date: date() } : {}),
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
  const years = [...new Set(Array.from({ length: int(4) }, () => pick(['1900', '2026', '2027', '2100'])))].sort();
  const goalOf = () => {
    const goal = { ...maybe(() => ({ provinces: 1 + int(81) })), ...maybe(() => ({ places: 1 + int(500) })) };
    return { ...goal, ...(Object.keys(goal).length === 0 || random() < 0.5 ? { foods: 1 + int(500) } : {}) };
  };
  const file = {
    schemaVersion: 3,
    ...maybe(() => ({ stamp: pick([{ places: 3, foods: 1 }, { places: 5, foods: 5 }, { places: 10, foods: 3 }]) })),
    ...(years.length > 0 ? { goals: Object.fromEntries(years.map((year) => [year, goalOf()])) } : {}),
    entries: Object.fromEntries(entries),
  };
  return `${JSON.stringify(file, null, 2)}\n`;
}

describe('rastgele sürüm 3 defterleri', () => {
  it('400 defterin yeni metni yalnızca sürüm numarasında farklıdır; yeniden okunup yazılınca bayt bayt aynıdır', () => {
    const random = randomOf(1613);
    let visits = 0;
    for (let round = 0; round < 400; round += 1) {
      const text = randomV3Text(random);
      const { journal } = parseJournalFile(text);
      const written = serializeJournal(journal);
      if (written !== asCurrentVersion(text) || serializeJournal(parseJournalFile(written).journal) !== written) {
        expect.fail(`Fark: ${text}`);
      }
      visits += Object.values(journal.entries).reduce((total, record) => total + (record.visits?.length ?? 0), 0);
    }
    expect(visits).toBeGreaterThan(2000);
  });
});

describe('sürüm 3 kuralları donmuştur', () => {
  const ok = { date: '2026-01-01' };
  const rootOf = (root: object) => JSON.stringify({ schemaVersion: 3, ...root, entries: {} });
  const visitOf = (extra: object) => ({ 'lezzet:x': { visits: [{ ...ok, ...extra }] } });
  const cases: [name: string, code: string, text: string][] = [
    ['ziyarette gezi bağı', 'invalid-mark', fileOf(visitOf({ trip: 'none' }))],
    ['kökte gezi', 'not-journal', rootOf({ trips: { gmja3k2x1: { name: 'A' } } })],
    ['kökte liste', 'not-journal', rootOf({ lists: { lmja3k2x1: { name: 'A', color: 'teal' } } })],
    ['kökte kendi yer', 'not-journal', rootOf({ own: { 'yer:kmja3k2x1': { name: 'A', province: 1 } } })],
    ['kökte sıralama', 'not-journal', rootOf({ rankings: { 'yer:kale': ['yer:a'] } })],
    ['kökte kapandı', 'not-journal', rootOf({ closed: ['yer:a'] })],
    ['eşik null', 'invalid-goals', rootOf({ stamp: null })],
    ['eşikte izinsiz yer', 'invalid-goals', rootOf({ stamp: { places: 4, foods: 3 } })],
    ['eşikte izinsiz lezzet', 'invalid-goals', rootOf({ stamp: { places: 3, foods: 2 } })],
    ['eşikte bilinmeyen anahtar', 'invalid-goals', rootOf({ stamp: { places: 3, foods: 1, venues: 1 } })],
    ['boş hedefler', 'invalid-goals', rootOf({ goals: {} })],
    ['1899 hedefi', 'invalid-goals', rootOf({ goals: { 1899: { foods: 1 } } })],
    ['2101 hedefi', 'invalid-goals', rootOf({ goals: { 2101: { foods: 1 } } })],
    ['beş haneli yıl', 'invalid-goals', rootOf({ goals: { '02026': { foods: 1 } } })],
    ['boş hedef', 'invalid-goals', rootOf({ goals: { 2026: {} } })],
    ['82 il', 'invalid-goals', rootOf({ goals: { 2026: { provinces: 82 } } })],
    ['501 lezzet', 'invalid-goals', rootOf({ goals: { 2026: { foods: 501 } } })],
    ['kesirli hedef', 'invalid-goals', rootOf({ goals: { 2026: { foods: 1.5 } } })],
    ['sürüm 1 gövdesi', 'not-journal', JSON.stringify({ schemaVersion: 3, marks: {} })],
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
    const goals = { 1900: { provinces: 81 }, 2100: { provinces: 1, places: 500, foods: 500 } };
    expect(rejection(rootOf({ stamp: { places: 5, foods: 3 }, goals }))).toBe('ok');
  });
});
