import { describe, expect, it } from 'vitest';
import { isStale } from '../../src/data/atlas/derive.ts';
import { readAtlasDir } from '../lib/atlas-dir.ts';
import { atlasRecords } from './records.ts';
import { firstToExpire, staleBy } from './shelf.testHelper.mjs';
import { nextStale, staleRecords } from './stale.ts';

const records = atlasRecords(readAtlasDir('src/data/atlas'));
const record = (type, verifiedOn, shelfMonths) => ({ key: `${type}:23-${verifiedOn}`, type, verifiedOn, shelfMonths });

describe('raf ömrü', () => {
  it('gerçek veride 24.12.2026da dolan yok, 01.07.2027de yalnızca mekânlar dolmuş; kayıtlar il dosyalarından hesaplananlardır', () => {
    expect(staleRecords(records, '2026-12-24')).toEqual([]);
    const stale = staleRecords(records, '2027-07-01');
    expect(stale.map(({ key }) => key).sort()).toEqual(staleBy('2027-07-01').map(({ key }) => key).sort());
    expect(new Set(stale.map(({ type }) => type))).toEqual(new Set(['mekan']));
  });

  it('uygulamadaki hesabın aynısıdır: mekân 6, müze ve ücretli yer 12, kalanı 24 ay', () => {
    const place = (id, extra) => ({ id: `23-${id}`, name: id, sources: [], verifiedOn: '2026-01-31', kind: 'kale', ...extra });
    const file = {
      province: 23,
      places: [place('kale'), place('muze', { kind: 'muze' }), place('ucretli', { fee: 'ucretli' })],
      foods: [place('corba')],
      venues: [place('lokanta')],
      buys: [place('hali')],
    };
    const list = atlasRecords([file]);
    expect(list.map(({ key, shelfMonths }) => [key, shelfMonths])).toEqual([
      ['yer:23-kale', 24],
      ['yer:23-muze', 12],
      ['yer:23-ucretli', 12],
      ['lezzet:23-corba', 24],
      ['mekan:23-lokanta', 6],
      ['alinir:23-hali', 24],
    ]);
    expect(list[0]).toMatchObject({ plate: 23, province: 'Elazığ' });
    for (const today of ['2026-07-31', '2026-08-01', '2027-02-01', '2028-02-01']) {
      const expected = list.filter(({ verifiedOn, shelfMonths }) => isStale(verifiedOn, shelfMonths, today));
      expect(staleRecords(list, today)).toEqual(expected);
    }
    expect(staleRecords(list, '2026-08-01').map(({ key }) => key)).toEqual(['mekan:23-lokanta']);
  });
});

describe('ilk dolacaklar', () => {
  it('gerçek veride ay, sayı ve türler il dosyalarından hesaplananlardır; ilk dolacaklar mekândır', () => {
    const next = nextStale(records, '2026-12-24');
    expect(next).toEqual(firstToExpire('2026-12-24'));
    expect(Object.keys(next.byType)).toEqual(['mekan']);
  });

  it('ay, kaydın dolu sayıldığı ilk gündedir: ayın son gününde dolan sonraki aya yazılır', () => {
    expect(nextStale([record('mekan', '2026-12-31', 6)], '2027-01-01')).toMatchObject({ month: '2027-07', count: 1 });
    expect(nextStale([record('mekan', '2026-12-29', 6)], '2027-01-01')).toMatchObject({ month: '2027-06', count: 1 });
  });

  it('dolmuş olanları saymaz; dolacak kalmadıysa null verir', () => {
    const list = [record('mekan', '2026-01-01', 6), record('yer', '2026-12-10', 24), record('lezzet', '2026-12-20', 24)];
    expect(nextStale(list, '2026-12-24')).toEqual({ month: '2028-12', count: 2, byType: { yer: 1, lezzet: 1 } });
    expect(nextStale(list.slice(0, 1), '2026-12-24')).toBeNull();
  });
});
