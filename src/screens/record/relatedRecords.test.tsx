// "YAKINDAKİ KAYITLAR" bölümü uydurma atlasla: kimde çizilir, neyi çizer, sayfanın neresindedir.
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { AtlasFile, AtlasFood, AtlasPlace, AtlasVenue } from '../../data/atlas/types';
import { provinces } from '../../data/provinces';
import type { RecordType } from '../../lib/route';
import { descendants, parseMarkup, textOf } from '../a11yRules.testHelper';
import { RecordScreen } from '../RecordScreen';

const atlas = vi.hoisted(() => ({ files: {} as Record<number, unknown> }));
vi.mock('../../data/atlas/index.ts', () => ({ atlasByPlate: atlas.files, atlasFilesByPath: {} }));

const BASE = { sources: ['Kaynak A'], verifiedOn: '2026-12-01' };
const TITLE = 'YAKINDAKİ KAYITLAR';

const place = (id: string, lat: number, patch: Partial<AtlasPlace> = {}): AtlasPlace => ({
  ...BASE, id, name: `Yer ${id}`, district: 'Palu', kind: 'kale', lat, lon: 39, why: `${id} gerekçesi`, ...patch,
});
const venue = (id: string, lat: number | null, patch: Partial<AtlasVenue> = {}): AtlasVenue => ({
  ...BASE, id, name: `Mekân ${id}`, district: 'Palu', address: 'Adres', lat, lon: lat === null ? null : 39, foods: ['l'], why: `${id} gerekçesi`, ...patch,
});
const food: AtlasFood = {
  ...BASE, id: 'l', name: 'Lezzet', category: 'yemek', registered: false, registrationType: null, description: 'Not',
};

afterEach(() => {
  for (const plate of Object.keys(atlas.files)) {
    delete atlas.files[Number(plate)];
  }
});

function setAtlas(plate: number, places: AtlasPlace[], venues: AtlasVenue[] = []) {
  const file: AtlasFile = { schemaVersion: 2, province: plate, updatedOn: '2026-12-22', contentLevel: 1, places, foods: [food], venues };
  atlas.files[plate] = file;
}

function render(type: RecordType, id: string) {
  const root = parseMarkup(renderToStaticMarkup(<RecordScreen province={provinces[22]} type={type} id={id} />));
  const elements = descendants(root);
  const list = elements.find(({ attrs }) => attrs['aria-label'] === 'Yakındaki kayıtlar');
  return {
    text: textOf(root),
    hasTitle: elements.some(({ tag, children }) => tag === 'h2' && children[0] === TITLE),
    rows: list ? descendants(list).filter(({ tag }) => tag === 'li') : null,
    link: elements.find((element) => element.tag === 'a' && / ilçesinde \d+ kayıt daha$/.test(textOf(element))),
  };
}

describe('kimde var', () => {
  it('yerde ve koordinatı olan mekânda liste ve bağlantı', () => {
    setAtlas(23, [place('a', 39)], [venue('m', 39.01)]);
    for (const [type, id, neighbor] of [['yer', 'a', 'Mekân m'], ['mekan', 'm', 'Yer a']] as const) {
      const { hasTitle, rows, link } = render(type, id);
      expect(hasTitle).toBe(true);
      expect(rows).toHaveLength(1);
      expect(textOf(rows![0])).toContain(neighbor);
      expect(textOf(link!)).toBe('Palu ilçesinde 1 kayıt daha');
    }
  });

  it('koordinatsız mekânda başlık ve yalnızca bağlantı', () => {
    setAtlas(23, [place('a', 39)], [venue('m', null)]);
    const { hasTitle, rows, link } = render('mekan', 'm');
    expect([hasTitle, rows]).toEqual([true, null]);
    expect(link?.attrs.href).toBe('#/ara');
  });

  it('lezzette bölüm yok', () => {
    setAtlas(23, [place('a', 39)], [venue('m', 39.01)]);
    const { hasTitle, rows, link } = render('lezzet', 'l');
    expect([hasTitle, rows, link]).toEqual([false, null, undefined]);
  });

  it('25 km içinde kayıt yoksa liste yok; ilçede de başka kayıt yoksa bölüm yok', () => {
    setAtlas(23, [place('a', 39), place('uzak', 40)]);
    const far = render('yer', 'a');
    expect([far.hasTitle, far.rows]).toEqual([true, null]);
    expect(textOf(far.link!)).toBe('Palu ilçesinde 1 kayıt daha');

    setAtlas(23, [place('a', 39), place('uzak', 40, { district: 'Keban' })]);
    const alone = render('yer', 'a');
    expect([alone.hasTitle, alone.rows, alone.link]).toEqual([false, null, undefined]);
  });

  it('ilçede başka kayıt yoksa ya da değer tek ilçe adı değilse liste var, bağlantı yok', () => {
    const several = { district: 'Merkez / Palu' };
    for (const places of [[place('a', 39), place('b', 39.01, { district: 'Keban' })], [place('a', 39, several), place('b', 39.01, several)]]) {
      setAtlas(23, places);
      const { hasTitle, rows, link } = render('yer', 'a');
      expect([hasTitle, rows?.length, link]).toEqual([true, 1, undefined]);
    }
  });
});

describe('satır', () => {
  it('adlı simge, ad, "uzaklık · il · bölüm" ve daire; etiket ve gerekçe yok; başka ildeki kayda gider', () => {
    setAtlas(23, [place('a', 39)]);
    setAtlas(44, [place('b', 39.02, { priority: 'mutlaka' })]);
    const [row] = render('yer', 'a').rows!;
    const parts = descendants(row);
    expect(parts.find(({ tag }) => tag === 'svg')?.attrs['aria-label']).toBe('Kale');
    expect(textOf(row)).toBe('Yer b2,2 km · Malatya · Gezilecek');
    expect(parts.find(({ tag }) => tag === 'a')?.attrs.href).toBe('#/il/44/yer/b');
    expect(parts.filter(({ tag }) => tag === 'button')).toHaveLength(1);
  });
});

describe('yeri', () => {
  it('yerde Defter bölümünden, mekânda "Ne yenir" bölümünden sonra; Kaynaklar\'ın hemen üstünde', () => {
    setAtlas(23, [place('a', 39)], [venue('m', 39.01)]);
    for (const [type, id, before] of [['yer', 'a', 'Gittim'], ['mekan', 'm', 'Ne yenirLezzet']] as const) {
      const { text } = render(type, id);
      expect(text.indexOf(before)).toBeGreaterThan(-1);
      expect(text.indexOf(TITLE)).toBeGreaterThan(text.lastIndexOf(before));
      expect(text).toContain('Palu ilçesinde 1 kayıt dahaKAYNAKLAR');
    }
  });
});
