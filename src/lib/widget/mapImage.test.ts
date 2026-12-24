// Widget'ın iki harita resmi: gidilen iller vurgu, ötekiler ikincil zemin rengiyle; zemin saydam, yazı yok.
import { describe, expect, it, vi } from 'vitest';
import { turkeyMap } from '../../data/turkeyMap.ts';
import { fakePainter } from '../share/card.testHelper';
import { widgetMaps, type MapImage } from './mapImage';

// Renk yerine adı döner; gerçek değerleri theme.css'in testi sınar.
const byName = (name: string) => name;
const PLATES = [23, 44, 62];
const pathOf = (plate: number) => turkeyMap.provinces[plate - 1].d;

async function paint(plates: readonly number[], pick: 'light' | 'dark') {
  const loadFont = vi.fn(async () => []);
  const painter = fakePainter(byName, { loadFont });
  const image: MapImage = widgetMaps(plates, painter.deps)[pick];
  return { ...painter, loadFont, name: image.name, bytes: await image.paint() };
}

describe.each([
  ['light', '--card'],
  ['dark', '--widget-dark'],
] as const)('%s resim', (pick, colors) => {
  it('600 × 259 noktadır; zemin doldurulmaz, yazı yazılmaz, yazı tipi istenmez', async () => {
    const { canvases, calls, bytes, png, loadFont } = await paint(PLATES, pick);
    expect(canvases).toEqual([{ width: 600, height: 259 }]);
    expect([...new Set(calls.map(({ name }) => name))].sort()).toEqual(['fill', 'restore', 'save', 'scale', 'stroke', 'translate']);
    expect(loadFont).not.toHaveBeenCalled();
    expect(bytes).toEqual(png);
  });

  it('gidilen her ilin yolu bir kez vurgu, ötekilerinki bir kez ikincil zemin rengiyle dolar', async () => {
    const { callsOf } = await paint(PLATES, pick);
    const filled = callsOf('fill').map(({ args, fillStyle }) => [args[0], fillStyle]);
    expect(filled).toHaveLength(81);
    expect(new Map(filled as [string, string][])).toEqual(
      new Map(turkeyMap.provinces.map(({ plate, d }) => [d, `${colors}-${PLATES.includes(plate) ? 'accent' : 'paper-alt'}`])),
    );
    // Boyalı iller sondadır: sınırları komşunun çizgisinin altında kalmaz.
    expect(filled.slice(-3).map(([d]) => d)).toEqual(PLATES.map(pathOf));
    const lines = callsOf('stroke').map(({ args, strokeStyle }) => [args[0], strokeStyle]);
    expect(new Map(lines as [string, string][])).toEqual(
      new Map(turkeyMap.provinces.map(({ plate, d }) => [d, `${colors}-${PLATES.includes(plate) ? 'paper' : 'outline'}`])),
    );
  });

  it('hiç il yokken ve bütün iller gidilmişken de 81 il çizilir', async () => {
    const colorsOf = async (plates: readonly number[]) => (await paint(plates, pick)).callsOf('fill').map(({ fillStyle }) => fillStyle);
    expect(await colorsOf([])).toEqual(Array.from({ length: 81 }, () => `${colors}-paper-alt`));
    expect(await colorsOf(turkeyMap.provinces.map(({ plate }) => plate))).toEqual(Array.from({ length: 81 }, () => `${colors}-accent`));
  });

  it('harita resme sığar', async () => {
    const { callsOf } = await paint([], pick);
    const [x, y] = callsOf('translate')[0].args as number[];
    const [scale] = callsOf('scale')[0].args as number[];
    const numbers = turkeyMap.provinces.flatMap(({ d }) => (d.match(/[\d.]+/g) ?? []).map(Number));
    const xs = numbers.filter((_, index) => index % 2 === 0).map((value) => x + value * scale);
    const ys = numbers.filter((_, index) => index % 2 === 1).map((value) => y + value * scale);
    expect(Math.min(...xs)).toBeGreaterThan(1);
    expect(Math.max(...xs)).toBeLessThan(599);
    expect(Math.min(...ys)).toBeGreaterThan(1);
    expect(Math.max(...ys)).toBeLessThan(258);
  });
});

describe('dosya adı', () => {
  const namesOf = (plates: readonly number[], readVariable = byName) => {
    const { light, dark } = widgetMaps(plates, fakePainter(readVariable).deps);
    return [light.name, dark.name];
  };

  it('küçük harf ve rakamdan özet taşır; aynı illerde aynıdır, sıraları önemsizdir', () => {
    const [light, dark] = namesOf(PLATES);
    expect(light).toMatch(/^harita-acik-[0-9a-z]+\.png$/);
    expect(dark).toMatch(/^harita-koyu-[0-9a-z]+\.png$/);
    expect(namesOf(PLATES.toReversed())).toEqual([light, dark]);
  });

  it('iller değişince değişir', () => {
    const sets = [[], ...turkeyMap.provinces.map(({ plate }) => [plate]), PLATES];
    const names = sets.flatMap((plates) => namesOf(plates));
    expect(new Set(names).size).toBe(2 * 83);
  });

  it('yalnızca rengi değişen resmin adı değişir: yeni sürümün rengi eski resimde kalmaz', () => {
    const [light, dark] = namesOf(PLATES);
    const changed = namesOf(PLATES, (name) => (name === '--widget-dark-outline' ? '#000000' : name));
    expect(changed[0]).toBe(light);
    expect(changed[1]).not.toBe(dark);
  });

  it('ad için resim çizilmez', () => {
    const { deps, canvases } = fakePainter(byName);
    widgetMaps(PLATES, deps);
    expect(canvases).toEqual([]);
  });
});
