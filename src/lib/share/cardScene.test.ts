// Paylaşım kartının sahnesi: hangi yazıların girdiği, başlığın ve sayıların boyu, gezi haritası ve damgalar.
import { describe, expect, it } from 'vitest';
import { RECORD_COUNT } from '../../data/atlas/atlasCount.testHelper';
import { atlasByPlate } from '../../data/atlas/index.ts';
import { atlasFor } from '../../data/atlas/merged';
import { parseRings, ringsContain, type Point } from '../../data/provinceGeometry';
import { provinces } from '../../data/provinces';
import { turkeyMap } from '../../data/turkeyMap';
import type { Journal, Trip } from '../journal/model';
import { SAMPLE_JOURNAL, SAMPLE_TRIP_IDS, SAMPLE_TRIP_JOURNAL, fullJournal, journalWith, recordKeys } from '../journal/sampleJournal.testHelper';
import { randomOf } from '../journal/tripJournals.testHelper';
import { stampDrawing } from '../stampGeometry';
import { measureText, shapesOf, textsOf, type TextShape } from './card.testHelper';
import { cardContent, cardSpoken, type CardContent, type CardRequest } from './cardContent';
import { cardScene, type CardScene, type MeasureText } from './cardScene';

const LEFT = 72;
const RIGHT = 1008;
const FRAME = { x: 72, y: 290, width: 936, height: 452 };
const SIGNATURE = 'Türkiye Atlası';
const REQUESTS: Record<string, CardRequest> = {
  Haritam: { kind: 'map' },
  Yılım: { kind: 'year', year: 2026 },
  Gezim: { kind: 'trip', id: SAMPLE_TRIP_IDS.karadeniz },
};
const contentOf = (request: CardRequest, journal: Journal = SAMPLE_TRIP_JOURNAL): CardContent => {
  const content = cardContent(request, journal, atlasFor(journal), atlasByPlate);
  if (!content) {
    throw new Error('Kart üretilemedi');
  }
  return content;
};
const sceneOf = (request: CardRequest, journal?: Journal) => cardScene(contentOf(request, journal), measureText);
// Elle kurulmuş içerik: yalnızca sınanan alanlar verilir.
const drawn = (content: Partial<CardContent>, measure: MeasureText = measureText) =>
  cardScene({ kind: 'map', kicker: 'GEZİM', title: 'Gezi', note: 'Boyalı iller: gittiklerim.', stats: [{ value: 1, label: 'il' }], stamps: [], provinces: [23], ...content }, measure);
const tripTo = (...plates: number[]) => drawn({ kind: 'trip', provinces: plates });
const nameOf = (plate: number) => provinces[plate - 1].name;

describe('kartın yazıları', () => {
  it('örnek kartlarda yalnızca etiket, başlık, açıklama, sayılar ve imza vardır; gezide illerin adı da', () => {
    expect(textsOf(sceneOf(REQUESTS.Haritam))).toEqual([
      "81 İLİN 15'İ", 'Haritam', 'Boyalı iller: gittiklerim.', '15', 'il', '65', 'yer', '44', 'lezzet', '4', 'mekân', '6', 'damga', SIGNATURE,
    ]);
    expect(textsOf(sceneOf(REQUESTS.Yılım))).toEqual([
      'YILIM', '2026', "Boyalı iller: 2026'da gittiklerim.", '10', 'il', '8', 'yeni il', '37', 'yer', '25', 'lezzet', '4', 'damga', SIGNATURE,
    ]);
    expect(textsOf(sceneOf(REQUESTS.Gezim))).toEqual([
      'GEZİM', 'Karadeniz 2026', 'Artvin', 'Rize', 'Trabzon', 'Boyalı iller: bu gezide gittiklerim.', '3', 'gün', '3', 'il', '11', 'yer', '7', 'lezzet', SIGNATURE,
    ]);
  });

  // Defterin bütün alanları dolu; kullanıcının yazdığı her metin MARK taşır.
  const MARK = 'GİZLİ';
  const TRIP_ID = 'gmja3k2x7';
  const [placeKey, otherKey] = recordKeys(61, 'yer');
  const [foodKey] = recordKeys(61, 'lezzet');
  const [venueKey] = recordKeys(23, 'mekan');
  const OWN_KEY = 'yer:kmja3kb12';
  const visit = (date: string, index: number) => ({
    date, rating: 4, with: `${MARK} kiminle ${index}`, where: { text: `${MARK} nerede ${index}` }, note: `${MARK} not ${index}`, trip: TRIP_ID,
  }) as const;
  const marked: Journal = {
    ...journalWith({ [placeKey]: [visit('2026-07-13', 1), visit('2026-07-14', 2)], [foodKey]: [visit('2026-07-13', 3)], [venueKey]: [visit('2026-07-15', 4)], [OWN_KEY]: [visit('2026-07-15', 5)] }),
    stamp: { places: 3, foods: 1 },
    goals: { 2026: { provinces: 77, places: 377, foods: 277 } },
    trips: { [TRIP_ID]: { name: 'Yaz gezisi', start: '2026-07-12', end: '2026-07-16', note: `${MARK} gezi notu`, route: { stops: [placeKey, otherKey] } } },
    lists: { lmja3k2x7: { name: `${MARK} liste`, color: 'navy', items: [placeKey, foodKey] } },
    own: { [OWN_KEY]: { name: `${MARK} evim`, province: 42, district: `${MARK} ilçe`, kind: 'doga', lat: 37.87654, lon: 32.48765, note: `${MARK} anahtar komşuda` } },
    rankings: { 'liste:lmja3k2x7': [placeKey, foodKey] },
    closed: [venueKey],
  };
  // Sahnedeki bütün metinler; çizim yolları dışında.
  const stringsIn = (value: unknown): string[] =>
    typeof value === 'string'
      ? [value]
      : typeof value === 'object' && value !== null
        ? Object.entries(value).flatMap(([key, item]) => (key === 'd' || key === 'transform' ? [] : stringsIn(item)))
        : [];

  it.each([
    ['Haritam', { kind: 'map' }, ["81 İLİN 3'Ü", 'Haritam', 'Boyalı iller: gittiklerim.', 'mekân']],
    ['Yılım', { kind: 'year', year: 2026 }, ['YILIM', '2026', "Boyalı iller: 2026'da gittiklerim.", 'yeni il']],
    ['Gezim', { kind: 'trip', id: TRIP_ID }, ['GEZİM', 'Yaz gezisi', 'Boyalı iller: bu gezide gittiklerim.', 'gün', 'mekân', 'Trabzon', 'Elazığ', 'Konya']],
  ] as const)('%s: her alanı dolu defterden kayıt adı, not, “kiminle”, gün ve konum girmez', (_name, request, allowed) => {
    const content = contentOf(request, marked);
    const scene = cardScene(content, measureText);
    const extra = textsOf(scene).filter((text) => ![...allowed, 'il', 'yer', 'lezzet', SIGNATURE].includes(text));
    // Kalanlar yalnızca sayılardır: günler, puanlar, hedefler ve koordinatlar değil.
    expect(extra.filter((text) => !/^[1-5]$/.test(text))).toEqual([]);
    const everything = [...stringsIn(scene), ...stringsIn(content), cardSpoken(content)].join('\n');
    expect(everything).toContain(content.title);
    for (const secret of [MARK, 'evim', '37.8', '37,8', '32.4', '32,4', '2026-07', '.07.2026', ...['77', '377', '277'], placeKey, OWN_KEY, TRIP_ID]) {
      expect(everything, secret).not.toContain(secret);
    }
    for (const records of [atlasByPlate[61].places, atlasByPlate[61].foods, atlasByPlate[23].venues]) {
      expect(records.filter(({ name }) => everything.includes(name)).map(({ name }) => name)).toEqual([]);
    }
  });
});

// Yazının solu ve sağı.
function extentOf({ text, font, size, x, align, spacing = 0 }: TextShape): [left: number, right: number] {
  const width = measureText(text, font, size) + spacing * text.length;
  const left = align === 'center' ? x - width / 2 : x;
  return [left, left + width];
}
const overflowing = (scene: CardScene) =>
  shapesOf(scene, 'text').filter((shape) => extentOf(shape)[0] < LEFT || extentOf(shape)[1] > RIGHT).map(({ text }) => text);

describe('kenar boşluğu', () => {
  it.each([
    'Ş',
    'İzmir ve Çeşme, güz tatili 26',
    'W'.repeat(30),
    'Van Gölü çevresi: Ahlat, Adilcevaz, Tatvan, Nemrut, Akdamar.',
    'M'.repeat(60),
    `${'İ'.repeat(29)} ${'Ğ'.repeat(30)}`,
    '🏔️'.repeat(20),
  ])('gezinin adı hiçbir boyda taşmaz: %s', (title) => {
    expect(overflowing(drawn({ kind: 'trip', title }))).toEqual([]);
  });

  it('81 ilin her birine yapılan gezide taşan yazı yoktur', () => {
    for (const { plate, name } of provinces) {
      expect(overflowing(drawn({ kind: 'trip', title: `${name} gezisi`, provinces: [plate] })), name).toEqual([]);
    }
  });

  it('81 il ve bütün atlas gidilmişken taşan yazı yoktur', () => {
    const journal = fullJournal((index) => [`2026-05-${10 + (index % 20)}`]);
    const content = contentOf(REQUESTS.Haritam, journal);
    expect(content.kicker).toBe("81 İLİN 81'İ");
    expect(content.stats.slice(1, 4).reduce((sum, { value }) => sum + value, 0)).toBe(RECORD_COUNT);
    expect(overflowing(cardScene(content, measureText))).toEqual([]);
    expect(overflowing(sceneOf(REQUESTS.Yılım, journal))).toEqual([]);
  });

  it('sayılar birbirine de değmez: beş sütunda dört hane varken hepsi birlikte küçülür', () => {
    const stats = (value: number) => ['il', 'yeni il', 'yer', 'lezzet', 'damga'].map((label) => ({ value, label }));
    for (const [value, size] of [[8, 92], [388, 92], [8888, 68]]) {
      const scene = drawn({ stats: stats(value) });
      expect(overflowing(scene)).toEqual([]);
      const numbers = shapesOf(scene, 'text').filter(({ text }) => text === String(value));
      expect(numbers.map((number) => number.size)).toEqual(Array(5).fill(size));
      numbers.slice(1).forEach((number, index) => expect(number.x - extentOf(numbers[index])[1]).toBeGreaterThanOrEqual(32));
    }
  });
});

describe('başlığın boyu', () => {
  // Her harf yazı boyunun yarısı kadardır: 72'de 26, 56'da 33 harf sığar.
  const half: MeasureText = (text, _font, size) => [...text].length * size * 0.5;
  const titleOf = (title: string) =>
    shapesOf(drawn({ title }, half), 'text').filter(({ y, font }) => font === 'serif' && y > 118 && y < 290).map(({ text, size, y }) => [text, size, y]);
  const letters = (count: number, letter = 'a') => letter.repeat(count);

  it.each([
    ['kısa ad en büyük boydadır', letters(16), [[letters(16), 112, 236]]],
    ['sığmayınca küçülür', letters(17), [[letters(17), 108, 236]]],
    ['tam sığan boy yeter', letters(18), [[letters(18), 104, 236]]],
    ['72 tek satırın en küçük boyudur', letters(26), [[letters(26), 72, 236]]],
    ["72'de de sığmıyorsa iki satırdır", `${letters(13)} ${letters(13)}`, [[letters(13), 56, 188], [letters(13), 56, 252]]],
    ['geniş satır en dar olacak yerden bölünür', 'aaaa bbbbbbbbbb cc dddddddddd', [['aaaa bbbbbbbbbb', 56, 188], ['cc dddddddddd', 56, 252]]],
    ['iki satıra tam sığan ad kesilmez', `${letters(33)} ${letters(33)}`, [[letters(33), 56, 188], [letters(33), 56, 252]]],
    ['ikinci satır taşarsa “…” ile biter', `${letters(33)} ${letters(34)}`, [[letters(33), 56, 188], [`${letters(32)}…`, 56, 252]]],
    ['“…”dan önce boşluk kalmaz', `${letters(33)} ${letters(31)} ${letters(2)}`, [[letters(33), 56, 188], [`${letters(31)}…`, 56, 252]]],
    ['satıra sığmayan tek sözcük harfinden bölünür', letters(60), [[letters(33), 56, 188], [letters(27), 56, 252]]],
    ["56'da tek satıra sığan sözcük bölünmez", letters(33), [[letters(33), 56, 252]]],
    ['emoji ortadan bölünmez', letters(40, '🏕'), [[letters(33, '🏕'), 56, 188], [letters(7, '🏕'), 56, 252]]],
  ])('%s', (_rule, title, expected) => {
    expect(titleOf(title)).toEqual(expected);
  });

  it('60 harflik adlar: sığan bütünüyle yazılır, sığmayan ikinci satırın sonunda kesilir', () => {
    const linesOf = (title: string) => {
      expect(title).toHaveLength(60);
      return shapesOf(drawn({ kind: 'trip', title }), 'text').filter(({ size }) => size === 56).map(({ text }) => text);
    };
    expect(linesOf('İzmir ve Çeşme kıyılarında iki aile birlikte ilk yaz tatilim')).toEqual([
      'İzmir ve Çeşme kıyılarında',
      'iki aile birlikte ilk yaz tatilim',
    ]);
    expect(linesOf('Doğu Karadeniz yaylaları ve Batum sınırına uzanan yaz gezisi')).toEqual([
      'Doğu Karadeniz yaylaları ve',
      'Batum sınırına uzanan yaz gezisi',
    ]);
    expect(linesOf('Üniversite arkadaşlarımla Kapadokya ve Kayseri hafta sonları')).toEqual([
      'Üniversite arkadaşlarımla',
      'Kapadokya ve Kayseri hafta son…',
    ]);
  });
});

// Boyalı ya da boyasız il yollarının plakaları.
const platesWith = (scene: CardScene, fill: 'accent' | 'paper-alt') =>
  shapesOf(scene, 'path').filter((path) => path.fill === fill).map(({ d }) => turkeyMap.provinces.find((item) => item.d === d)?.plate as number);
// Boyalı illerin kart birimindeki köşeleri.
const paintedPoints = (scene: CardScene): Point[] =>
  shapesOf(scene, 'path')
    .filter(({ fill }) => fill === 'accent')
    .flatMap(({ d, x, y, scale }) => parseRings(d).flat().map(([px, py]): Point => [x + px * scale, y + py * scale]));
const isInFrame = ([x, y]: Point) => x >= FRAME.x && x <= FRAME.x + FRAME.width && y >= FRAME.y && y <= FRAME.y + FRAME.height;
const namesIn = (scene: CardScene) => shapesOf(scene, 'text').filter(({ align }) => align === 'center');

describe('Türkiye haritası', () => {
  it.each(['Haritam', 'Yılım'])('%s: 81 il çizilir, yalnızca içeriğin illeri boyalıdır ve üstte çizilir; ad yoktur', (card) => {
    const scene = sceneOf(REQUESTS[card]);
    const { provinces: painted } = contentOf(REQUESTS[card]);
    expect(shapesOf(scene, 'path')).toHaveLength(81);
    expect(platesWith(scene, 'accent')).toEqual(painted);
    expect(shapesOf(scene, 'path').slice(-painted.length).every(({ fill, stroke }) => fill === 'accent' && stroke === 'paper')).toBe(true);
    expect(shapesOf(scene, 'path').slice(0, -painted.length).every(({ fill, stroke }) => fill === 'paper-alt' && stroke === 'outline')).toBe(true);
    expect(namesIn(scene)).toEqual([]);
    expect(paintedPoints(scene).every(isInFrame)).toBe(true);
  });
});

describe('gezi haritası', () => {
  it.each([
    ['üç illi', [61, 53, 8]],
    ['tek illi, en küçük', [77]],
    ['tek illi, en geniş', [42]],
    ['adası olan tek illi', [17]],
    ['iki ucu uzak', [22, 30]],
    ['yedi illi', [23, 24, 62, 12, 44, 49, 21]],
    ['bütün iller', provinces.map(({ plate }) => plate)],
  ])('%s gezide bütün iller pencerenin içindedir; pencereden taşan komşular kırpılır', (_name, plates) => {
    const scene = tripTo(...plates);
    expect(platesWith(scene, 'accent').sort((a, b) => a - b)).toEqual([...plates].sort((a, b) => a - b));
    expect(paintedPoints(scene).filter((point) => !isInFrame(point))).toEqual([]);
    expect(shapesOf(scene, 'path').every(({ clip }) => clip !== undefined)).toBe(true);
    expect(shapesOf(scene, 'path')[0].clip).toEqual(FRAME);
  });

  it('rastgele gezilerde de iller pencerededir, çevrelerinde yaklaşık yüzde 8 pay vardır', () => {
    const random = randomOf(17);
    for (let index = 0; index < 200; index += 1) {
      const plates = [...new Set(Array.from({ length: 1 + Math.floor(random() * 9) }, () => 1 + Math.floor(random() * 81)))];
      const points = paintedPoints(tripTo(...plates));
      const [xs, ys] = [points.map(([x]) => x), points.map(([, y]) => y)];
      const [width, height] = [Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys)];
      expect(points.every(isInFrame), String(plates)).toBe(true);
      expect(Math.max(width / FRAME.width, height / FRAME.height), String(plates)).toBeLessThanOrEqual(1 / 1.16 + 1e-9);
      expect(Math.min(...xs) - FRAME.x, String(plates)).toBeCloseTo(FRAME.x + FRAME.width - Math.max(...xs), 6);
    }
  });

  it('pencere en az 200 harita birimi gösterir: tek ildeki gezide komşular da görünür', () => {
    const yalova = tripTo(77);
    expect(shapesOf(yalova, 'path')[0].scale).toBeCloseTo(FRAME.width / 200, 6);
    expect(platesWith(yalova, 'paper-alt')).toEqual(expect.arrayContaining([16, 34, 41]));
    // Penceredeki hiçbir yeri olmayan il çizilmez.
    expect(platesWith(yalova, 'paper-alt')).not.toContain(30);
    for (const { plate } of provinces) {
      expect(FRAME.width / shapesOf(tripTo(plate), 'path')[0].scale, nameOf(plate)).toBeGreaterThanOrEqual(200 - 1e-9);
    }
  });

  it('il adı ilin içindedir, 36 ile 22 arasındadır; sığmayan ilde yazılmaz', () => {
    const sizes = provinces.map(({ plate, name }) => {
      const scene = tripTo(plate);
      const [found, ...rest] = namesIn(scene);
      expect(rest).toEqual([]);
      if (!found) {
        return 0;
      }
      expect(found).toMatchObject({ text: name, font: 'serif', color: 'on-accent' });
      // Adın kutusundaki noktaların hepsi ilin çiziminde.
      const { x, y, scale, d } = shapesOf(scene, 'path').find(({ fill }) => fill === 'accent') as { x: number; y: number; scale: number; d: string };
      const rings = parseRings(d);
      const [left, right] = extentOf(found);
      for (let column = 0; column <= 20; column += 1) {
        for (const height of [0.66, 0.33, 0]) {
          const point: Point = [(left + ((right - left) * column) / 20 - x) / scale, (found.y - height * found.size - y) / scale];
          expect(ringsContain(rings, point), `${name}, ${column}`).toBe(true);
        }
      }
      return found.size;
    });
    const written = sizes.filter((size) => size > 0);
    expect(Math.max(...written)).toBe(36);
    expect(Math.min(...written)).toBe(22);
    expect(written.length).toBeGreaterThan(65);
    expect(sizes[77 - 1], 'Yalova').toBe(0);
    expect(sizes[23 - 1], 'Elazığ').toBe(36);
  });

  it('altı ilde adlar yazılır, yedi ilde hiçbiri yazılmaz', () => {
    expect(namesIn(tripTo(58, 60, 25, 65, 38, 42)).map(({ text }) => text)).toEqual(expect.arrayContaining(['Sivas', 'Konya', 'Van']));
    expect(namesIn(tripTo(58, 60, 25, 65, 38, 42, 6))).toEqual([]);
  });
});

describe('damgalar', () => {
  const dividers = (scene: CardScene) => shapesOf(scene, 'line').map(({ y }) => y);

  it('uygulamadaki küçük damganın çizimidir: aynı yol, halka ve eğim', () => {
    const plates = provinces.map(({ plate }) => plate);
    for (let from = 0; from < plates.length; from += 6) {
      const group = plates.slice(from, from + 6);
      const stamps = shapesOf(drawn({ stamps: group }), 'stamp');
      expect(stamps.map(({ drawing }) => drawing)).toEqual(group.map((plate) => stampDrawing(plate, 'small')));
      expect(stamps.map(({ drawing: { shape } }) => shape.d)).toEqual(group.map((plate) => turkeyMap.provinces[plate - 1].d));
      expect(new Set(stamps.map(({ scale, drawing }) => scale * drawing.rings[0].radius))).toEqual(new Set([64]));
    }
  });

  it('verilen sırayla, soldan sağa dizilir; altı damga iki kenarın arasını doldurur', () => {
    const stamps = shapesOf(sceneOf(REQUESTS.Haritam, SAMPLE_JOURNAL), 'stamp');
    expect(stamps.map(({ drawing }) => drawing)).toEqual([23, 21, 38, 50, 53, 27].map((plate) => stampDrawing(plate, 'small')));
    expect(stamps.map(({ x, y }) => [x, y])).toEqual([136, 297, 458, 619, 780, 941].map((x) => [x, 1132]));
  });

  it('altıdan çoksa en yeni altısıdır', () => {
    const stamps = shapesOf(drawn({ stamps: [1, 2, 3, 4, 5, 6, 7, 8] }), 'stamp');
    expect(stamps.map(({ drawing }) => drawing)).toEqual([3, 4, 5, 6, 7, 8].map((plate) => stampDrawing(plate, 'small')));
  });

  it('damga yoksa sıra ve üstündeki çizgi yoktur, imza yerinde kalır', () => {
    const [empty, full] = [drawn({ stamps: [] }), drawn({ stamps: [23] })];
    expect(dividers(full)).toEqual([836, 1030]);
    expect(dividers(empty)).toEqual([836]);
    expect(shapesOf(empty, 'stamp')).toEqual([]);
    const signature = (scene: CardScene) => shapesOf(scene, 'text').at(-1);
    expect(signature(empty)).toMatchObject({ text: SIGNATURE, x: 72, y: 1292, size: 30, color: 'accent' });
    expect(signature(empty)).toEqual(signature(full));
  });
});

describe('sahne', () => {
  it('1080 × 1350 birimdir; önce zemin, sonda alttaki şerit çizilir', () => {
    const scene = sceneOf(REQUESTS.Haritam);
    expect([scene.width, scene.height]).toEqual([1080, 1350]);
    expect(scene.shapes[0]).toEqual({ kind: 'rect', x: 0, y: 0, width: 1080, height: 1350, fill: 'paper' });
    expect(scene.shapes.at(-1)).toEqual({ kind: 'rect', x: 0, y: 1336, width: 1080, height: 14, fill: 'accent' });
  });

  it('eksik değer yazmaz: tarihsiz gezide de sahnede undefined, null ve NaN yoktur', () => {
    const trips: Record<string, Trip> = { gmja3k2x7: { name: 'Eski gezi' } };
    const journal = journalWith({ [recordKeys(61, 'yer')[0]]: [{ trip: 'gmja3k2x7' }] }, { trips });
    for (const scene of [sceneOf({ kind: 'trip', id: 'gmja3k2x7' }, journal), ...Object.values(REQUESTS).map((request) => sceneOf(request))]) {
      expect(textsOf(scene).join(' ')).not.toMatch(/undefined|null|NaN/);
      // JSON'da NaN ve Infinity null olur.
      expect(JSON.stringify({ ...scene, shapes: scene.shapes.filter(({ kind }) => kind !== 'stamp') })).not.toContain('null');
    }
  });

  it('büyük defterde takılmaz', () => {
    // Sınır yalnızca üstel yavaşlamayı yakalar; yüklü makinede de geçsin diye geniştir. Asıl ölçüm depo dışındadır.
    const trips = { gmja3k2x7: { name: 'Büyük gezi', start: '2026-01-01', end: '2026-12-31' } };
    const full = fullJournal((index) => [undefined, `2025-06-${10 + (index % 20)}`, `2026-07-${10 + (index % 20)}`], { trips });
    const times = Array.from({ length: 5 }, () => {
      const journal: Journal = { ...full };
      const start = performance.now();
      for (const request of [REQUESTS.Haritam, REQUESTS.Yılım, { kind: 'trip', id: 'gmja3k2x7' } as const]) {
        sceneOf(request, journal);
      }
      return performance.now() - start;
    });
    expect(Math.min(...times)).toBeLessThan(1000);
  });
});
