// Rozetler: kayıt sayfasında öncelik etiketinin yanında, il sayfasında kapak cümlesinin altında. Örnek atlasla denenir;
// atlas modülü, her testin kendi ilini koyduğu bir nesneyle taklit edilir.
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import contentGuide from '../../docs/ICERIK.md?raw';
import { Tag } from '../components/Tag';
import {
  PROVINCE_BADGES,
  RECORD_BADGES,
  type AtlasFile,
  type AtlasFood,
  type AtlasPlace,
  type AtlasVenue,
  type ProvinceBadge,
  type RecordBadge,
} from '../data/atlas/types';
import { provinces, type Province } from '../data/provinces';
import type { RecordType } from '../lib/route';
import { strings } from '../strings';
import {
  ancestor,
  classesOf,
  descendants,
  headingProblems,
  nameProblems,
  parseMarkup,
  textOf,
  textProblems,
  touchProblems,
  type Element,
} from './a11yRules.testHelper';
import { ProvinceScreen } from './ProvinceScreen';
import { RecordScreen } from './RecordScreen';

const store = vi.hoisted(() => ({ files: {} as Record<number, unknown> }));
vi.mock('../data/atlas/index.ts', () => ({ atlasByPlate: store.files, atlasFilesByPath: {} }));

const elazig = provinces[22] as Province;
const BASE = { sources: ['Kaynak A', 'Kaynak B'], verifiedOn: '2026-12-01' };
const PLACE: AtlasPlace = { ...BASE, id: '23-yer', name: 'Örnek Yer', district: 'Merkez', kind: 'kale', lat: 38.7, lon: 39.2, why: 'Yerin notu.' };
const FOOD: AtlasFood = { ...BASE, id: '23-lezzet', name: 'Örnek Lezzet', category: 'yemek', registered: false, registrationType: null, description: 'Lezzetin notu.' };
const VENUE: AtlasVenue = { ...BASE, id: '23-mekan', name: 'Örnek Mekân', district: 'Merkez', address: 'Örnek Cadde No:1', lat: 38.6, lon: 39.2, foods: [FOOD.id], why: 'Mekânın notu.' };

type Patch = Partial<Pick<AtlasPlace, 'badges' | 'priority' | 'status' | 'hook'>>;
const { badges: recordNames, priorities, statuses } = strings.record;
const { badges: provinceNames } = strings.province;

function setAtlas(patch: Partial<AtlasFile>) {
  store.files[23] = {
    schemaVersion: 2,
    province: 23,
    updatedOn: '2026-12-22',
    contentLevel: 1,
    places: [PLACE],
    foods: [FOOD],
    venues: [VENUE],
    ...patch,
  } satisfies AtlasFile;
}

// Aynı alanlar hangi türe yazılırsa yazılsın, o kaydın sayfası.
function renderRecord(type: RecordType, patch: Patch = {}): string {
  setAtlas({ places: [{ ...PLACE, ...patch }], foods: [{ ...FOOD, ...patch }], venues: [{ ...VENUE, ...patch }] });
  return renderToStaticMarkup(<RecordScreen province={elazig} type={type} id={`23-${type}`} />);
}

function renderProvince(patch: Partial<AtlasFile> = {}): string {
  setAtlas(patch);
  return renderToStaticMarkup(<ProvinceScreen province={elazig} section="gezilecek" />);
}

const tagMarkup = (text: string) => renderToStaticMarkup(<Tag>{text}</Tag>);
// Yazısı tam olarak verilen ve ekran okuyucudan gizlenmemiş yaprak öğeler.
const spoken = (root: Element, text: string) =>
  descendants(root).filter(
    (item) =>
      item.children.length === 1 &&
      item.children[0] === text &&
      item.attrs['aria-hidden'] !== 'true' &&
      ancestor(item, ({ attrs }) => attrs['aria-hidden'] === 'true' || attrs.hidden !== undefined) === null,
  );
const headerOf = (root: Element) => descendants(root).find(({ tag }) => tag === 'header') as Element;
// Parçaların başlıktaki sırası; olmayan parça -1.
const order = (root: Element, parts: string[]) => parts.map((part) => textOf(headerOf(root)).indexOf(part));
const isAscending = (positions: number[]) => positions[0] >= 0 && positions.every((position, index) => index === 0 || position > positions[index - 1]);
const problems = (root: Element) => [touchProblems(root), nameProblems(root), headingProblems(root), textProblems(root)];

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(2026, 11, 22, 12));
});

afterEach(() => {
  vi.useRealTimers();
  delete store.files[23];
});

describe('rozetlerin adları', () => {
  // İçerik kurallarındaki satır: | `badges` (kayıt) | `jeopark` | Jeopark alanında |
  const written = (scope: string) =>
    Object.fromEntries([...contentGuide.matchAll(new RegExp(`^\\| \`badges\` \\(${scope}\\) \\| \`([^\`]+)\` \\| (.+?) \\|$`, 'gm'))].map(([, badge, name]) => [badge, name]));

  it('içerik kurallarında yazan adlardır', () => {
    expect(Object.keys(recordNames)).toEqual([...RECORD_BADGES]);
    expect(written('kayıt')).toEqual(recordNames);
    expect(Object.keys(provinceNames)).toEqual([...PROVINCE_BADGES]);
    expect(written('il')).toEqual(provinceNames);
  });
});

describe('kayıt sayfasında', () => {
  it.each((['yer', 'lezzet', 'mekan'] as const).flatMap((type) => RECORD_BADGES.map((badge) => [type, badge] as const)))(
    '%s, %s: etiket bir kez yazar ve ekran okuyucudan gizli değildir',
    (type, badge) => {
      const root = parseMarkup(renderRecord(type, { badges: [badge] }));
      expect(spoken(root, recordNames[badge])).toHaveLength(1);
    },
  );

  it('sırası: ek bilgi, öncelik, rozetler (verideki sırayla), durum, kanca', () => {
    const badges: RecordBadge[] = ['turizm-koyu', 'jeopark'];
    const root = parseMarkup(renderRecord('yer', { badges, priority: 'mutlaka', status: 'gecici-kapali', hook: 'Kanca cümlesi.' }));
    const parts = ['Kale · Merkez', priorities.mutlaka, recordNames['turizm-koyu'], recordNames.jeopark, statuses['gecici-kapali']];
    expect(isAscending(order(root, parts))).toBe(true);
    // Öncelik etiketiyle aynı satırdadır.
    const [priority] = spoken(root, priorities.mutlaka);
    for (const badge of badges) {
      expect(spoken(root, recordNames[badge])[0].parent).toBe(priority.parent);
    }
    expect(spoken(root, statuses['gecici-kapali'])[0].parent).not.toBe(priority.parent);
  });

  it('önceliği olmayan kayıtta da ek bilgi satırındadır', () => {
    const root = parseMarkup(renderRecord('lezzet', { badges: ['ab-tescil'] }));
    expect(isAscending(order(root, ['Örnek Lezzet', 'Yemek', recordNames['ab-tescil']]))).toBe(true);
  });

  it('rozeti olmayan kayıtta hiçbir şey değişmez: rozetli sayfa, etiketi çıkınca rozetsizin aynısıdır', () => {
    for (const type of ['yer', 'lezzet', 'mekan'] as const) {
      for (const patch of [{}, { priority: 'mutlaka', status: 'kapandi' }] satisfies Patch[]) {
        const plain = renderRecord(type, patch);
        for (const name of Object.values(recordNames)) {
          expect(plain, name).not.toContain(name.replaceAll("'", '&#x27;'));
        }
        const badged = renderRecord(type, { ...patch, badges: ['jeopark'] });
        expect(badged).not.toBe(plain);
        expect(badged.replace(tagMarkup(recordNames.jeopark), '')).toBe(plain);
      }
    }
  });
});

describe('il sayfasında', () => {
  const [CITY, PARK] = [provinceNames['gastronomi-sehri'], provinceNames.jeopark];
  const badges: ProvinceBadge[] = ['gastronomi-sehri', 'jeopark'];

  it('kapak cümlesinin altında, ilerlemenin üstündedir; ekran okuyucudan gizli değildir', () => {
    const root = parseMarkup(renderProvince({ tagline: 'Kapak cümlesi.', badges }));
    expect(isAscending(order(root, ['Elazığ', 'Kapak cümlesi.', CITY, PARK, 'Gezilen ']))).toBe(true);
    for (const name of [CITY, PARK]) {
      expect(spoken(root, name)).toHaveLength(1);
    }
  });

  it('kapak cümlesi yoksa adın altındadır', () => {
    const root = parseMarkup(renderProvince({ badges: ['jeopark'] }));
    expect(isAscending(order(root, ['Elazığ', PARK, 'Gezilen ']))).toBe(true);
    expect(textOf(headerOf(root))).not.toContain(CITY);
  });

  it('rozeti olmayan ilde hiçbir şey değişmez: ne etiket ne boş satır çizilir', () => {
    for (const patch of [{}, { tagline: 'Kapak cümlesi.' }]) {
      const plain = renderProvince(patch);
      expect(plain).not.toContain(CITY);
      expect(plain).not.toContain(PARK);
      const badged = renderProvince({ ...patch, badges: ['jeopark'] });
      expect(badged).not.toBe(plain);
      const row = /<div [^>]*>(?=<span)/.exec(badged.slice(0, badged.indexOf(PARK)))?.[0] ?? '';
      expect(badged.replace(`${row}${tagMarkup(PARK)}</div>`, '')).toBe(plain);
    }
  });

  it('kayıtların rozeti listede yazmaz', () => {
    setAtlas({ places: [{ ...PLACE, badges: [...RECORD_BADGES] }], foods: [{ ...FOOD, badges: [...RECORD_BADGES] }], venues: [{ ...VENUE, badges: [...RECORD_BADGES] }] });
    for (const section of ['gezilecek', 'lezzetler', 'mekanlar'] as const) {
      const text = textOf(parseMarkup(renderToStaticMarkup(<ProvinceScreen province={elazig} section={section} />)));
      expect(text).toContain('Örnek');
      expect(Object.values(recordNames).filter((name) => text.includes(name)), section).toEqual([]);
    }
  });
});

describe('dar ekran, büyük yazı ve renk', () => {
  const pages = () => [
    { root: parseMarkup(renderRecord('yer', { badges: [...RECORD_BADGES], priority: 'mutlaka', status: 'gecici-kapali' })), names: Object.values(recordNames) },
    { root: parseMarkup(renderProvince({ tagline: 'Kapak cümlesi.', badges: [...PROVINCE_BADGES] })), names: Object.values(provinceNames) },
  ];

  it('etiketler satıra bölünür: kapsayıcı alta geçirir, etiketin yazısı da bölünebilir; sabit yükseklik ve taşma yoktur', () => {
    for (const { root, names } of pages()) {
      expect(problems(root)).toEqual([[], [], [], []]);
      for (const name of names) {
        const [tag] = spoken(root, name);
        expect(classesOf(tag.parent as Element), name).toEqual(expect.arrayContaining(['flex', 'flex-wrap']));
        // Etiket kapsayıcıdan geniş kalamaz ve hiçbir üst öğe satır kırmayı kapatmaz.
        for (let item: Element | null = tag; item; item = item.parent) {
          expect(classesOf(item).filter((className) => /^(?:whitespace-nowrap|text-nowrap|truncate|shrink-0|flex-nowrap|min-w-(?!0$).*|w-max)$/.test(className)), name).toEqual([]);
        }
      }
    }
  });

  it('öteki etiketlerin rengini taşır: çerçeve ayırıcı çizgi, yazı mürekkep', () => {
    for (const { root, names } of pages()) {
      for (const name of names) {
        const classes = classesOf(spoken(root, name)[0]);
        expect(classes).toEqual(expect.arrayContaining(['border-divider', 'text-ink', 'text-label']));
        expect(classes.filter((className) => /^(?:bg|text|border)-/.test(className)).sort()).toEqual(['border-divider', 'text-ink', 'text-label']);
      }
    }
  });
});
