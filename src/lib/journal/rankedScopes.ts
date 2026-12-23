// Sıralama hesabı (saf): bir kapsamın (tür ya da liste) adayları, görünen sırası, sorulacak soru ve dosyaya yazılacak
// anahtarlar. Soruların kuralı ranking.ts'te, defteri değiştiren işlevler model.ts'tedir. Aday, kapsamda en az bir
// ziyareti olan kayıttır; ziyareti kalmayan ya da listeden çıkan kayıt dosyada dursa da sırada görünmez.
// Kaynak zorunludur: kendi yerlerin ancak birleşik dizin verilirse sıralanır.
import { RANKING_KINDS, type RankingKind } from '../route';
import { compareRecords, recordIndex, visitedRecords, type AtlasSource, type VisitedRecord } from './derived';
import { hasRanking, ownLists, type OwnList } from './lists';
import { MAX_RANKED, type Journal } from './model';
import { nextCandidate, startPlacement, type Placement } from './ranking';
import { listScope } from './sections';

export { listScope };

// Yeni soru sorulamamasının nedeni. mixed: listede gidilmiş kayıtlar birden çok türden; few: ikiden az aday var.
export type RankingObstacle = 'mixed' | 'few';

export interface Ranking {
  // Soruların sırasıyla: son puana göre çoktan aza, puansızlar sonda; eşitlerde ada göre.
  readonly candidates: readonly VisitedRecord[];
  // Sırada görünenler, iyiden kötüye.
  readonly ranked: readonly VisitedRecord[];
  readonly obstacle: RankingObstacle | null;
}

export type Question = Extract<Placement, { done: false }>;

export const kindScope = ({ kind, sub }: RankingKind): string => `${kind}:${sub}`;

// Kaydın türünün kapsamı; mekânın türü yoktur.
function scopeOf(found: VisitedRecord): string | undefined {
  switch (found.type) {
    case 'yer':
      return `yer:${found.record.kind}`;
    case 'lezzet':
      return `lezzet:${found.record.category}`;
    case 'mekan':
      return undefined;
  }
}

function obstacleOf(candidates: readonly VisitedRecord[]): RankingObstacle | null {
  if (candidates.some(({ type }) => type !== candidates[0].type)) {
    return 'mixed';
  }
  return candidates.length < 2 ? 'few' : null;
}

function listCandidates(journal: Journal, { items = [] }: OwnList, source: AtlasSource): VisitedRecord[] {
  const keys = new Set(items);
  return visitedRecords(journal, source).filter(({ key }) => keys.has(key));
}

function candidatesOf(journal: Journal, scope: string, source: AtlasSource): VisitedRecord[] {
  const list = ownLists(journal).find(({ id }) => listScope(id) === scope);
  return list
    ? listCandidates(journal, list, source)
    : visitedRecords(journal, source).filter((found) => scopeOf(found) === scope);
}

const storedKeys = ({ rankings = {} }: Journal, scope: string): readonly string[] =>
  Object.hasOwn(rankings, scope) ? rankings[scope] : [];

export function rankingOf(journal: Journal, scope: string, source: AtlasSource): Ranking {
  const candidates = candidatesOf(journal, scope, source).sort(
    (a, b) => (b.rating ?? 0) - (a.rating ?? 0) || compareRecords(a, b),
  );
  const byKey = new Map(candidates.map((record) => [record.key, record]));
  const ranked = storedKeys(journal, scope).flatMap((key) => byKey.get(key) ?? []);
  return { candidates, ranked, obstacle: obstacleOf(candidates) };
}

// setRanking'e verilecek anahtarlar: yeni sıra, sonunda eski sıranın kaynakta bulunmayan anahtarları (başka bir sürümün
// kaydı olabilir). Kaynakta bulunup artık görünmeyenler düşer.
export function rankingKeys(journal: Journal, scope: string, order: readonly string[], source: AtlasSource): string[] {
  const index = recordIndex(source);
  const unknown = storedKeys(journal, scope).filter((key) => !index.has(key));
  return [...order, ...unknown].slice(0, MAX_RANKED);
}

const keysOf = (records: readonly VisitedRecord[]): string[] => records.map(({ key }) => key);

// Şimdiki soru; sorulacak kayıt kalmadıysa ya da sorulamıyorsa null. Boş sıraya ilk aday sorusuz girer; ikinci kayıt
// yerleşince onunla birlikte yazılır. pending: yarıdaki kaydın yanıtları. Defter bu arada değiştiyse (geri al) kayıt
// baştan sorulur.
export function currentQuestion({ candidates, ranked, obstacle }: Ranking, pending: Question | null): Question | null {
  if (obstacle !== null) {
    return null;
  }
  const keys = keysOf(candidates);
  const order = ranked.length > 0 ? keysOf(ranked) : keys.slice(0, 1);
  if (
    pending &&
    keys.includes(pending.key) &&
    pending.ranked.length === order.length &&
    pending.ranked.every((key, index) => key === order[index])
  ) {
    return pending;
  }
  const key = nextCandidate(keys, order);
  const first = key === undefined ? undefined : startPlacement(order, key);
  return first && !first.done ? first : null;
}

export interface KindRanking {
  readonly kind: RankingKind;
  // Aday sayısı ve sıradaki kayıt sayısı.
  readonly count: number;
  readonly ranked: number;
}

// Sırası görünen türler (Listelerim'de "SIRALAMALARIN"); listenin sıralaması kendi satırındadır.
export function kindRankings(journal: Journal, source: AtlasSource): KindRanking[] {
  return RANKING_KINDS.filter((kind) => storedKeys(journal, kindScope(kind)).length > 0).flatMap((kind) => {
    const { candidates, ranked } = rankingOf(journal, kindScope(kind), source);
    return ranked.length > 0 ? [{ kind, count: candidates.length, ranked: ranked.length }] : [];
  });
}

// Listenin satırında "sıralı" yazsın mı: sırasında görünen kayıt var.
export function isListRanked(journal: Journal, id: string, source: AtlasSource): boolean {
  const scope = listScope(id);
  if (!hasRanking(journal, id)) {
    return false;
  }
  const visible = new Set(candidatesOf(journal, scope, source).map(({ key }) => key));
  return storedKeys(journal, scope).some((key) => visible.has(key));
}

export interface RankingChoices {
  // En az iki adayı olan türler.
  readonly kinds: readonly { readonly kind: RankingKind; readonly count: number }[];
  // Bütün kendi listelerin; obstacle varsa seçilemez.
  readonly lists: readonly { readonly list: OwnList; readonly count: number; readonly obstacle: RankingObstacle | null }[];
}

// "Yeni sıralama"da seçilebilecek kapsamlar.
export function rankingChoices(journal: Journal, source: AtlasSource): RankingChoices {
  const counts = new Map<string, number>();
  for (const found of visitedRecords(journal, source)) {
    const scope = scopeOf(found);
    if (scope !== undefined) {
      counts.set(scope, (counts.get(scope) ?? 0) + 1);
    }
  }
  return {
    kinds: RANKING_KINDS.map((kind) => ({ kind, count: counts.get(kindScope(kind)) ?? 0 })).filter(({ count }) => count >= 2),
    lists: ownLists(journal).map((list) => {
      const candidates = listCandidates(journal, list, source);
      return { list, count: candidates.length, obstacle: obstacleOf(candidates) };
    }),
  };
}

// Kaydın görünen sıradan çıkarılıp yerinin baştan sorulması: ilk soru; sırada başka kayıt yoksa null.
export function askAgain({ ranked }: Ranking, key: string): Question | null {
  const first = startPlacement(keysOf(ranked), key);
  return first.done ? null : first;
}
