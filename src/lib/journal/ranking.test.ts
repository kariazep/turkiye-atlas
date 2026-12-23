// İkişer karşılaştırarak sıralama: soru sayısı, çıkan sıra, eşitlik, yeniden sorma ve üstte çizilen kayıt.
import { describe, expect, it } from 'vitest';
import {
  answerPlacement,
  maxComparisons,
  nextCandidate,
  startPlacement,
  upperKey,
  withoutKey,
  type Placement,
  type RankingAnswer,
} from './ranking';

const ANSWERS: readonly RankingAnswer[] = ['new', 'old', 'equal'];
const keysOf = (count: number) => Array.from({ length: count }, (_, i) => `yer:k${i}`);

// Tekrarlanabilir rastgele sayı üreteci.
function seeded(seed: number): () => number {
  let state = seed;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 2 ** 32;
  };
}

// Kaydı verilen yanıtlayıcıyla yerleştirir; sorulan soru sayısını da döndürür.
function place(ranked: readonly string[], key: string, reply: (opponent: string) => RankingAnswer) {
  let placement: Placement = startPlacement(ranked, key);
  let questions = 0;
  while (!placement.done) {
    questions += 1;
    expect(placement.question).toBe(questions);
    placement = answerPlacement(placement, reply(placement.opponent));
  }
  return { ranked: placement.ranked, questions };
}

function shuffle<T>(items: readonly T[], random: () => number): T[] {
  return items
    .map((item) => ({ item, order: random() }))
    .sort((a, b) => a.order - b.order)
    .map(({ item }) => item);
}

describe('soru sayısı', () => {
  it('n kayıt için en çok ⌈log2(n + 1)⌉', () => {
    expect([0, 1, 2, 3, 4, 7, 8, 15, 16, 200].map(maxComparisons)).toEqual([0, 1, 2, 2, 3, 3, 4, 4, 5, 8]);
    for (let n = 0; n <= 1000; n += 1) {
      expect(maxComparisons(n)).toBe(Math.ceil(Math.log2(n + 1)));
    }
  });

  it('küçük sıralarda bütün yanıt yolları sınırın içindedir ve her yere ulaşılır', () => {
    for (let n = 0; n <= 16; n += 1) {
      const ranked = keysOf(n);
      const reached = new Set<number>();
      let longest = 0;
      const walk = (placement: Placement, asked: number, most: number) => {
        if (placement.done) {
          expect(placement.ranked).toHaveLength(n + 1);
          expect(withoutKey(placement.ranked, 'yer:yeni')).toEqual(ranked);
          reached.add(placement.ranked.indexOf('yer:yeni'));
          longest = Math.max(longest, asked);
          return;
        }
        expect(placement.question).toBe(asked + 1);
        // Ekranda yazan sınır hiç artmaz ve sorunun sırasından küçük olmaz.
        expect(placement.maxQuestions).toBeLessThanOrEqual(most);
        expect(placement.maxQuestions).toBeGreaterThanOrEqual(placement.question);
        for (const answer of ANSWERS) {
          walk(answerPlacement(placement, answer), asked + 1, placement.maxQuestions);
        }
      };
      walk(startPlacement(ranked, 'yer:yeni'), 0, maxComparisons(n));
      expect(longest).toBe(maxComparisons(n));
      expect(reached.size).toBe(n + 1);
    }
  });

  it('200 kayda kadar rastgele yanıtlarla sınır aşılmaz', () => {
    const random = seeded(7);
    for (let n = 0; n <= 200; n += 1) {
      for (let turn = 0; turn < 10; turn += 1) {
        const { ranked, questions } = place(keysOf(n), 'yer:yeni', () => ANSWERS[Math.floor(random() * 3)]);
        expect(questions).toBeLessThanOrEqual(maxComparisons(n));
        expect(ranked).toHaveLength(n + 1);
      }
    }
  });

  it('yedi kayda en çok üç soruda yerleşir; ikinci soruda “2. soru, en çok 3” okunur', () => {
    const first = startPlacement(keysOf(7), 'yer:yeni');
    expect(first).toMatchObject({ done: false, question: 1, maxQuestions: 3, opponent: 'yer:k3' });
    expect(answerPlacement(first, 'old')).toMatchObject({ done: false, question: 2, maxQuestions: 3, opponent: 'yer:k5' });
  });
});

describe('yerleştirme', () => {
  it('ilk kayıt sorusuz girer', () => {
    expect(startPlacement([], 'yer:a')).toEqual({ done: true, key: 'yer:a', ranked: ['yer:a'] });
  });

  it('tutarlı yanıtlarla ekleme sırası ne olursa olsun gerçek sıra çıkar', () => {
    const random = seeded(42);
    for (const count of [1, 2, 3, 5, 8, 13, 40, 200]) {
      const truth = keysOf(count);
      for (let turn = 0; turn < 5; turn += 1) {
        let ranked: readonly string[] = [];
        for (const key of shuffle(truth, random)) {
          ranked = place(ranked, key, (opponent) => (truth.indexOf(key) < truth.indexOf(opponent) ? 'new' : 'old')).ranked;
        }
        expect(ranked).toEqual(truth);
      }
    }
  });

  it('eşit denen kayıt, hangi soruda olursa olsun ötekinin hemen altındadır', () => {
    const ranked = keysOf(9);
    for (const target of ranked) {
      const result = place(ranked, 'yer:yeni', (opponent) =>
        opponent === target ? 'equal' : ranked.indexOf(target) < ranked.indexOf(opponent) ? 'new' : 'old',
      );
      expect(result.ranked.indexOf('yer:yeni')).toBe(ranked.indexOf(target) + 1);
    }
  });

  it('sıradaki kaydın yeri yeniden sorulunca kendisiyle karşılaştırılmaz, ötekilerin sırası durur', () => {
    const ranked = Object.freeze(keysOf(6));
    const start = startPlacement(ranked, 'yer:k5');
    expect(start).toMatchObject({ done: false, ranked: keysOf(5), maxQuestions: 3 });
    const result = place(ranked, 'yer:k5', (opponent) => {
      expect(opponent).not.toBe('yer:k5');
      return 'new';
    });
    expect(result.ranked).toEqual(['yer:k5', ...keysOf(5)]);
    expect(ranked).toEqual(keysOf(6));
  });

  it('yanıt girdiyi değiştirmez: aynı durum iki kez yanıtlanınca aynı sonuç çıkar, yerleşen kayıt yanıt almaz', () => {
    const start = startPlacement(Object.freeze(keysOf(4)), 'yer:yeni');
    expect(answerPlacement(start, 'old')).toEqual(answerPlacement(start, 'old'));
    const placed = answerPlacement(start, 'equal');
    expect(answerPlacement(placed, 'new')).toBe(placed);
  });

  it('kaydı çıkarmak ötekilerin sırasını değiştirmez; sırada olmayan ilk aday sıradakidir', () => {
    const ranked = ['yer:c', 'yer:a', 'yer:b'];
    expect(withoutKey(ranked, 'yer:a')).toEqual(['yer:c', 'yer:b']);
    expect(withoutKey(ranked, 'yer:yok')).toEqual(ranked);
    expect(nextCandidate(['yer:a', 'yer:d', 'yer:e'], ranked)).toBe('yer:d');
    expect(nextCandidate(['yer:a', 'yer:b'], ranked)).toBeUndefined();
  });
});

describe('üstte çizilen kayıt', () => {
  it('ikisinden biridir ve soranın sırasına bağlı değildir', () => {
    for (const a of keysOf(20)) {
      for (const b of keysOf(20)) {
        expect([a, b]).toContain(upperKey(a, b));
        expect(upperKey(a, b)).toBe(upperKey(b, a));
      }
    }
  });

  it('yeni kayıt kabaca yarı yarıya üsttedir', () => {
    const keys = keysOf(60);
    for (const key of ['yer:harput-kalesi', 'lezzet:cag-kebabi', 'mekan:k1abc234', 'yer:aaa', 'yer:zzz']) {
      const onTop = keys.filter((opponent) => upperKey(key, opponent) === key).length;
      expect(onTop).toBeGreaterThan(keys.length * 0.25);
      expect(onTop).toBeLessThan(keys.length * 0.75);
    }
  });
});
