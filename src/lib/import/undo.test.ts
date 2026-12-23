// İçe almayı geri alırken hangi yerlerin silinebileceği: eklendiğinden beri dokunulmamış olanlar. Kullanılmış yer durur,
// elle silinmiş yer hiçbir sayıya girmez.
import { describe, expect, it } from 'vitest';
import {
  EMPTY_JOURNAL,
  addVisit,
  createList,
  createOwn,
  createOwnMany,
  createTrip,
  deleteOwn,
  deleteOwnMany,
  removeVisit,
  serializeJournal,
  setClosed,
  setListItem,
  setRanking,
  setWish,
  updateOwn,
  updateVisit,
  type Journal,
  type OwnEntry,
} from '../journal/model';
import { untouchedOwn } from './undo';

const TODAY = '2026-12-23';
const HARPUT = 'yer:23-harput-kalesi';
const ids = ['kmja3k100', 'kmja3k101', 'kmja3k102'];
const [A, B, V] = [`yer:${ids[0]}`, `yer:${ids[1]}`, `mekan:${ids[2]}`];
const added: OwnEntry[] = [A, B, V].map((key, index) => ({
  key,
  info: { name: `Yer ${index}`, province: 23, district: 'Sivrice', lat: 38.5, lon: 39.25 },
}));
const LIST = 'lmja3k9z0';
const TRIP = 'gmja3k2x1';

// Eklemeden önceki defter: eski kendi yeri her yerde kullanılmış.
const OLD = 'yer:kmja3kb12';
let base: Journal = createOwn(EMPTY_JOURNAL, OLD, { name: 'Eski', province: 23 });
base = createList(base, LIST, { name: 'Liste', color: 'teal', items: [OLD, HARPUT] });
base = createTrip(base, TRIP, { name: 'Gezi', route: { stops: [OLD, HARPUT] } });
base = addVisit(setRanking(setClosed(base, OLD, true), 'yer:diger', [OLD]), 'yer', OLD.slice(4), TODAY);
const journal = createOwnMany(base, added);

describe('geri alınabilecek yerler', () => {
  it('hiçbirine dokunulmadıysa hepsi silinebilir; silinince defter başlangıçtaki hâline döner', () => {
    const { removable, used } = untouchedOwn(added, journal, []);
    expect([removable, used]).toEqual([[A, B, V], []]);
    expect(serializeJournal(deleteOwnMany(journal, removable))).toBe(serializeJournal(base));
  });

  // Her kullanım tek başına yeri durdurur.
  const uses: Record<string, [key: string, use: (journal: Journal) => Journal]> = {
    'adı değişmiş': [A, (j) => updateOwn(j, A, { ...added[0].info, name: 'Bağ evi' })],
    'türü değişmiş': [A, (j) => updateOwn(j, A, { ...added[0].info, kind: 'doga' })],
    'not yazılmış': [A, (j) => updateOwn(j, A, { ...added[0].info, note: 'Not' })],
    'ilçesi silinmiş': [A, (j) => updateOwn(j, A, { ...added[0].info, district: undefined })],
    'ziyareti var': [A, (j) => addVisit(j, 'yer', ids[0], TODAY)],
    'isteği var': [A, (j) => setWish(j, 'yer', ids[0], true, TODAY)],
    'listede': [A, (j) => setListItem(j, LIST, A, true)],
    'gezi rotasında': [A, (j) => createTrip(j, 'gmja3k2x2', { name: 'Yeni', route: { stops: [HARPUT, A] } })],
    'sıralamada': [A, (j) => setRanking(j, 'yer:diger', [OLD, A])],
    'kapandı notu var': [A, (j) => setClosed(j, A, true)],
    'mekânın ziyareti var': [V, (j) => addVisit(j, 'mekan', ids[2], TODAY)],
    // Lezzeti nerede tattığın: mekân silinseydi ziyarette adı görünmezdi.
    'lezzetin tadıldığı mekân': [
      V,
      (j) => updateVisit(addVisit(j, 'lezzet', '23-harput-koftesi', TODAY), 'lezzet', '23-harput-koftesi', 0, { where: { venue: ids[2] } }, TODAY),
    ],
  };
  for (const [name, [key, use]] of Object.entries(uses)) {
    it(`${name}: yer durur, ötekiler silinebilir`, () => {
      const next = use(journal);
      expect(next).not.toBe(journal);
      const { removable, used } = untouchedOwn(added, next, []);
      expect(used).toEqual([key]);
      expect(removable).toEqual([A, B, V].filter((other) => other !== key));
      // Kullanılan yerin defterdeki izi silmeden sonra da durur.
      expect(deleteOwnMany(next, removable).own?.[key]).toBe(next.own?.[key]);
    });
  }

  it('Rotam’da durak olan yer durur; Rotam’daki başka duraklar etkilemez', () => {
    expect(untouchedOwn(added, journal, [HARPUT, B, OLD])).toEqual({ removable: [A, V], used: [B] });
    expect(untouchedOwn(added, journal, [HARPUT, OLD]).used).toEqual([]);
  });

  it('elle silinmiş yer hiçbir sayıya girmez, Rotam’da izi kalmış olsa da', () => {
    const next = deleteOwn(addVisit(journal, 'yer', ids[1], TODAY), A);
    expect(untouchedOwn(added, next, [A])).toEqual({ removable: [V], used: [B] });
    expect(untouchedOwn(added, base, [])).toEqual({ removable: [], used: [] });
  });

  it('geri çevrilen kullanım sayılmaz: silinen ziyaret, listeden çıkarma, eski hâline getirilen bilgi', () => {
    let next = removeVisit(addVisit(journal, 'yer', ids[0], TODAY), 'yer', ids[0], 0);
    next = setListItem(setListItem(next, LIST, B, true), LIST, B, false);
    next = updateOwn(updateOwn(next, V, { name: 'Fırın', province: 44 }), V, added[2].info);
    expect(untouchedOwn(added, next, []).used).toEqual([]);
  });

  it('aynı kimlikli öteki türün kullanılması yeri durdurmaz', () => {
    const twin = addVisit(journal, 'mekan', ids[0], TODAY);
    expect(untouchedOwn(added, twin, []).used).toEqual([]);
  });

  it('eklerken yazılmayan varsayılan tür değişiklik sayılmaz', () => {
    const entry: OwnEntry = { key: 'yer:kmja3k900', info: { name: ' Bağ ', province: 23, kind: 'diger' } };
    expect(untouchedOwn([entry], createOwnMany(base, [entry]), [])).toEqual({ removable: [entry.key], used: [] });
  });
});
