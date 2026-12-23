// İkişer karşılaştırarak sıralama: ikili ekleme (binary insertion; her yanıt kalan aralığı yarıya indirir). Saf
// işlevlerdir, yalnızca kayıt anahtarı dizileriyle çalışır; defteri okumaz ve yazmaz. Dizilerde en iyi başta durur.
import { fnv1a } from '../prefs/prefs';

// new: yerleşen kayıt daha iyi; old: sıradaki daha iyi; equal: eşit.
export type RankingAnswer = 'new' | 'old' | 'equal';

// Yerleşmekte olan kaydın durumu. Saklanmaz: yarım kalan kayıt startPlacement ile baştan sorulur.
export type Placement =
  | {
      readonly done: false;
      // Yerleşen kayıt; ranked içinde yoktur.
      readonly key: string;
      readonly ranked: readonly string[];
      // Kaydın yeri [low, high] aralığındaki dizinlerden biridir.
      readonly low: number;
      readonly high: number;
      // Karşılaştırılacak kayıt.
      readonly opponent: string;
      // Kaçıncı soru (1'den başlar) ve bu kayıt için sorulabilecek en çok soru: "2. SORU, EN ÇOK 3".
      readonly question: number;
      readonly maxQuestions: number;
    }
  // Kayıt yerleşti; ranked yeni sıradır.
  | { readonly done: true; readonly key: string; readonly ranked: readonly string[] };

// Bu kadar kayıt arasına yerleşmek için gereken en çok soru: ⌈log2(count + 1)⌉, tam sayılarla.
export function maxComparisons(count: number): number {
  let questions = 0;
  for (let rest = count; rest > 0; rest = Math.floor(rest / 2)) {
    questions += 1;
  }
  return questions;
}

const middle = (low: number, high: number) => Math.floor((low + high) / 2);

function placeAt(ranked: readonly string[], key: string, index: number): Placement {
  return { done: true, key, ranked: [...ranked.slice(0, index), key, ...ranked.slice(index)] };
}

function step(ranked: readonly string[], key: string, low: number, high: number, asked: number): Placement {
  if (low >= high) {
    return placeAt(ranked, key, low);
  }
  return {
    done: false,
    key,
    ranked,
    low,
    high,
    opponent: ranked[middle(low, high)],
    question: asked + 1,
    maxQuestions: asked + maxComparisons(high - low),
  };
}

// Kaydı sıradan çıkarır ("Yerini yeniden sor", "sırada değil"); ötekilerin sırası değişmez.
export function withoutKey(ranked: readonly string[], key: string): string[] {
  return ranked.filter((other) => other !== key);
}

// Kaydı yerleştirmeye başlar. Boş sıraya sorusuz girer. Zaten sıradaysa önce çıkarılır, yeri baştan sorulur.
export function startPlacement(ranked: readonly string[], key: string): Placement {
  const others = withoutKey(ranked, key);
  return step(others, key, 0, others.length, 0);
}

// Yanıtı işler; girdi değişmez. Eşitse kayıt ötekinin hemen altına yerleşir. Yerleşmiş kayıtta aynı durum döner.
export function answerPlacement(placement: Placement, answer: RankingAnswer): Placement {
  if (placement.done) {
    return placement;
  }
  const { key, ranked, low, high, question } = placement;
  const index = middle(low, high);
  switch (answer) {
    case 'new':
      return step(ranked, key, low, index, question);
    case 'old':
      return step(ranked, key, index + 1, high, question);
    case 'equal':
      return placeAt(ranked, key, index + 1);
  }
}

// Sırada olmayan ilk aday; hepsi sıradaysa undefined.
export function nextCandidate(candidates: readonly string[], ranked: readonly string[]): string | undefined {
  return candidates.find((key) => !ranked.includes(key));
}

// İki kayıttan üstte çizilecek olanı. Yalnızca iki anahtara bağlıdır: aynı soru yeniden çizilince değişmez, yeni kaydın
// hep üstte (ya da altta) durması da yanıtı yönlendirmez.
export function upperKey(a: string, b: string): string {
  const [first, second] = a < b ? [a, b] : [b, a];
  return Number.parseInt(fnv1a(`${first} ${second}`), 16) % 2 === 0 ? first : second;
}
