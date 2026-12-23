// Yarışma: soru havuzu ve 10 soruluk tur (saf işlevler). Sorular yalnızca atlastandır; gidilen iller ve rastgele sayı
// dışarıdan verilir. Ekran metni içermez.
import type { AtlasFood, AtlasPlace } from '../data/atlas/types.ts';
import { provinces } from '../data/provinces.ts';
import type { AtlasSource } from './search';
import { foldTr } from './turkish.ts';

// Bir turdaki soru sayısı.
export const QUIZ_LENGTH = 10;
// Doğru iller turda yinelenmediği için "Gittiğim iller" en az bu kadar ille oynanır.
export const QUIZ_MIN_PROVINCES = QUIZ_LENGTH;
export const QUIZ_OPTION_COUNT = 4;

// [0, 1) aralığında sayı üretir (Math.random'ın biçimi).
export type Random = () => number;

interface QuestionBase {
  // Doğru yanıt.
  readonly plate: number;
  // Dört farklı il, çizilecek sırayla; biri doğru yanıttır.
  readonly options: readonly number[];
}

export type QuizQuestion =
  | (QuestionBase & { readonly type: 'lezzet'; readonly record: AtlasFood })
  | (QuestionBase & { readonly type: 'yer'; readonly record: AtlasPlace })
  | (QuestionBase & { readonly type: 'il' });

export type QuizKind = QuizQuestion['type'];

export interface QuizRound {
  // Doğru yanıtların seçildiği iller; null: bütün Türkiye. Tur boyunca değişmez, geçilen soru da buradan yenilenir.
  readonly plates: ReadonlySet<number> | null;
  readonly questions: readonly QuizQuestion[];
}

// Sorulabilecek kayıt; rivals: çeldirici olabilecek iller, plaka sırasıyla.
type CandidateBase = { readonly plate: number; readonly rivals: readonly number[] };
type FoodCandidate = CandidateBase & { readonly type: 'lezzet'; readonly record: AtlasFood };
type PlaceCandidate = CandidateBase & { readonly type: 'yer'; readonly record: AtlasPlace };
type ShapeCandidate = CandidateBase & { readonly type: 'il' };
type Candidate = FoodCandidate | PlaceCandidate | ShapeCandidate;

export interface QuizPool {
  readonly lezzet: readonly FoodCandidate[];
  readonly yer: readonly PlaceCandidate[];
  readonly il: readonly ShapeCandidate[];
}

const QUOTAS: readonly (readonly [kind: QuizKind, count: number])[] = [
  // Tescilli lezzeti olmayan iller vardır; önce lezzet seçilir ki yer ve biçim soruları onun illerini tüketmesin.
  ['lezzet', 4],
  ['yer', 4],
  ['il', 2],
];
// Yetmeyen türün yeri bu sırayla dolar; il biçimi her ilde vardır, en sonda kalır.
const FILL_ORDER: readonly QuizKind[] = ['yer', 'lezzet', 'il'];

const FORMER_NAMES = ['Urfa', 'Antep', 'Maraş', 'Afyon', 'Antakya', 'İzmit', 'Adapazarı', 'Dersim', 'Harput'];
const REVEALING_NAMES = [...provinces.map(({ name }) => name), ...FORMER_NAMES].map(foldTr);
const REGION_OF = new Map(provinces.map(({ plate, region }) => [plate, region]));

// Katlanmış ad bir ilin adını taşıyorsa yanıtı söyler. Alt dize aranır: "Gelibolu" da "Bolu" sayılır.
function revealsProvince(foldedName: string): boolean {
  return REVEALING_NAMES.some((name) => foldedName.includes(name));
}

// Addaki üç harf ve üstü katlanmış sözcükler.
function nameWords(name: string): string[] {
  return foldTr(name)
    .split(/[^\p{L}\p{N}]+/u)
    .filter((word) => word.length >= 3);
}

function addTo<K, V>(map: Map<K, Set<V>>, key: K, value: V): void {
  const values = map.get(key);
  if (values) {
    values.add(value);
  } else {
    map.set(key, new Set([value]));
  }
}

function buildPool(source: AtlasSource): QuizPool {
  const plates = provinces.map(({ plate }) => plate);
  const files = Object.values(source).sort((a, b) => a.province - b.province);
  // Sözcük → adında o sözcük geçen lezzeti olan iller (tescilsiz lezzetler dahil).
  const wordPlates = new Map<string, Set<number>>();
  const nameCounts = new Map<string, number>();
  for (const { province, foods, places } of files) {
    for (const { name } of foods) {
      nameWords(name).forEach((word) => addTo(wordPlates, word, province));
    }
    for (const { name } of places) {
      const folded = foldTr(name);
      nameCounts.set(folded, (nameCounts.get(folded) ?? 0) + 1);
    }
  }
  const othersOf = new Map(plates.map((plate) => [plate, plates.filter((other) => other !== plate)]));
  const others = (plate: number) => othersOf.get(plate) ?? plates;

  const foods = files.flatMap(({ province: plate, foods: records }) =>
    records
      .filter(({ registered, name }) => registered && !revealsProvince(foldTr(name)))
      .map((record): FoodCandidate => {
        const words = nameWords(record.name);
        const rivals = others(plate).filter((other) => !words.some((word) => wordPlates.get(word)?.has(other)));
        return { type: 'lezzet', plate, record, rivals };
      })
      // Çeldiricisi yetmeyen lezzet sorulmaz.
      .filter(({ rivals }) => rivals.length >= QUIZ_OPTION_COUNT - 1),
  );
  const places = files.flatMap(({ province: plate, places: records }) =>
    records
      .filter(({ name, status }) => {
        const folded = foldTr(name);
        return status !== 'kapandi' && nameCounts.get(folded) === 1 && !revealsProvince(folded);
      })
      .map((record): PlaceCandidate => ({ type: 'yer', plate, record, rivals: others(plate) })),
  );
  const shapes = plates.map((plate): ShapeCandidate => ({ type: 'il', plate, rivals: others(plate) }));
  return { lezzet: foods, yer: places, il: shapes };
}

// Atlas kaynağı başına bir kez kurulur.
const cache = new WeakMap<AtlasSource, QuizPool>();

export function quizPool(source: AtlasSource): QuizPool {
  let pool = cache.get(source);
  if (!pool) {
    pool = buildPool(source);
    cache.set(source, pool);
  }
  return pool;
}

// Boş dizide undefined.
function pick<T>(items: readonly T[], random: Random): T | undefined {
  return items[Math.floor(random() * items.length)];
}

function shuffled<T>(items: readonly T[], random: Random): T[] {
  const result = [...items];
  for (let i = result.length - 1; i > 0; i -= 1) {
    const j = Math.floor(random() * (i + 1));
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
}

// Doğru il, varsa aynı bölgeden bir çeldirici ve kalanlardan rastgele çeldiriciler; sırası karışık.
function drawOptions({ plate, rivals }: CandidateBase, random: Random): number[] {
  const chosen = [plate];
  const neighbor = pick(rivals.filter((rival) => REGION_OF.get(rival) === REGION_OF.get(plate)), random);
  if (neighbor !== undefined) {
    chosen.push(neighbor);
  }
  while (chosen.length < QUIZ_OPTION_COUNT) {
    const rival = pick(rivals.filter((other) => !chosen.includes(other)), random);
    if (rival === undefined) {
      break;
    }
    chosen.push(rival);
  }
  return shuffled(chosen, random);
}

function toQuestion(candidate: Candidate, random: Random): QuizQuestion {
  const options = drawOptions(candidate, random);
  const { plate } = candidate;
  switch (candidate.type) {
    case 'lezzet':
      return { type: 'lezzet', plate, options, record: candidate.record };
    case 'yer':
      return { type: 'yer', plate, options, record: candidate.record };
    case 'il':
      return { type: 'il', plate, options };
  }
}

// Kapsamdaki, ili turda henüz doğru yanıt olmamış adaylardan biri. İl yinelenmeyince kayıt da yinelenmez.
function drawCandidate(
  candidates: readonly Candidate[],
  plates: ReadonlySet<number> | null,
  used: ReadonlySet<number>,
  random: Random,
): Candidate | undefined {
  return pick(
    candidates.filter(({ plate }) => !used.has(plate) && (plates === null || plates.has(plate))),
    random,
  );
}

// Yeni tur: 4 lezzet, 4 yer, 2 il biçimi, sırası karışık; yetmeyen türün yerini öteki türler doldurur.
// plates: gidilen iller; null: bütün Türkiye. Kapsamda QUIZ_MIN_PROVINCES'tan az il varsa undefined.
export function createRound(source: AtlasSource, plates: ReadonlySet<number> | null, random: Random): QuizRound | undefined {
  const pool = quizPool(source);
  const used = new Set<number>();
  const candidates: Candidate[] = [];
  const take = (kind: QuizKind, count: number) => {
    for (let i = 0; i < count; i += 1) {
      const candidate = drawCandidate(pool[kind], plates, used, random);
      if (!candidate) {
        return;
      }
      used.add(candidate.plate);
      candidates.push(candidate);
    }
  };
  QUOTAS.forEach(([kind, count]) => take(kind, count));
  FILL_ORDER.forEach((kind) => take(kind, QUIZ_LENGTH - candidates.length));
  if (candidates.length < QUIZ_LENGTH) {
    return undefined;
  }
  return {
    plates: plates === null ? null : new Set(plates),
    questions: shuffled(candidates, random).map((candidate) => toQuestion(candidate, random)),
  };
}

// "Bu soruyu geç": o sıradaki sorunun yerine başka türden bir soru koyar; ötekiler aynı nesnelerdir. Geçilen sorunun
// ili yeniden kullanılabilir. Uygun kayıt yoksa (atlasın bugünkü içeriğinde olmaz) ya da sıra yanlışsa aynı tur döner.
export function skipQuestion(source: AtlasSource, round: QuizRound, index: number, random: Random): QuizRound {
  const skipped = round.questions[index];
  if (!skipped) {
    return round;
  }
  const pool = quizPool(source);
  const used = new Set(round.questions.filter((question) => question !== skipped).map(({ plate }) => plate));
  const kinds = QUOTAS.map(([kind]) => kind).filter((kind) => kind !== skipped.type);
  for (const kind of shuffled(kinds, random)) {
    const candidate = drawCandidate(pool[kind], round.plates, used, random);
    if (candidate) {
      const question = toQuestion(candidate, random);
      return { ...round, questions: round.questions.map((other) => (other === skipped ? question : other)) };
    }
  }
  return round;
}
