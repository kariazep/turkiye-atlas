import { describe, expect, it } from 'vitest';
import { atlasByPlate } from '../../data/atlas';
import { MIN_MARK_DISTANCE } from './constants';
import { provinceBaseBox, toMapItems, type LocatableRecord, type MapItem } from './items';
import { fitBox, frameFor, scaleBar, type Box, type Frame } from './view';
import {
  clearZoom, dropLostSelection,
  emptyZoom,
  layoutMap,
  syncZoom,
  tapMark,
  zoomOut,
  type MapLayout,
  type PlacedMark,
  type ZoomState,
} from './zoom';

// Atlas kayıtlarına bağlı beklentiler (Elazığ); içerik değişince yalnızca burası güncellenir.
const ELAZIG = {
  places: 27,
  // Gezilecek: taban, en büyük kümeye bir, iki, üç ve dört kez yaklaşınca işaretlerin üye sayıları.
  placeMarks: [[16, 6, 3, 1, 1], [14, 1, 1], [11, 1, 1, 1], [8, 2, 1], [2, 2, 1, 1, 1, 1]],
  // Mekânlar: taban ve bir yaklaşma.
  venueMarks: [[10], [4, 3, 2, 1]],
  scaleMeters: [50_000, 10_000],
};

type Section = 'places' | 'venues';
interface Scene {
  items: MapItem<LocatableRecord>[];
  baseBox: Box;
  frame: Frame;
}

function scene(plate: number, section: Section): Scene {
  const { items } = toMapItems<LocatableRecord>(atlasByPlate[plate][section], ({ id }) => id);
  const baseBox = provinceBaseBox(plate, items);
  return { items, baseBox, frame: frameFor(baseBox) };
}

// Üyeleri verilen harita noktaları olan küçük sahne (1 enlem derecesi yaklaşık 111 km).
function sceneOf(points: readonly [key: string, lat: number, lon: number][], baseBox: Box): Scene {
  const { items } = toMapItems<LocatableRecord>(
    points.map(([id, lat, lon]) => ({ id, name: id, lat, lon })),
    ({ id }) => id,
  );
  return { items, baseBox, frame: frameFor(baseBox) };
}

const draw = ({ items, baseBox, frame }: Scene, state: ZoomState) => layoutMap(items, state, baseBox, frame);
const sizes = (layout: MapLayout<LocatableRecord>) => layout.marks.map(({ members }) => members.length).sort((a, b) => b - a);
const keysOf = (items: readonly { key: string }[]) => items.map(({ key }) => key);
const largest = (layout: MapLayout<LocatableRecord>): PlacedMark<LocatableRecord> =>
  layout.marks.reduce((best, mark) => (mark.members.length > best.members.length ? mark : best));

const elazig = scene(23, 'places');
const start = emptyZoom('23 yer');

describe('yaklaşma', () => {
  it('Elazığ, Gezilecek: en büyük küme dört yaklaşmada çözülür; son düzeyde iki küme listelenir', () => {
    const base = draw(elazig, start);
    expect(sizes(base)).toEqual(ELAZIG.placeMarks[0]);
    expect(base.items).toHaveLength(ELAZIG.places);

    let state = start;
    let layout = base;
    ELAZIG.placeMarks.slice(1).forEach((expected, index) => {
      state = tapMark(state, largest(layout));
      layout = draw(elazig, state);
      expect(state.levels).toHaveLength(index + 1);
      expect(layout.items).toHaveLength(ELAZIG.placeMarks[index][0]);
      expect(sizes(layout)).toEqual(expected);
    });
    const clusters = layout.marks.filter(({ members }) => members.length > 1);
    expect(clusters.map(({ action }) => action)).toEqual(['list', 'list']);
  });

  it('görünüm kümenin üyelerinin kutusuna sığar ve yalnızca onları çizer', () => {
    const cluster = largest(draw(elazig, start));
    const state = tapMark(start, cluster);
    const layout = draw(elazig, state);
    const xs = cluster.members.map(({ x }) => x);
    const ys = cluster.members.map(({ y }) => y);
    const box = { minX: Math.min(...xs), minY: Math.min(...ys), maxX: Math.max(...xs), maxY: Math.max(...ys) };
    expect(layout.view).toEqual(fitBox(box, elazig.frame));
    expect(keysOf(layout.items).sort()).toEqual(keysOf(cluster.members).sort());
  });

  it('uzaklaş bir önceki görünümü, boşalt taban görünümü verir', () => {
    const first = tapMark(start, largest(draw(elazig, start)));
    const second = tapMark(first, largest(draw(elazig, first)));
    expect(draw(elazig, zoomOut(second))).toEqual(draw(elazig, first));
    expect(draw(elazig, clearZoom(second))).toEqual(draw(elazig, start));
    expect(zoomOut(start).levels).toEqual([]);
  });

  it('Elazığ, Mekânlar: tabanda tek küme, yaklaşınca 4 işaret', () => {
    const venues = scene(23, 'venues');
    const base = draw(venues, start);
    expect(sizes(base)).toEqual(ELAZIG.venueMarks[0]);
    expect(sizes(draw(venues, tapMark(start, base.marks[0])))).toEqual(ELAZIG.venueMarks[1]);
  });

  it('ölçek çubuğu: il görünümünde 50 km, Merkez kümesine yaklaşınca 10 km', () => {
    const base = draw(elazig, start);
    expect(scaleBar(base.view)?.meters).toBe(ELAZIG.scaleMeters[0]);
    expect(scaleBar(draw(elazig, tapMark(start, largest(base))).view)?.meters).toBe(ELAZIG.scaleMeters[1]);
  });
});

describe('listeleme', () => {
  const wide = provinceBaseBox(23, []);

  it('üyeleri 300 metreden yakın küme listelenir, yığın değişmez; yeniden dokununca liste kapanır', () => {
    // 0,0026 enlem derecesi yaklaşık 289 metre.
    const near = sceneOf([['b', 38.67, 39.22], ['a', 38.6726, 39.22]], wide);
    const [mark] = draw(near, start).marks;
    expect(mark.action).toBe('list');
    const listed = tapMark(start, mark);
    expect(listed.levels).toEqual([]);
    expect(listed.selection).toEqual({ type: 'list', keys: ['a', 'b'] });
    expect(tapMark(listed, mark).selection).toBeNull();
  });

  it('300 metreden geniş kümeye yaklaşılır', () => {
    // 0,0028 enlem derecesi yaklaşık 311 metre.
    const [mark] = draw(sceneOf([['a', 38.67, 39.22], ['b', 38.6728, 39.22]], wide), start).marks;
    expect(mark.action).toBe('zoom');
    expect(tapMark(start, mark).levels).toHaveLength(1);
  });

  it('yaklaşınca yine tek işaret çıkacaksa listelenir', () => {
    // Olağan çerçevede böyle bir küme yüzlerce üst üste kayıt ister; kısa çerçevede üç kayıt yeter: 311 metre
    // yaklaşık 52 piksele sığar, ilk ikisi birleşince üçüncüsü ortalarına 39 piksel kalır.
    const packed = {
      ...sceneOf([['a', 38.67, 39.22], ['b', 38.6714, 39.22], ['c', 38.6728, 39.22]], wide),
      frame: { width: 312, height: 100 },
    };
    const [mark, ...others] = draw(packed, start).marks;
    expect(others).toEqual([]);
    expect(mark.action).toBe('list');
    expect(tapMark(start, mark).levels).toEqual([]);
  });
});

describe('seçim', () => {
  const base = draw(elazig, start);
  const pin = base.marks.filter(({ members }) => members.length === 1);

  it('iğneye dokununca seçilir, yeniden dokununca kalkar, başka iğneye geçer', () => {
    const selected = tapMark(start, pin[0]);
    expect(pin[0].action).toBe('select');
    expect(selected).toMatchObject({ levels: [], selection: { type: 'record', key: pin[0].members[0].key } });
    expect(tapMark(selected, pin[0]).selection).toBeNull();
    expect(tapMark(selected, pin[1]).selection).toEqual({ type: 'record', key: pin[1].members[0].key });
  });

  it('yaklaşma değişince kalkar', () => {
    const selected = tapMark(start, pin[0]);
    const zoomed = tapMark(selected, largest(base));
    expect(zoomed.selection).toBeNull();
    const inner = draw(elazig, zoomed).marks.find(({ members }) => members.length === 1);
    if (!inner) throw new Error('iğne yok');
    const again = tapMark(zoomed, inner);
    expect(again.selection).not.toBeNull();
    expect(zoomOut(again).selection).toBeNull();
    expect(clearZoom(again).selection).toBeNull();
  });
});

describe('yığının ömrü', () => {
  const first = tapMark(start, largest(draw(elazig, start)));
  const second = tapMark(first, largest(draw(elazig, first)));
  const all = keysOf(elazig.items);
  const [firstKeys, secondKeys] = second.levels.map(({ keys }) => keys);
  const without = (keys: readonly string[], removed: readonly string[]) => keys.filter((key) => !removed.includes(key));

  it('anahtar değişince yığın boşalır ve seçim kalkar', () => {
    const selected: ZoomState = { ...second, selection: { type: 'record', key: secondKeys[0] } };
    expect(syncZoom(selected, '23 mekan', all)).toEqual(emptyZoom('23 mekan'));
  });

  it('anahtar ve kayıtlar aynıysa durum aynen döner', () => {
    expect(syncZoom(second, second.context, all)).toBe(second);
  });

  it('kayıt düşünce yığın korunur; yalnızca düşen kaydın seçimi kalkar', () => {
    const selected: ZoomState = { ...second, selection: { type: 'record', key: secondKeys[0] } };
    expect(syncZoom(selected, second.context, without(all, [secondKeys[1]]))).toBe(selected);
    const dropped = syncZoom(selected, second.context, without(all, [secondKeys[0]]));
    expect(dropped.selection).toBeNull();
    expect(dropped.levels).toEqual(second.levels);
  });

  it('düşen kayıt çizilmez, görünüm yerinde kalır', () => {
    const items = elazig.items.filter(({ key }) => key !== secondKeys[0]);
    const layout = draw({ ...elazig, items }, second);
    expect(layout.view).toEqual(draw(elazig, second).view);
    expect(layout.items).toHaveLength(ELAZIG.placeMarks[1][0] - 1);
  });

  it('hiç kaydı kalmayan düzey ve üstü yığından düşer', () => {
    const upper = syncZoom(second, second.context, without(all, secondKeys));
    expect(upper.levels).toEqual(first.levels);
    expect(syncZoom(second, second.context, without(all, firstKeys)).levels).toEqual([]);
  });

  it('açık listeden kayıt düşünce liste kısalır; tek kayıt kalınca kapanır', () => {
    const listed: ZoomState = { ...second, selection: { type: 'list', keys: secondKeys.slice(0, 3) } };
    expect(syncZoom(listed, second.context, without(all, [secondKeys[0]])).selection).toEqual({ type: 'list', keys: secondKeys.slice(1, 3) });
    expect(syncZoom(listed, second.context, without(all, secondKeys.slice(0, 2))).selection).toBeNull();
  });
});

describe('işareti kaybolan seçim', () => {
  const base = draw(elazig, start);
  const cluster = largest(base);
  const pin = base.marks.find(({ members }) => members.length === 1);
  if (!pin) throw new Error('iğne yok');
  const recordSelected = tapMark(start, pin);
  const listed: ZoomState = { ...start, selection: { type: 'list', keys: keysOf(cluster.members) } };

  it('işareti haritada duran iğne ve liste seçili kalır, durum aynen döner', () => {
    expect(dropLostSelection(recordSelected, base.marks)).toBe(recordSelected);
    expect(dropLostSelection(listed, base.marks)).toBe(listed);
    expect(dropLostSelection(start, base.marks)).toBe(start);
  });

  it('iğne kümeye girince ya da listelenen küme başka kayıtla birleşince seçim kalkar', () => {
    const merged = [{ ...cluster, members: [...cluster.members, ...pin.members] }];
    expect(dropLostSelection(recordSelected, merged)).toEqual(start);
    expect(dropLostSelection(listed, merged)).toEqual(start);
  });
});

describe('gerçek veride ilerleme', () => {
  // Bütün haritalar dolaşılır: en derin yaklaşma, dördüncü yaklaşma isteyen iller, ilerlemeyen yaklaşmalar ve birbirine
  // fazla yakın işaretler.
  const walk = (section: Section) => {
    const result = { records: 0, deepest: 0, fourth: new Set<number>(), stuck: [] as string[], close: 0 };
    for (const plate of Object.keys(atlasByPlate).map(Number)) {
      const current = scene(plate, section);
      result.records += current.items.length;
      const queue: ZoomState[] = [emptyZoom('')];
      for (let state = queue.pop(); state; state = queue.pop()) {
        const layout = draw(current, state);
        const depth = state.levels.length;
        result.deepest = Math.max(result.deepest, depth);
        if (depth === 4) result.fourth.add(plate);
        if (depth > 0 && layout.marks.length < 2) result.stuck.push(`${plate} düzey ${depth}`);
        layout.marks.forEach((a, i) => {
          for (const b of layout.marks.slice(i + 1)) {
            if (Math.hypot(a.x - b.x, a.y - b.y) < MIN_MARK_DISTANCE - 1e-9) result.close += 1;
          }
        });
        for (const mark of layout.marks) {
          if (mark.action === 'zoom') queue.push(tapMark(state, mark));
        }
      }
    }
    return result;
  };

  // Dördüncü yaklaşma yalnızca sayılan illerde gerekir.
  it.each([
    ['places', [23, 34]],
    ['venues', [34]],
  ] as const)('81 ilin %s haritalarında her kayda en çok 4 yaklaşmada inilir', (section, fourth) => {
    const result = walk(section);
    expect(result.records).toBeGreaterThan(section === 'places' ? 1000 : 40);
    expect(result.deepest).toBe(4);
    expect([...result.fourth].sort((a, b) => a - b)).toEqual(fourth);
    expect(result.stuck).toEqual([]);
    expect(result.close).toBe(0);
  });
});
