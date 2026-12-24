// Sıralamanın hesabı ve defterdeki yeri: adaylar, görünen sıra, sorular, yazılan anahtarlar, kendi yerin ve yedek.
import { describe, expect, it } from 'vitest';
import { atlasByPlate } from '../../data/atlas/index.ts';
import type { AtlasPlace } from '../../data/atlas/types';
import { strings } from '../../strings';
import { backupText, parseBackup } from '../backup/backup';
import type { AtlasSource } from './derived';
import { deleteList, deleteRanking, removeVisit, setListItem, setRanking, addVisit, updateVisit, parseJournalFile, serializeJournal, type Journal, type Rating, type RecordList } from './model';
import { askAgain, currentQuestion, isListRanked, kindRankings, listScope, rankingChoices, rankingKeys, rankingOf } from './rankedScopes';
import { answerPlacement, maxComparisons, type RankingAnswer } from './ranking';
import { deepFreeze, journalWith } from './sampleJournal.testHelper';

const TODAY = '2026-12-23';
const ofKind = (kind: AtlasPlace['kind']) =>
  Object.values(atlasByPlate).flatMap(({ places }) => places.filter((place) => place.kind === kind).map(({ id }) => `yer:${id}`));
const CASTLES = ofKind('kale').slice(0, 8);
const [A, B, C, D] = CASTLES;
const [LAKE] = ofKind('gol');
// Atlasta “diğer” türünde yer yoktur: iki yerin türü örnek atlasta “diğer” yapılır.
const OTHERS = ofKind('gol').slice(1, 3);
const WITH_OTHERS: AtlasSource = Object.fromEntries(
  Object.entries(atlasByPlate).map(([plate, file]) => [
    plate,
    { ...file, places: file.places.map((place) => (OTHERS.includes(`yer:${place.id}`) ? { ...place, kind: 'diger' as const } : place)) },
  ]),
);
const DISHES = Object.values(atlasByPlate).flatMap(({ foods }) => foods.filter(({ category }) => category === 'yemek').map(({ id }) => `lezzet:${id}`));
const VENUES = Object.values(atlasByPlate).flatMap(({ venues }) => venues.map(({ id }) => `mekan:${id}`)).slice(0, 2);
const SCOPE = 'yer:kale';
const LIST = 'lmja3k9z0';
const LIST_SCOPE = listScope(LIST);
const UNKNOWN = 'yer:23-sonraki-surumde';

const visited = (keys: readonly string[], root: Partial<Journal> = {}) => journalWith(Object.fromEntries(keys.map((key) => [key, ['2026-05-01']])), root);
const listed = (items: readonly string[], extra: Partial<RecordList> = {}) => ({ [LIST]: { name: 'Kebaplarım', color: 'brown' as const, items, ...extra } });
const idOf = (key: string) => key.slice(key.indexOf(':') + 1);
const rankedKeys = (journal: Journal, scope = SCOPE, source: AtlasSource = atlasByPlate) => rankingOf(journal, scope, source).ranked.map(({ key }) => key);
const candidateKeys = (journal: Journal, scope = SCOPE, source: AtlasSource = atlasByPlate) => rankingOf(journal, scope, source).candidates.map(({ key }) => key);
const saved = (journal: Journal, order: readonly string[], scope = SCOPE, source: AtlasSource = atlasByPlate) =>
  setRanking(journal, scope, rankingKeys(journal, scope, order, source));

// Bütün soruları gizli gerçek sıraya göre yanıtlar; her yerleşen kayıttan sonra yazar.
function rankAll(start: Journal, truth: readonly string[], scope = SCOPE, source: AtlasSource = atlasByPlate): Journal {
  let journal = start;
  let question = currentQuestion(rankingOf(journal, scope, source), null);
  while (question) {
    const reply: RankingAnswer = truth.indexOf(question.key) < truth.indexOf(question.opponent) ? 'new' : 'old';
    const next = answerPlacement(question, reply);
    if (next.done) {
      expect(question.question).toBeLessThanOrEqual(maxComparisons(next.ranked.length - 1));
      journal = saved(journal, next.ranked, scope, source);
    }
    question = currentQuestion(rankingOf(journal, scope, source), next.done ? null : next);
  }
  return journal;
}

describe('adaylar', () => {
  it('yalnızca o türün gidilmiş kayıtları; son puana göre çoktan aza, puansız sonda, eşitte ada göre', () => {
    const rated = (rating: Rating, date = '2026-01-01') => ({ date, rating });
    const journal = journalWith({
      [A]: [{ date: '2026-03-01' }],
      [B]: [rated(3)],
      // Son puan geçerlidir: eski 5, yeni 4.
      [C]: [rated(5, '2025-01-01'), rated(4, '2026-01-01')],
      [D]: [undefined],
      [LAKE]: [rated(5)],
      [DISHES[0]]: [rated(5)],
    });
    const wished: Journal = { ...journal, entries: { ...journal.entries, [CASTLES[4]]: { wish: '2026-01-01' } } };
    const { candidates, obstacle } = rankingOf(wished, SCOPE, atlasByPlate);
    const unrated = candidates.slice(2);
    expect(candidates.slice(0, 2).map(({ key }) => key)).toEqual([C, B]);
    expect(unrated.map(({ key }) => key).sort()).toEqual([A, D].sort());
    expect(unrated.map(({ record }) => record.name)).toEqual(unrated.map(({ record }) => record.name).toSorted((a, b) => a.localeCompare(b, 'tr')));
    expect(obstacle).toBeNull();
  });

  it('iki adaydan azında ve karışık listede soru yoktur; nedeni belirtilir', () => {
    const one = visited([A]);
    expect(rankingOf(one, SCOPE, atlasByPlate).obstacle).toBe('few');
    expect(currentQuestion(rankingOf(one, SCOPE, atlasByPlate), null)).toBeNull();
    const mixed = visited([A, B, DISHES[0]], { lists: listed([A, B, DISHES[0]]) });
    expect(rankingOf(mixed, LIST_SCOPE, atlasByPlate).obstacle).toBe('mixed');
    expect(currentQuestion(rankingOf(mixed, LIST_SCOPE, atlasByPlate), null)).toBeNull();
  });

  it('listede yalnızca gidilmiş kayıtların türüne bakılır; mekânlar da sıralanır', () => {
    const lists = listed([A, B, DISHES[0]]);
    expect(rankingOf(visited([A, B], { lists }), LIST_SCOPE, atlasByPlate)).toMatchObject({ obstacle: null });
    expect(rankingOf(visited(VENUES, { lists: listed(VENUES) }), LIST_SCOPE, atlasByPlate).obstacle).toBeNull();
  });

  it('“Yeni sıralama”da “diğer” ve tek adaylı tür yoktur; listeler nedenleriyle gelir', () => {
    const journal = visited([A, B, LAKE, ...OTHERS, DISHES[0], DISHES[1], DISHES[2]], {
      lists: {
        lmja3k9z1: { name: 'Karışık', color: 'navy', items: [A, DISHES[0]] },
        lmja3k9z2: { name: 'Tek', color: 'navy', items: [A, C] },
        lmja3k9z3: { name: 'Boş', color: 'navy' },
        lmja3k9z4: { name: 'Tamam', color: 'navy', items: [A, B, C] },
      },
    });
    const { kinds, lists } = rankingChoices(journal, WITH_OTHERS);
    expect(kinds).toEqual([{ kind: { kind: 'yer', sub: 'kale' }, count: 2 }, { kind: { kind: 'lezzet', sub: 'yemek' }, count: 3 }]);
    expect(lists.map(({ list: { name }, count, obstacle }) => [name, count, obstacle])).toEqual([['Karışık', 2, 'mixed'], ['Tek', 1, 'few'], ['Boş', 0, 'few'], ['Tamam', 2, null]]);
  });
});

describe('sorular', () => {
  it('tutarlı yanıtlarla çıkan sıra gerçek sıradır; ilk kayıt sorusuz girer ve ikinciyle birlikte yazılır', () => {
    const truth = [CASTLES[3], CASTLES[0], CASTLES[6], CASTLES[1], CASTLES[7], CASTLES[5], CASTLES[2], CASTLES[4]];
    const start = deepFreeze(visited(CASTLES));
    const first = currentQuestion(rankingOf(start, SCOPE, atlasByPlate), null);
    expect(first).toMatchObject({ question: 1, maxQuestions: 1, ranked: candidateKeys(start).slice(0, 1), key: candidateKeys(start)[1] });
    const done = rankAll(start, truth);
    expect(done.rankings).toEqual({ [SCOPE]: truth });
    expect(currentQuestion(rankingOf(done, SCOPE, atlasByPlate), null)).toBeNull();
  });

  it('yarıda bırakılan kaydın yanıtı yoktur: aynı defterden sorular baştan başlar', () => {
    const journal = visited(CASTLES.slice(0, 4), { rankings: { [SCOPE]: [A, B, C] } });
    const ranking = rankingOf(journal, SCOPE, atlasByPlate);
    const first = currentQuestion(ranking, null);
    const next = first && answerPlacement(first, 'new');
    expect(next).toMatchObject({ done: false, question: 2, maxQuestions: 2 });
    expect(next && !next.done && currentQuestion(ranking, next)).toBe(next);
    expect(currentQuestion(rankingOf(journal, SCOPE, atlasByPlate), null)).toEqual(first);
  });

  it('soru sürerken sıradaki ya da sorulan kaydın ziyareti geri alınırsa eski yanıtlar kullanılmaz', () => {
    const journal = visited(CASTLES.slice(0, 5), { rankings: { [SCOPE]: [A, B, C] } });
    const first = currentQuestion(rankingOf(journal, SCOPE, atlasByPlate), null);
    const next = first && answerPlacement(first, 'new');
    if (!next || next.done) {
      throw new Error('İkinci soru bekleniyordu');
    }
    for (const gone of [B, next.key]) {
      const fresh = currentQuestion(rankingOf(removeVisit(journal, 'yer', idOf(gone), 0), SCOPE, atlasByPlate), next);
      expect(fresh?.question, gone).toBe(1);
      expect([fresh?.key, ...(fresh?.ranked ?? [])], gone).not.toContain(gone);
    }
  });

  it('“Yerini yeniden sor” yalnızca o kaydı çıkarır ve önce onu sorar', () => {
    // Sırada olmayan D ada ya da puana göre önde olsa da çıkarılan kayıt sorulur.
    const journal = visited(CASTLES.slice(0, 4), { rankings: { [SCOPE]: [A, B, C] } });
    const question = askAgain(rankingOf(journal, SCOPE, atlasByPlate), B);
    const without = saved(journal, [A, C]);
    expect(without.rankings).toEqual({ [SCOPE]: [A, C] });
    expect(question).toMatchObject({ key: B, ranked: [A, C], question: 1 });
    expect(currentQuestion(rankingOf(without, SCOPE, atlasByPlate), question)).toBe(question);
  });
});

describe('görünen sıra ve dosya', () => {
  const four = visited([A, B, C, D], { rankings: { [SCOPE]: [C, A, D, B], 'yer:gol': [LAKE] } });

  it('ziyareti silinen kayıt sırada görünmez, dosyada durur; araya başka değişiklik girse de ziyaret dönünce yerindedir', () => {
    const gone = removeVisit(four, 'yer', idOf(A), 0);
    expect(rankedKeys(gone)).toEqual([C, D, B]);
    expect(gone.rankings).toBe(four.rankings);
    const changed = setListItem(addVisit(gone, 'yer', idOf(LAKE), TODAY), LIST, A, true);
    expect(rankedKeys(addVisit(changed, 'yer', idOf(A), TODAY))).toEqual([C, A, D, B]);
  });

  it('sıralama yeniden yazılınca görünmeyen düşer, atlasta bulunmayan anahtar sonda kalır; öteki sıralama değişmez', () => {
    const withUnknown = setRanking(four, SCOPE, [UNKNOWN, C, A, D, B]);
    const gone = removeVisit(withUnknown, 'yer', idOf(A), 0);
    expect(rankedKeys(gone)).toEqual([C, D, B]);
    const next = saved(gone, [D, C, B]);
    expect(next.rankings).toEqual({ [SCOPE]: [D, C, B, UNKNOWN], 'yer:gol': [LAKE] });
    expect(next.rankings?.['yer:gol']).toBe(four.rankings?.['yer:gol']);
    expect(rankedKeys(addVisit(next, 'yer', idOf(A), TODAY))).toEqual([D, C, B]);
  });

  it('son kayıt çıkınca kapsam, son kapsam çıkınca alan silinir', () => {
    const one = saved(four, []);
    expect(one.rankings).toEqual({ 'yer:gol': [LAKE] });
    const none = deleteRanking(one, 'yer:gol');
    expect(Object.hasOwn(none, 'rankings')).toBe(false);
    expect(parseJournalFile(serializeJournal(none)).journal).toStrictEqual(none);
  });

  it('listeden çıkarılan kayıt sırada görünmez; liste silinince yalnızca onun sıralaması silinir', () => {
    const journal = visited([A, B, C], { lists: listed([A, B, C]), rankings: { [LIST_SCOPE]: [B, C, A], [SCOPE]: [A, B, C] } });
    expect(isListRanked(journal, LIST, atlasByPlate)).toBe(true);
    expect(isListRanked(visited([D], { lists: journal.lists, rankings: journal.rankings }), LIST, atlasByPlate)).toBe(false);
    expect(isListRanked(visited([A], { lists: journal.lists }), LIST, atlasByPlate)).toBe(false);
    const out = setListItem(journal, LIST, C, false);
    expect(rankedKeys(out, LIST_SCOPE)).toEqual([B, A]);
    expect(rankedKeys(out)).toEqual([A, B, C]);
    expect(deleteList(out, LIST).rankings).toEqual({ [SCOPE]: [A, B, C] });
  });

  it('puan değişince sıra, sıra değişince puan ve ziyaret değişmez', () => {
    const rated = updateVisit(four, 'yer', idOf(B), 0, { rating: 5 }, TODAY);
    expect(rated.rankings).toBe(four.rankings);
    expect(rankedKeys(rated)).toEqual([C, A, D, B]);
    expect(candidateKeys(rated)[0]).toBe(B);
    expect(saved(rated, [A, B, C, D]).entries).toBe(rated.entries);
  });

  it('SIRALAMALARIN: yalnızca sırası görünen türler; “diğer” ve listeler yoktur', () => {
    const journal = visited([A, B, C, DISHES[0], DISHES[1], ...OTHERS], {
      lists: listed([A, B]),
      rankings: { 'lezzet:yemek': [DISHES[1], DISHES[0]], [SCOPE]: [B, D, A], 'yer:gol': [LAKE], 'yer:diger': OTHERS, [LIST_SCOPE]: [A, B] },
    });
    expect(kindRankings(journal, WITH_OTHERS)).toEqual([
      { kind: { kind: 'yer', sub: 'kale' }, count: 3, ranked: 2 },
      { kind: { kind: 'lezzet', sub: 'yemek' }, count: 2, ranked: 2 },
    ]);
  });
});

describe('yazma kuralları', () => {
  const journal = visited([A, B], { lists: listed([A, B]) });

  it('geçersiz kapsam, geçersiz ya da yinelenen anahtar, olmayan liste ve değişmeyen sıra defteri aynen döndürür', () => {
    for (const [scope, keys] of [
      ['yer:yok', [A]],
      ['mekan:satis', [VENUES[0]]],
      ['kale', [A]],
      ['', [A]],
      ['liste:lmja3k9z9', [A]],
      [SCOPE, [A, A]],
      [SCOPE, ['alinir:x']],
      [SCOPE, ['kale']],
      [SCOPE, Array.from({ length: 1001 }, (_, index) => `yer:${index}`)],
      [SCOPE, []],
    ] as const) {
      expect(setRanking(journal, scope, keys), `${scope} ${keys.length}`).toBe(journal);
    }
    const ranked = setRanking(journal, LIST_SCOPE, [B, A]);
    expect(setRanking(ranked, LIST_SCOPE, [B, A])).toBe(ranked);
    expect(deleteRanking(ranked, SCOPE)).toBe(ranked);
    expect(parseJournalFile(serializeJournal(ranked)).journal).toStrictEqual(ranked);
  });

  it('100 sıralamada yenisi açılmaz, var olan değişir', () => {
    const rankings = Object.fromEntries(Array.from({ length: 100 }, (_, index) => [`liste:lmja3k${100 + index}`, [A, B]]));
    const full: Journal = { ...journal, rankings, lists: { lmja3k100: { name: 'Var', color: 'navy' } } };
    expect(setRanking(full, SCOPE, [A, B])).toBe(full);
    expect(setRanking(full, 'liste:lmja3k100', [B, A]).rankings?.['liste:lmja3k100']).toEqual([B, A]);
  });

  it('sıralama yedekle gidip gelir', () => {
    const ranked = setRanking(setRanking(journal, LIST_SCOPE, [B, A]), SCOPE, [A, B]);
    const parsed = parseBackup(backupText(ranked), TODAY);
    expect(parsed).toMatchObject({ ok: true });
    expect(JSON.stringify(parsed)).toContain(JSON.stringify({ [LIST_SCOPE]: [B, A], [SCOPE]: [A, B] }));
  });
});

describe('kendi yerin', () => {
  const OWN = 'yer:kmja3kb12';
  const own = { [OWN]: { name: 'Dedemin kalesi', province: 23, kind: 'kale' as const } };
  const place: AtlasPlace = { ...atlasByPlate[23].places[0], id: idOf(OWN), name: 'Dedemin kalesi', kind: 'kale' };
  // Atlasın üstüne kendi yerin konmuş kaynak.
  const source: AtlasSource = { ...atlasByPlate, 23: { ...atlasByPlate[23], places: [...atlasByPlate[23].places, place] } };
  const journal = visited([A, B, OWN], { own });

  it('kaynakta varsa türünün sıralamasına öteki kayıtlar gibi girer', () => {
    expect(candidateKeys(journal, SCOPE, source).sort()).toEqual([A, B, OWN].sort());
    expect(rankingChoices(journal, source).kinds).toEqual([{ kind: { kind: 'yer', sub: 'kale' }, count: 3 }]);
    expect(rankAll(journal, [B, OWN, A], SCOPE, source).rankings).toEqual({ [SCOPE]: [B, OWN, A] });
  });

  it('kaynakta olan ama ziyareti kalmayan kendi yerin yazarken düşer; kaynakta olmayan korunur', () => {
    const ranked: Journal = { ...journal, rankings: { [SCOPE]: [OWN, B, A] } };
    expect(saved(removeVisit(ranked, 'yer', idOf(OWN), 0), [A, B], SCOPE, source).rankings).toEqual({ [SCOPE]: [A, B] });
    expect(saved(ranked, [A, B]).rankings).toEqual({ [SCOPE]: [A, B, OWN] });
  });
});

describe('“8 kaydın 8’i sıralı”', () => {
  it('ek, sayının okunuşuna göre 0 – 278 için doğrudur', () => {
    // Okunuşun son sözcüğünden, koddaki tablolardan bağımsız: ünlüye göre ek, ünlüyle bitende "s".
    const ONES = ['', 'bir', 'iki', 'üç', 'dört', 'beş', 'altı', 'yedi', 'sekiz', 'dokuz'];
    const TENS = ['', 'on', 'yirmi', 'otuz', 'kırk', 'elli', 'altmış', 'yetmiş', 'seksen', 'doksan'];
    const lastWord = (value: number) => (value === 0 ? 'sıfır' : ONES[value % 10] || TENS[Math.floor(value / 10) % 10] || 'yüz');
    const HARMONY: Record<string, string> = { a: 'ı', ı: 'ı', e: 'i', i: 'i', o: 'u', u: 'u', ö: 'ü', ü: 'ü' };
    for (let value = 0; value <= 278; value += 1) {
      const word = lastWord(value);
      const vowel = HARMONY[[...word].filter((letter) => letter in HARMONY).at(-1) ?? ''];
      const suffix = (word.at(-1) ?? '') in HARMONY ? `s${vowel}` : vowel;
      expect(strings.ranking.progress(278, value)).toBe(`278 kaydın ${value}'${suffix} sıralı`);
    }
    expect(strings.ranking.progress(8, 8)).toBe("8 kaydın 8'i sıralı");
  });
});
