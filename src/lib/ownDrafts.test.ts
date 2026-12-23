// Kendi yerin taslakları: hedefiyle saklanır, yalnızca başlangıçtan farklı form taslaktır, geri yükleme hepsini siler.
import { describe, expect, it } from 'vitest';
import { NEW_PLACE, createOwnDraftStore } from './ownDrafts';
import { EMPTY_OWN_FORM } from './ownForm';

const [A, B] = ['yer:kmja3kb12', 'yer:kmja3kb13'];
const formOf = (name: string) => ({ ...EMPTY_OWN_FORM, name, province: 23 });

describe('kendi yerin taslakları', () => {
  it('taslak yalnızca kendi hedefindedir; ötekinin kaydı ona dokunmaz', () => {
    const store = createOwnDraftStore();
    store.edit(A, formOf('A'), { note: 'a' });
    store.edit(NEW_PLACE, EMPTY_OWN_FORM, { name: 'Yeni' });
    const draftOfA = store.getState().drafts[A];
    store.edit(B, formOf('B'), { note: 'b' });
    store.discard(B);
    expect(Object.keys(store.getState().drafts).sort()).toEqual([NEW_PLACE, A]);
    expect(store.getState().drafts[A]).toBe(draftOfA);
    expect(draftOfA).toMatchObject({ name: 'A', note: 'a' });
  });

  it('başlangıca dönen form taslak bırakmaz', () => {
    const store = createOwnDraftStore();
    store.edit(A, formOf('A'), { name: 'Ay' });
    expect(store.getState().drafts[A]).toBeDefined();
    store.edit(A, formOf('A'), { name: 'A' });
    expect(store.getState().drafts).toEqual({});
  });

  it('art arda gelen değişiklikler birikir', () => {
    const store = createOwnDraftStore();
    store.edit(NEW_PLACE, EMPTY_OWN_FORM, { name: 'Bağ' });
    store.edit(NEW_PLACE, EMPTY_OWN_FORM, { coordinates: '38.44512, 39.31240', accuracy: 12 });
    expect(store.getState().drafts[NEW_PLACE]).toMatchObject({ name: 'Bağ', province: 23, accuracy: 12 });
  });

  it('dolu değerlerle açılış yarım taslağı silmez; taslak bitince açılış değerleri de gider', () => {
    const store = createOwnDraftStore();
    store.edit(NEW_PLACE, EMPTY_OWN_FORM, { name: 'Yarım' });
    store.startNew({ name: 'Aranan', province: 44, type: 'mekan' });
    expect(store.getState().drafts[NEW_PLACE].name).toBe('Yarım');
    expect(store.getState().prefill).toEqual({ name: 'Aranan', province: 44, type: 'mekan' });
    store.edit(A, formOf('A'), { note: 'a' });
    store.discard(A);
    expect(store.getState().prefill.name).toBe('Aranan');
    store.discard(NEW_PLACE);
    expect(store.getState()).toEqual({ prefill: {}, drafts: {} });
  });

  it('geri yükleme bütün taslakları ve açılış değerlerini siler', () => {
    const store = createOwnDraftStore();
    store.edit(A, formOf('A'), { note: 'a' });
    store.edit(NEW_PLACE, EMPTY_OWN_FORM, { name: 'Yeni' });
    store.startNew({ name: 'Aranan' });
    store.clear();
    expect(store.getState()).toEqual({ prefill: {}, drafts: {} });
  });
});
