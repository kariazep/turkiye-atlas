// Cihaz ayarları dosyasının saf işlevleri: alan alan okuma, defter özeti ve son yedeğin durumu.
import { describe, expect, it } from 'vitest';
import {
  V2_FIXTURE_NAMES,
  V3_FIXTURE_NAMES,
  v2FixtureText,
  v3FixtureText,
  type V2FixtureName,
  type V3FixtureName,
} from '../journal/fixtures.testHelper';
import {
  EMPTY_JOURNAL,
  addVisit,
  createList,
  createTrip,
  deleteTrip,
  parseJournalFile,
  serializeJournal,
  setAgain,
  setGoal,
  setStampThreshold,
  setWish,
  todayIso,
  updateVisit,
  type Journal,
} from '../journal/model';
import {
  DEFAULT_APPEARANCE,
  EMPTY_PREFS,
  addRecentSearch,
  appearanceOf,
  backupStatus,
  clearRecentSearches,
  fingerprint,
  fnv1a,
  parsePrefs,
  quizBestOf,
  recentSearchesOf,
  serializePrefs,
  withAppearance,
  withQuizScore,
  type Prefs,
} from './prefs';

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
      JSON.stringify({ schemaVersion: 1, backup: null }),
      JSON.stringify({ schemaVersion: 1, backup: [] }),
      JSON.stringify({ schemaVersion: 1, backup: { on: TODAY } }),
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

  it('1.9.0 sürümünün yazdığı dosya (yalnızca son yedek) aynen okunur; görünüm varsayılandır', () => {
    const text = '{\n  "schemaVersion": 1,\n  "backup": {\n    "on": "2026-12-22",\n    "fingerprint": "0a1b2c3d"\n  }\n}\n';
    const prefs = parsePrefs(text);
    expect(prefs).toStrictEqual({ schemaVersion: 1, backup: { on: TODAY, fingerprint: '0a1b2c3d' } });
    expect(appearanceOf(prefs)).toEqual({ theme: 'light', textSize: 'normal', contrast: 'normal', motion: 'normal' });
    expect(serializePrefs(prefs)).toBe(text);
  });

  it('geçersiz alan tek başına atılır, ötekiler kalır', () => {
    const backup = { on: TODAY, fingerprint: '0a1b2c3d' };
    const appearance = { theme: 'dark', textSize: 'large', contrast: 'high', motion: 'normal' } as const;
    const read = (fields: object) => parsePrefs(JSON.stringify({ schemaVersion: 1, ...fields }));
    for (const broken of [null, [], 'dark', 1, true]) {
      expect(read({ backup, appearance: broken, introSeen: true })).toStrictEqual({ schemaVersion: 1, backup, introSeen: true });
      expect(read({ backup: broken, appearance, introSeen: true })).toStrictEqual({ schemaVersion: 1, appearance, introSeen: true });
    }
    for (const broken of [null, false, 1, 'true', {}]) {
      expect(read({ backup, appearance, introSeen: broken })).toStrictEqual({ schemaVersion: 1, backup, appearance });
    }
  });

  it('görünümdeki geçersiz tek değer varsayılana döner, ötekiler kalır', () => {
    const appearance = { theme: 'dark', textSize: 'largest', contrast: 'high', motion: 'normal' };
    const read = (patch: object) =>
      parsePrefs(JSON.stringify({ schemaVersion: 1, appearance: { ...appearance, ...patch } })).appearance;
    expect(read({ theme: 'gece' })).toStrictEqual({ ...appearance, theme: 'light' });
    expect(read({ textSize: 130 })).toStrictEqual({ ...appearance, textSize: 'normal' });
    expect(read({ contrast: null })).toStrictEqual({ ...appearance, contrast: 'normal' });
    expect(read({ theme: 'toString' })).toStrictEqual({ ...appearance, theme: 'light' });
    for (const broken of ['azalt', 'REDUCED', true, 1, null, {}, ['reduced']]) {
      expect(read({ motion: broken }), JSON.stringify(broken)).toStrictEqual(appearance);
    }
    expect(read({ motion: 'reduced' })).toStrictEqual({ ...appearance, motion: 'reduced' });
  });

  it('1.12.0 sürümünün yazdığı dosya aynen okunur ve aynen yazılır; hareket olağandır', () => {
    const text = [
      '{',
      '  "schemaVersion": 1,',
      '  "backup": {',
      '    "on": "2026-12-22",',
      '    "fingerprint": "0a1b2c3d"',
      '  },',
      '  "appearance": {',
      '    "theme": "dark",',
      '    "contrast": "high"',
      '  },',
      '  "introSeen": true,',
      '  "recentSearches": [',
      '    "palu"',
      '  ],',
      '  "route": {',
      '    "stops": [',
      '      "yer:23-harput-kalesi"',
      '    ],',
      '    "start": "first"',
      '  }',
      '}',
      '',
    ].join('\n');
    const prefs = parsePrefs(text);
    expect(prefs.appearance).toStrictEqual({ theme: 'dark', textSize: 'normal', contrast: 'high', motion: 'normal' });
    expect(prefs.recentSearches).toEqual(['palu']);
    expect(prefs.route).toEqual({ stops: ['yer:23-harput-kalesi'], start: 'first' });
    expect(serializePrefs(prefs)).toBe(text);
  });

  it('“Azalt” yazılır, “Olağan” yazılmaz; yalnızca hareket seçiliyken görünüm varsayılan sayılmaz', () => {
    const reduced = withAppearance(EMPTY_PREFS, { ...DEFAULT_APPEARANCE, motion: 'reduced' });
    expect(JSON.parse(serializePrefs(reduced))).toStrictEqual({ schemaVersion: 1, appearance: { motion: 'reduced' } });
    expect(parsePrefs(serializePrefs(reduced))).toStrictEqual(reduced);
    expect(withAppearance(reduced, DEFAULT_APPEARANCE)).toStrictEqual(EMPTY_PREFS);
  });

  it('bilinmeyen anahtar üst düzeyde, son yedekte ve görünümde yok sayılır', () => {
    const backup = { on: TODAY, fingerprint: '0a1b2c3d' };
    const text = JSON.stringify({
      schemaVersion: 1,
      ek: true,
      backup: { ...backup, ek: 1 },
      appearance: { theme: 'system', ek: 'x' },
    });
    expect(parsePrefs(text)).toStrictEqual({
      schemaVersion: 1,
      backup,
      appearance: { theme: 'system', textSize: 'normal', contrast: 'normal', motion: 'normal' },
    });
  });

  it('dosyaya yalnızca varsayılandan farklı değerler yazılır', () => {
    const written = (patch: object) =>
      JSON.parse(serializePrefs({ schemaVersion: 1, appearance: { ...DEFAULT_APPEARANCE, ...patch } }));
    expect(written({ theme: 'dark' })).toStrictEqual({ schemaVersion: 1, appearance: { theme: 'dark' } });
    expect(written({ textSize: 'large', contrast: 'high' })).toStrictEqual({
      schemaVersion: 1,
      appearance: { textSize: 'large', contrast: 'high' },
    });
    expect(written({})).toStrictEqual({ schemaVersion: 1 });
  });

  it('dört alan da dolu dosya yazılıp aynen okunur', () => {
    const prefs: Prefs = {
      schemaVersion: 1,
      backup: { on: TODAY, fingerprint: '0a1b2c3d' },
      appearance: { theme: 'system', textSize: 'largest', contrast: 'normal', motion: 'normal' },
      introSeen: true,
    };
    expect(parsePrefs(serializePrefs(prefs))).toStrictEqual(prefs);
  });

  it('varsayılana dönen görünüm ayarlarda iz bırakmaz; girdi değişmez', () => {
    const prefs = Object.freeze<Prefs>({ schemaVersion: 1, appearance: { ...DEFAULT_APPEARANCE, theme: 'dark' }, introSeen: true });
    expect(withAppearance(prefs, { ...DEFAULT_APPEARANCE })).toStrictEqual({ schemaVersion: 1, introSeen: true });
    expect(appearanceOf(prefs).theme).toBe('dark');
    expect(appearanceOf(null)).toBe(DEFAULT_APPEARANCE);
  });
});

describe('son aramalar', () => {
  const others = {
    backup: { on: TODAY, fingerprint: '0a1b2c3d' },
    appearance: { theme: 'dark', textSize: 'normal', contrast: 'normal', motion: 'normal' },
    introSeen: true,
  } as const;
  const read = (recentSearches: unknown) => parsePrefs(JSON.stringify({ schemaVersion: 1, ...others, recentSearches }));
  const withList = (...recentSearches: string[]): Prefs => ({ schemaVersion: 1, recentSearches });
  const letters = 'abcdefghij'.split('').map((letter) => letter.repeat(2));

  it('alan yokken ve ayarlar okunmamışken liste boştur', () => {
    expect(recentSearchesOf(null)).toEqual([]);
    expect(recentSearchesOf(EMPTY_PREFS)).toEqual([]);
    expect(read(undefined)).toStrictEqual({ schemaVersion: 1, ...others });
  });

  it('dizi olmayan alan atılır, öteki alanlar kalır', () => {
    for (const broken of [null, 'harput', 1, true, {}, { 0: 'harput', length: 1 }, []]) {
      expect(read(broken), JSON.stringify(broken)).toStrictEqual({ schemaVersion: 1, ...others });
    }
  });

  it('geçersiz öğe tek başına atılır; katlanmış hâli aynı olanlardan ilki kalır; sekizden fazlası kesilir', () => {
    const longest = 'x'.repeat(60);
    expect(recentSearchesOf(read(['harput', 1, null, ['a'], '', ' a ', `${longest}y`, longest, '  palu ']))).toEqual([
      'harput',
      longest,
      'palu',
    ]);
    expect(recentSearchesOf(read(['Köfte', 'palu', 'KOFTE', 'köfte', 'Palu']))).toEqual(['Köfte', 'palu']);
    // Atılan ve yinelenen öğeler sekizden sayılmaz.
    expect(recentSearchesOf(read([1, letters[0], ...letters]))).toEqual(letters.slice(0, 8));
  });

  it('boş liste yazılmaz, dolu liste sırasıyla yazılır; 1.10.0’ın dosyası aynen kalır', () => {
    const old =
      '{\n  "schemaVersion": 1,\n  "backup": {\n    "on": "2026-12-22",\n    "fingerprint": "0a1b2c3d"\n  },\n' +
      '  "appearance": {\n    "theme": "dark"\n  },\n  "introSeen": true\n}\n';
    expect(parsePrefs(old)).toStrictEqual({ schemaVersion: 1, ...others });
    expect(serializePrefs(parsePrefs(old))).toBe(old);
    expect(serializePrefs({ ...parsePrefs(old), recentSearches: [] })).toBe(old);
    const prefs: Prefs = { schemaVersion: 1, ...others, recentSearches: ['palu', 'harput'] };
    expect(JSON.parse(serializePrefs(prefs))).toStrictEqual({ ...JSON.parse(old), recentSearches: ['palu', 'harput'] });
    expect(parsePrefs(serializePrefs(prefs))).toStrictEqual(prefs);
  });

  it('yeni arama başa gelir; aynısı başa taşınır ve son yazımıyla kalır; dokuzuncuda en eski düşer', () => {
    const prefs = Object.freeze(withList('palu', 'Köfte', 'harput'));
    expect(recentSearchesOf(addRecentSearch(prefs, ' hazar  '))).toEqual(['hazar', 'palu', 'Köfte', 'harput']);
    expect(recentSearchesOf(addRecentSearch(prefs, 'KOFTE'))).toEqual(['KOFTE', 'palu', 'harput']);
    expect(recentSearchesOf(prefs)).toEqual(['palu', 'Köfte', 'harput']);
    const full = letters.slice(0, 8).reduce(addRecentSearch, EMPTY_PREFS);
    expect(recentSearchesOf(full)).toEqual(letters.slice(0, 8).reverse());
    expect(recentSearchesOf(addRecentSearch(full, letters[8]))).toEqual(letters.slice(1, 9).reverse());
  });

  it('iki karakterden kısa arama eklenmez, altmıştan uzunu kesilir', () => {
    for (const short of ['', '  ', 'a', ' ş ']) {
      expect(addRecentSearch(withList('palu'), short)).toStrictEqual(withList('palu'));
    }
    const added = (query: string) => recentSearchesOf(addRecentSearch(EMPTY_PREFS, query))[0];
    expect(added('ab')).toBe('ab');
    expect(added(`${'x'.repeat(60)}yz`)).toBe('x'.repeat(60));
    // Kesilen yer boşluğa denk gelirse boşluk kalmaz; iki birimli karakter bölünmez.
    expect(added(`${'x'.repeat(59)} yz`)).toBe('x'.repeat(59));
    expect(added('🏰'.repeat(61))).toBe('🏰'.repeat(60));
    const saved = addRecentSearch(EMPTY_PREFS, '🏰'.repeat(61));
    expect(parsePrefs(serializePrefs(saved))).toStrictEqual(saved);
  });

  it('katlanınca aranacak sözcüğü kalmayan sorgu eklenmez', () => {
    for (const query of ["''", '’‘', " ' ` ' "]) {
      expect(addRecentSearch(withList('palu'), query), query).toStrictEqual(withList('palu'));
    }
    expect(recentSearchesOf(addRecentSearch(EMPTY_PREFS, "'a"))).toEqual(["'a"]);
  });

  it('temizleyince alan hiç kalmaz, ötekiler kalır', () => {
    expect(clearRecentSearches(read(['palu']))).toStrictEqual({ schemaVersion: 1, ...others });
  });
});

describe('yarışmanın en iyi sonucu', () => {
  const read = (fields: object) => parsePrefs(JSON.stringify({ schemaVersion: 1, ...fields }));

  it('0 ile 10 arasındaki tam sayı okunur ve yazılır; dosyanın sürümü 1 kalır', () => {
    for (const quizBest of [0, 1, 8, 10]) {
      expect(quizBestOf(read({ quizBest }))).toBe(quizBest);
      expect(JSON.parse(serializePrefs({ schemaVersion: 1, quizBest }))).toStrictEqual({ schemaVersion: 1, quizBest });
    }
    expect([quizBestOf(null), quizBestOf(EMPTY_PREFS)]).toEqual([undefined, undefined]);
  });

  it('bozuk değer yok sayılır, öteki alanlar kalır', () => {
    for (const quizBest of [11, -1, '8', 7.5, null, true, [], {}, [8]]) {
      expect(read({ quizBest, introSeen: true }), JSON.stringify(quizBest)).toStrictEqual({ schemaVersion: 1, introSeen: true });
    }
  });

  it('alanı tanımayan sürümün dosyası aynen açılır ve aynen yazılır; alan eklenince ötekiler durur', () => {
    const text = `${JSON.stringify({ schemaVersion: 1, appearance: { theme: 'dark' }, introSeen: true, recentSearches: ['palu'], route: { stops: ['yer:a'] } }, null, 2)}\n`;
    const prefs = parsePrefs(text);
    expect(prefs).not.toHaveProperty('quizBest');
    expect(serializePrefs(prefs)).toBe(text);
    const scored = withQuizScore(prefs, 6);
    expect(parsePrefs(serializePrefs(scored))).toStrictEqual({ ...prefs, quizBest: 6 });
  });

  it('yalnızca aşan sonuç değiştirir; ilk sonuç sıfır da olsa yazılır, aralık dışı sayı yazılmaz', () => {
    const seven = withQuizScore(EMPTY_PREFS, 7);
    expect([withQuizScore(seven, 7), withQuizScore(seven, 3), withQuizScore(seven, 11)].map((next) => next === seven)).toEqual([true, true, true]);
    expect(quizBestOf(withQuizScore(seven, 8))).toBe(8);
    expect(quizBestOf(withQuizScore(EMPTY_PREFS, 0))).toBe(0);
    expect(withQuizScore(EMPTY_PREFS, Number.NaN)).toBe(EMPTY_PREFS);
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
      patch({ date: null }),
      setGoal(journal, 2026, 'foods', 5),
      setStampThreshold(journal, { places: 3, foods: 1 }),
      EMPTY_JOURNAL,
    ];
    expect(new Set(variants.map(fingerprint)).size).toBe(variants.length);
  });
});

// Son yedek kaydı 1.12.0'da yazılmış, defter sonradan yeni biçime geçmiş.
describe('1.12.0 yedeğinin özeti', () => {
  // 1.12.0'ın kendi fingerprint'inin bu örnek dosyalar için verdiği değerler.
  const PRINTS: Record<V2FixtureName, string> = {
    's2-bos.json': '5b805308',
    's2-istekli.json': 'b9702bc8',
    's2-cok-ziyaretli.json': '3b320682',
    's2-ileri-tarih.json': 'b45fd5a9',
    's2-atlasta-olmayan.json': 'f40e3e73',
    's2-alinir.json': '43d8c00c',
  };
  // 1.12.0'ın yazdığı ayar dosyası.
  const PREFS_TEXT = '{\n  "schemaVersion": 1,\n  "backup": {\n    "on": "2026-12-10",\n    "fingerprint": "3b320682"\n  }\n}\n';
  // Geçiş görmüş, yeni biçimde kaydedilip yeniden açılmış defter.
  const reopened = (name: V2FixtureName) => parseJournalFile(serializeJournal(parseJournalFile(v2FixtureText(name)).journal)).journal;

  it('geçişten sonra da aynıdır: içerik değişmediyse defter “yedekle aynı”', () => {
    for (const name of V2_FIXTURE_NAMES) {
      expect(fingerprint(reopened(name)), name).toBe(PRINTS[name]);
    }
    expect(backupStatus(parsePrefs(PREFS_TEXT), reopened('s2-cok-ziyaretli.json'), TODAY)).toEqual({ kind: 'same', days: 12 });
  });

  it('hedef, eşik ya da silinen tarih “değişiklik var” yapar; hedef kalkınca yeniden aynıdır', () => {
    const current = reopened('s2-cok-ziyaretli.json');
    const withGoal = setGoal(current, 2027, 'provinces', 12);
    for (const changed of [
      withGoal,
      setStampThreshold(current, { places: 3, foods: 3 }),
      updateVisit(current, 'yer', '23-harput-kalesi', 0, { date: null }, TODAY),
    ]) {
      expect(backupStatus(parsePrefs(PREFS_TEXT), changed, TODAY).kind).toBe('changed');
    }
    expect(backupStatus(parsePrefs(PREFS_TEXT), setGoal(withGoal, 2027, 'provinces', null), TODAY).kind).toBe('same');
  });
});

describe('1.13.0 yedeğinin özeti', () => {
  // 1.13.0'ın kendi fingerprint'inin bu örnek dosyalar için verdiği değerler ve yazdığı ayar dosyası.
  const PRINTS: Record<V3FixtureName, string> = {
    's3-bos.json': '5b805308',
    's3-hedefli-esikli.json': 'ea4c6d4c',
    's3-tarihsiz.json': '66c57ac2',
    's3-cok-ziyaretli.json': '16e70c37',
    's3-ileri-tarih.json': 'cf2b1261',
    's3-atlasta-olmayan.json': '6a72cce5',
    's3-alinir.json': '09eacaba',
  };
  const PREFS_TEXT = '{\n  "schemaVersion": 1,\n  "backup": {\n    "on": "2026-12-10",\n    "fingerprint": "16e70c37"\n  }\n}\n';
  // Geçiş görmüş, yeni biçimde kaydedilip yeniden açılmış defter.
  const reopened = (name: V3FixtureName) => parseJournalFile(serializeJournal(parseJournalFile(v3FixtureText(name)).journal)).journal;

  it('geçişten sonra da aynıdır: içerik değişmediyse defter “yedekle aynı”', () => {
    for (const name of V3_FIXTURE_NAMES) {
      expect(fingerprint(reopened(name)), name).toBe(PRINTS[name]);
    }
    expect(backupStatus(parsePrefs(PREFS_TEXT), reopened('s3-cok-ziyaretli.json'), TODAY)).toEqual({ kind: 'same', days: 12 });
  });

  it('gezi, liste ya da elle gezi bağı “değişiklik var” yapar; gezi silinince yeniden aynıdır', () => {
    const current = reopened('s3-cok-ziyaretli.json');
    const withTrip = createTrip(current, 'gmja3k2x1', { name: 'Gezi' });
    for (const changed of [
      withTrip,
      createList(current, 'lmja3k9z0', { name: 'Liste', color: 'teal' }),
      updateVisit(current, 'yer', '23-harput-kalesi', 0, { trip: 'none' }, TODAY),
    ]) {
      expect(changed).not.toBe(current);
      expect(backupStatus(parsePrefs(PREFS_TEXT), changed, TODAY).kind).toBe('changed');
    }
    expect(backupStatus(parsePrefs(PREFS_TEXT), deleteTrip(withTrip, 'gmja3k2x1'), TODAY).kind).toBe('same');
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
