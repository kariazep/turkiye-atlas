// Yarışma: havuz kuralları, tur üretimi, gidilen iller, soruyu geçme.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { atlasByPlate } from '../data/atlas/index';
import type { AtlasFile, AtlasFood, AtlasPlace } from '../data/atlas/types';
import { provinces } from '../data/provinces';
import {
  createRound,
  QUIZ_LENGTH,
  QUIZ_MIN_PROVINCES,
  quizPool,
  skipQuestion,
  type QuizKind,
  type QuizQuestion,
  type QuizRound,
  type Random,
} from './quiz';
import type { AtlasSource } from './search';
import { foldTr } from './turkish';

// İçerik büyüyünce düşmesin diye yalnızca alt sınırlar.
const REAL = { minFoods: 250, minPlaces: 900 };
const FORMER_NAMES = ['Urfa', 'Antep', 'Maraş', 'Afyon', 'Antakya', 'İzmit', 'Adapazarı', 'Dersim', 'Harput'];
const PLATES = provinces.map(({ plate }) => plate);
const region = (plate: number) => provinces[plate - 1].region;

// Tekrarlanabilir rastgele sayı üreteci (mulberry32).
function seeded(seed: number): Random {
  let state = seed;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32;
  };
}

function roundOf(source: AtlasSource, plates: ReadonlySet<number> | null, random: Random): QuizRound {
  const round = createRound(source, plates, random);
  if (!round) {
    throw new Error('Tur kurulamadı');
  }
  return round;
}

const countOf = (round: QuizRound, kind: QuizKind) => round.questions.filter(({ type }) => type === kind).length;

// Turun değişmez kuralları; 10.000 turda tek tek expect yavaş kalır, bozulan kuralın adı döner.
function brokenRule({ plates, questions }: QuizRound): string | null {
  if (questions.length !== QUIZ_LENGTH) return 'soru sayısı';
  if (new Set(questions.map(({ plate }) => plate)).size !== QUIZ_LENGTH) return 'doğru il yineleniyor';
  const records = questions.flatMap((question) => (question.type === 'il' ? [] : [question.record]));
  if (new Set(records).size !== records.length) return 'kayıt yineleniyor';
  for (const { plate, options } of questions) {
    if (options.length !== 4 || new Set(options).size !== 4) return 'dört farklı seçenek';
    if (!options.every((option) => PLATES.includes(option))) return 'bilinmeyen il';
    if (options.filter((option) => option === plate).length !== 1) return 'doğru yanıt bir kez';
    if (plates !== null && !plates.has(plate)) return 'kapsam dışı il';
  }
  return null;
}

// Uydurma küçük atlas: yalnızca yarışmanın okuduğu alanlar doludur.
const food = (name: string, extra: Partial<AtlasFood> = {}) => ({ id: name, name, registered: true, ...extra }) as AtlasFood;
const place = (name: string, extra: Partial<AtlasPlace> = {}) => ({ id: name, name, ...extra }) as AtlasPlace;
function atlasOf(files: Record<number, { foods?: AtlasFood[]; places?: AtlasPlace[] }>): AtlasSource {
  return Object.fromEntries(
    Object.entries(files).map(([plate, { foods = [], places = [] }]) => [
      plate,
      { province: Number(plate), foods, places, venues: [] } as unknown as AtlasFile,
    ]),
  );
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe('soru havuzu', () => {
  const pool = quizPool(atlasByPlate);

  it('yeterince lezzet ve yer, 81 il biçimi vardır', () => {
    expect(pool.lezzet.length).toBeGreaterThanOrEqual(REAL.minFoods);
    expect(pool.yer.length).toBeGreaterThanOrEqual(REAL.minPlaces);
    expect(pool.il.map(({ plate }) => plate)).toEqual(PLATES);
  });

  it('hiçbir ad bir ilin bugünkü ya da eski adını taşımaz', () => {
    const revealing = [...provinces.map(({ name }) => name), ...FORMER_NAMES].map(foldTr);
    expect(revealing).toHaveLength(90);
    const names = [...pool.lezzet, ...pool.yer].map(({ record }) => foldTr(record.name));
    expect(names.filter((name) => revealing.some((part) => name.includes(part)))).toEqual([]);
  });

  it('lezzetler tescillidir; yerlerin adı atlasta tektir ve hiçbiri kapanmamıştır', () => {
    expect(pool.lezzet.every(({ record }) => record.registered)).toBe(true);
    const allNames = Object.values(atlasByPlate).flatMap(({ places }) => places.map(({ name }) => foldTr(name)));
    const seenOnce = new Set(allNames.filter((name) => allNames.indexOf(name) === allNames.lastIndexOf(name)));
    expect(pool.yer.filter(({ record }) => !seenOnce.has(foldTr(record.name)) || record.status === 'kapandi')).toEqual([]);
  });

  it('her lezzetin en az üç çeldirici ili vardır ve hiçbirinde ortak ad sözcüğü taşıyan lezzet yoktur', () => {
    const words = (name: string) => new Set(foldTr(name).split(/[^\p{L}\p{N}]+/u).filter((word) => word.length >= 3));
    const wordsOf = new Map(
      Object.values(atlasByPlate).map(({ province, foods }) => [province, new Set(foods.flatMap(({ name }) => [...words(name)]))]),
    );
    for (const { plate, record, rivals } of pool.lezzet) {
      expect(rivals.length, record.name).toBeGreaterThanOrEqual(3);
      expect(rivals, record.name).not.toContain(plate);
      const shared = rivals.filter((rival) => [...words(record.name)].some((word) => wordsOf.get(rival)?.has(word)));
      expect(shared, record.name).toEqual([]);
    }
  });

  it('uydurma atlasta elenenler: tescilsiz, il adlı, eski adlı, adı yinelenen ve kapanmış kayıtlar', () => {
    const source = atlasOf({
      1: {
        foods: [food('Cevizli Sucuk'), food('Tescilsiz Aş', { registered: false }), food('URFA Kebabı'), food('Gelibolu Helvası')],
        places: [place('Ulu Cami'), place('Eski Han', { status: 'kapandi' }), place('Yeni Han', { status: 'gecici-kapali' })],
      },
      2: { foods: [food('Ağın Leblebisi')], places: [place('ULU CAMİ'), place('İzmit Saat Kulesi'), place('Taş Köprü')] },
    });
    const pools = quizPool(source);
    expect(pools.lezzet.map(({ record }) => record.name)).toEqual(['Cevizli Sucuk', 'Ağın Leblebisi']);
    expect(pools.yer.map(({ record }) => record.name)).toEqual(['Yeni Han', 'Taş Köprü']);
  });

  it('çeldirici il, tescilsiz lezzetindeki ortak sözcükle de elenir; iki harfli sözcük elemez', () => {
    const source = atlasOf({
      1: { foods: [food('Su Böreği')] },
      2: { foods: [food('Kol BÖREĞİ', { registered: false })] },
      3: { foods: [food('Su Muhallebisi')] },
    });
    const borek = quizPool(source).lezzet.find(({ record }) => record.name === 'Su Böreği');
    expect(borek?.rivals).not.toContain(2);
    expect(borek?.rivals).toContain(3);
  });

  it('çeldiricisi üçten az kalan lezzet sorulmaz', () => {
    const files = Object.fromEntries(PLATES.slice(0, 79).map((plate) => [plate, { foods: [food(`Tava ${plate}`)] }]));
    expect(quizPool(atlasOf(files)).lezzet).toEqual([]);
  });

  it('aynı atlas için bir kez kurulur', () => {
    expect(quizPool(atlasByPlate)).toBe(pool);
  });
});

describe('tur', () => {
  it('10.000 rastgele turda kurallar bozulmaz ve doğru yanıtın yeri dengelidir', () => {
    const random = seeded(2026);
    const positions = [0, 0, 0, 0];
    const broken = new Set<string>();
    for (let turn = 0; turn < 10_000; turn += 1) {
      const round = roundOf(atlasByPlate, null, random);
      const rule = brokenRule(round);
      if (rule) broken.add(rule);
      if (countOf(round, 'lezzet') !== 4 || countOf(round, 'yer') !== 4 || countOf(round, 'il') !== 2) broken.add('4 + 4 + 2');
      for (const { plate, options } of round.questions) {
        positions[options.indexOf(plate)] += 1;
      }
    }
    expect([...broken]).toEqual([]);
    for (const count of positions) {
      expect(count / 100_000).toBeGreaterThan(0.24);
      expect(count / 100_000).toBeLessThan(0.26);
    }
  });

  it('seçeneklerin en az biri doğru ille aynı bölgedendir (uygun il varsa); lezzet çeldiricisi hep uygun illerdendir', () => {
    const random = seeded(5);
    const pool = quizPool(atlasByPlate);
    const rivalsOf = (question: QuizQuestion) =>
      question.type === 'lezzet'
        ? (pool.lezzet.find(({ record }) => record === question.record)?.rivals ?? [])
        : PLATES.filter((plate) => plate !== question.plate);
    const wrong: QuizQuestion[] = [];
    for (let turn = 0; turn < 500; turn += 1) {
      for (const question of roundOf(atlasByPlate, null, random).questions) {
        const rivals = rivalsOf(question);
        const distractors = question.options.filter((option) => option !== question.plate);
        const sameRegion = (plate: number) => region(plate) === region(question.plate);
        if (!distractors.every((plate) => rivals.includes(plate)) || (rivals.some(sameRegion) && !distractors.some(sameRegion))) {
          wrong.push(question);
        }
      }
    }
    expect(wrong).toEqual([]);
  });

  it('aynı rastgele dizi aynı turu verir; işlev kendi başına rastgele sayı üretmez', () => {
    const spy = vi.spyOn(Math, 'random');
    const first = roundOf(atlasByPlate, null, seeded(11));
    expect(roundOf(atlasByPlate, null, seeded(11))).toEqual(first);
    expect(roundOf(atlasByPlate, null, seeded(12))).not.toEqual(first);
    expect(skipQuestion(atlasByPlate, first, 0, seeded(3))).toEqual(skipQuestion(atlasByPlate, first, 0, seeded(3)));
    expect(spy).not.toHaveBeenCalled();
  });

  it('üretecin uç değerlerinde de tur tamamdır', () => {
    expect(brokenRule(roundOf(atlasByPlate, null, () => 0))).toBeNull();
    expect(brokenRule(roundOf(atlasByPlate, null, () => 1 - 2 ** -32))).toBeNull();
  });
});

describe('gidilen iller', () => {
  it('9 ilde tur kurulmaz, 10 ilde kurulur; doğru yanıtların hepsi o illerdendir', () => {
    const random = seeded(9);
    expect(QUIZ_MIN_PROVINCES).toBe(10);
    expect(createRound(atlasByPlate, new Set(PLATES.slice(0, 9)), random)).toBeUndefined();
    expect(createRound(atlasByPlate, new Set(), random)).toBeUndefined();
    // Atlasta olmayan plaka il sayılmaz.
    expect(createRound(atlasByPlate, new Set([...PLATES.slice(0, 9), 99]), random)).toBeUndefined();
    for (let turn = 0; turn < 300; turn += 1) {
      const plates = new Set([...PLATES].sort(() => random() - 0.5).slice(0, 10));
      expect(brokenRule(roundOf(atlasByPlate, plates, random))).toBeNull();
    }
  });

  it('sorulabilecek lezzeti olmayan illerde yerini öteki türler doldurur', () => {
    const plates = PLATES.slice(0, 10);
    const places = (plate: number) => [place(`Han ${plate}`), place(`Köprü ${plate}`)];
    const noFood = atlasOf(Object.fromEntries(plates.map((plate) => [plate, { places: places(plate) }])));
    const round = roundOf(noFood, new Set(plates), seeded(1));
    expect(brokenRule(round)).toBeNull();
    expect([countOf(round, 'lezzet'), countOf(round, 'yer'), countOf(round, 'il')]).toEqual([0, 8, 2]);

    const onePlace = atlasOf({ 1: { places: places(1) }, 2: { foods: [food('Dolanger')] } });
    const shapes = roundOf(onePlace, new Set(plates), seeded(1));
    expect(brokenRule(shapes)).toBeNull();
    expect([countOf(shapes, 'lezzet'), countOf(shapes, 'yer'), countOf(shapes, 'il')]).toEqual([1, 1, 8]);
  });

  it('verilen kümenin sonradan değişmesi turu etkilemez', () => {
    const plates = new Set(PLATES.slice(0, 10));
    const round = roundOf(atlasByPlate, plates, seeded(4));
    plates.clear();
    expect(round.plates?.size).toBe(10);
  });
});

describe('soruyu geçme', () => {
  const shapeIndexes = (round: QuizRound) => round.questions.flatMap(({ type }, index) => (type === 'il' ? [index] : []));

  it('yerine başka türden soru gelir; soru sayısı 10 kalır, öteki sorular değişmez', () => {
    const random = seeded(21);
    for (let turn = 0; turn < 300; turn += 1) {
      const round = roundOf(atlasByPlate, null, random);
      const [index] = shapeIndexes(round);
      const next = skipQuestion(atlasByPlate, round, index, random);
      expect(brokenRule(next)).toBeNull();
      expect(next.questions[index].type).not.toBe('il');
      expect(next.questions.filter((question, i) => question !== round.questions[i])).toHaveLength(1);
      expect(round.questions[index].type).toBe('il');
    }
  });

  it('tam 10 ille iki kez geçince de soru bulunur ve iller aynı kalır', () => {
    const random = seeded(22);
    for (let turn = 0; turn < 300; turn += 1) {
      const plates = new Set([...PLATES].sort(() => random() - 0.5).slice(0, 10));
      let round = roundOf(atlasByPlate, plates, random);
      for (const index of shapeIndexes(round)) {
        round = skipQuestion(atlasByPlate, round, index, random);
      }
      expect(brokenRule(round)).toBeNull();
      expect(countOf(round, 'il')).toBe(0);
    }
  });

  it('gidilen illerin her birinde biçim sorusunun yerine geçecek kayıt vardır', () => {
    const { lezzet, yer } = quizPool(atlasByPlate);
    const covered = new Set([...lezzet, ...yer].map(({ plate }) => plate));
    expect(PLATES.filter((plate) => !covered.has(plate))).toEqual([]);
  });

  it('uygun kayıt yoksa ya da sıra yanlışsa aynı tur döner', () => {
    const plates = new Set(PLATES.slice(0, 10));
    const empty = atlasOf({});
    const round = roundOf(empty, plates, seeded(1));
    expect(skipQuestion(empty, round, 0, seeded(1))).toBe(round);
    expect(skipQuestion(atlasByPlate, round, 10, seeded(1))).toBe(round);
  });
});
