// Kartı canvas'a çizen katman, çağrıları yazan taklit canvas ile: biçimler, yazı tiplerinin beklenmesi ve hatalar.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { stampDrawing } from '../stampGeometry';
import { fakePainter, shapesOf, textsOf } from './card.testHelper';
import type { CardContent } from './cardContent';
import { paintCard, platformPainterDeps, renderCard, type PainterDeps } from './cardPainter';
import { cardScene, type CardScene, type CardShape } from './cardScene';

const SERIF = '"Source Serif 4 Variable", Georgia, serif';
const SANS = '"Inter Variable", system-ui, sans-serif';
// Renk yerine adı döner; gerçek değerleri theme.css'in testi sınar.
const readVariable = (name: string) => ({ '--font-serif': SERIF, '--font-sans': ` ${SANS}` })[name] ?? ` ${name}`;
const painter = (overrides?: Partial<PainterDeps>) => fakePainter(readVariable, overrides);

const CONTENT: CardContent = {
  kind: 'trip',
  kicker: 'GEZİM',
  title: 'Karadeniz 2026',
  note: 'Boyalı iller: bu gezide gittiklerim.',
  stats: [{ value: 3, label: 'gün' }, { value: 3, label: 'il' }],
  stamps: [53],
  provinces: [8, 53, 61],
};
const sceneWith = (...shapes: CardShape[]): CardScene => ({ width: 1080, height: 1350, shapes });

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('biçimler', () => {
  async function callsFor(shape: CardShape) {
    const { deps, calls } = painter();
    await paintCard(sceneWith(shape), deps);
    expect(calls[0].name).toBe('save');
    expect(calls.at(-1)?.name).toBe('restore');
    return calls.slice(1, -1);
  }
  const brief = (calls: Awaited<ReturnType<typeof callsFor>>) => calls.map(({ name, args }) => [name, ...args]);

  it('dikdörtgen ve çizgi bir kez doldurulur', async () => {
    const rect = await callsFor({ kind: 'rect', x: 0, y: 1336, width: 1080, height: 14, fill: 'accent' });
    expect(brief(rect)).toEqual([['fillRect', 0, 1336, 1080, 14]]);
    expect(rect[0].fillStyle).toBe('--card-accent');
    const line = await callsFor({ kind: 'line', x: 72, y: 836, width: 936, lineWidth: 3, color: 'divider' });
    expect(brief(line)).toEqual([['fillRect', 72, 834.5, 936, 3]]);
    expect(line[0].fillStyle).toBe('--card-divider');
  });

  it('il yolu bir kez dolar, bir kez çizilir; çizgi kalınlığı ölçekten etkilenmez', async () => {
    const path = { kind: 'path', d: 'M0 0L1 1Z', x: 72, y: 306, scale: 2, fill: 'paper-alt', stroke: 'outline', lineWidth: 3 } as const;
    const calls = await callsFor(path);
    expect(brief(calls)).toEqual([['translate', 72, 306], ['scale', 2, 2], ['fill', path.d], ['stroke', path.d]]);
    expect(calls[2].fillStyle).toBe('--card-paper-alt');
    expect(calls[3]).toMatchObject({ strokeStyle: '--card-outline', lineWidth: 1.5 });
    const clipped = await callsFor({ ...path, clip: { x: 72, y: 290, width: 936, height: 452 } });
    expect(brief(clipped).slice(0, 4)).toEqual([['beginPath'], ['rect', 72, 290, 936, 452], ['clip'], ['translate', 72, 306]]);
  });

  it('yazı kendi yazı tipi, boyu ve rengiyle bir kez yazılır', async () => {
    const text = { kind: 'text', text: 'Iğdır', x: 72, y: 236, size: 112, color: 'ink' } as const;
    for (const [font, expected] of [['serif', `600 112px ${SERIF}`], ['sans', `400 112px ${SANS}`], ['sans-semibold', `600 112px ${SANS}`]] as const) {
      const calls = await callsFor({ ...text, font });
      expect(brief(calls)).toEqual([['fillText', 'Iğdır', 72, 236]]);
      expect(calls[0]).toMatchObject({ font: expected, fillStyle: '--card-ink' });
    }
  });

  it('damga, küçük damganın çizimidir: eğim, iki halka ve il yolu', async () => {
    const drawing = stampDrawing(53, 'small');
    const calls = await callsFor({ kind: 'stamp', x: 136, y: 1132, scale: 0.5, drawing, color: 'accent' });
    expect(brief(calls)).toEqual([
      ['translate', 136, 1132],
      ['rotate', (drawing.tilt * Math.PI) / 180],
      ['scale', 0.5, 0.5],
      ...drawing.rings.flatMap(({ radius }) => [['beginPath'], ['arc', 0, 0, radius, 0, 2 * Math.PI], ['stroke']]),
      ['scale', drawing.shape.scale, drawing.shape.scale],
      ['translate', ...drawing.shape.offset],
      ['fill', drawing.shape.d],
    ]);
    expect(calls.filter(({ name }) => name === 'stroke').map(({ lineWidth, strokeStyle }) => [lineWidth, strokeStyle])).toEqual(
      drawing.rings.map(({ width }) => [width, '--card-accent']),
    );
    // Canvas'a verilen sayılar, uygulamanın SVG damgasındaki dönüşümle aynıdır.
    expect(drawing.shape.transform).toBe(`scale(${drawing.shape.scale}) translate(${drawing.shape.offset.join(' ')})`);
  });

  it('bütün kart sahnenin sırasıyla çizilir ve PNG baytları döner', async () => {
    const { deps, callsOf, canvases, png } = painter();
    const scene = cardScene(CONTENT, () => 100);
    expect(await paintCard(scene, deps)).toEqual(png);
    expect(canvases).toEqual([{ width: 1080, height: 1350 }]);
    expect(callsOf('save')).toHaveLength(scene.shapes.length);
    expect(callsOf('restore')).toHaveLength(scene.shapes.length);
    expect(callsOf('fillText').map(({ args }) => args[0])).toEqual(textsOf(scene));
    expect(callsOf('fillRect')).toHaveLength(shapesOf(scene, 'rect').length + shapesOf(scene, 'line').length);
    expect(callsOf('fill')).toHaveLength(shapesOf(scene, 'path').length + shapesOf(scene, 'stamp').length);
    expect(callsOf('stroke')).toHaveLength(shapesOf(scene, 'path').length + 2 * shapesOf(scene, 'stamp').length);
  });
});

describe('yazı tipleri', () => {
  const paint = { sahneden: (deps: PainterDeps) => paintCard(cardScene(CONTENT, () => 100), deps), içerikten: (deps: PainterDeps) => renderCard(CONTENT, deps) };

  it.each(['sahneden', 'içerikten'] as const)('%s: üç yazı tipi kartın metniyle istenir, gelmeden çizim başlamaz', async (from) => {
    const loads: { font: string; text: string; done: () => void }[] = [];
    const { deps, calls, png } = painter({ loadFont: (font, text) => new Promise((resolve) => loads.push({ font, text, done: () => resolve([]) })) });
    const result = paint[from](deps);
    await vi.advanceTimersByTimeAsync(1000);
    expect(loads.map(({ font }) => font)).toEqual([`600 100px ${SERIF}`, `400 100px ${SANS}`, `600 100px ${SANS}`]);
    for (const { text } of loads) {
      for (const part of ['GEZİM', 'Karadeniz 2026', 'Boyalı iller: bu gezide gittiklerim.', '3', 'gün', 'Artvin', 'Rize', 'Trabzon', 'Türkiye Atlası']) {
        expect(text).toContain(part);
      }
    }
    loads.slice(1).forEach(({ done }) => done());
    await vi.advanceTimersByTimeAsync(1000);
    expect(calls).toEqual([]);
    loads[0].done();
    expect(await result).toEqual(png);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('içerikten çizerken genişlik, yazı tipleri geldikten sonra canvas ile ölçülür', async () => {
    let loaded = false;
    const { deps, callsOf } = painter({
      loadFont: async () => {
        await new Promise((resolve) => setTimeout(resolve, 100));
        loaded = true;
      },
    });
    const { createCanvas } = deps;
    const measured: boolean[] = [];
    deps.createCanvas = (width, height) => {
      measured.push(loaded);
      return createCanvas(width, height);
    };
    const result = renderCard({ ...CONTENT, title: 'Uzun Karadeniz gezisi' }, deps);
    await vi.advanceTimersByTimeAsync(100);
    await result;
    expect(measured).toEqual([true, true]);
    const title = callsOf('fillText').find(({ args }) => args[0] === 'Uzun Karadeniz gezisi');
    expect(Number(/ (\d+)px/.exec(title?.font ?? '')?.[1])).toBeLessThan(112);
  });

  it('üç saniyede gelmezse sistemin yazı tipiyle çizilir', async () => {
    const { deps, calls, png } = painter({ loadFont: () => new Promise(() => {}) });
    const result = paintCard(cardScene(CONTENT, () => 100), deps);
    await vi.advanceTimersByTimeAsync(2999);
    expect(calls).toEqual([]);
    await vi.advanceTimersByTimeAsync(1);
    expect(calls.length).toBeGreaterThan(0);
    expect(await result).toEqual(png);
  });

  it('yüklenemezse beklenmeden çizilir', async () => {
    const { deps, png } = painter({ loadFont: () => Promise.reject(new Error('yazı tipi yok')) });
    expect(await renderCard(CONTENT, deps)).toEqual(png);
  });
});

describe('hatalar', () => {
  const rect = sceneWith({ kind: 'rect', x: 0, y: 0, width: 1080, height: 1350, fill: 'paper' });

  it('görsel üretilemezse, canvas açılamazsa ya da renk okunamazsa hata fırlar', async () => {
    const canvas = (value: object) => ({ createCanvas: () => value as ReturnType<PainterDeps['createCanvas']> });
    const context = { save() {}, restore() {}, fillRect() {} };
    const noImage = painter(canvas({ getContext: () => context, toBlob: (done: BlobCallback) => done(null) }));
    await expect(paintCard(rect, noImage.deps)).rejects.toThrow('Kartın görseli üretilemedi');
    const noContext = painter(canvas({ getContext: () => null, toBlob: () => {} }));
    await expect(paintCard(rect, noContext.deps)).rejects.toThrow('Canvas açılamadı');
    await expect(renderCard(CONTENT, noContext.deps)).rejects.toThrow('Canvas açılamadı');
    await expect(paintCard(rect, painter({ readVariable: () => '' }).deps)).rejects.toThrow('--card-paper');
  });
});

describe('tarayıcının parçaları', () => {
  it('canvas istenen boyda açılır; yazı tipi belgeden, renk kök öğenin hesaplanmış stilinden gelir', async () => {
    const load = vi.fn(async () => []);
    const root = {};
    vi.stubGlobal('document', { documentElement: root, fonts: { load }, createElement: (tag: string) => ({ tag }) });
    vi.stubGlobal('getComputedStyle', (element: unknown) => ({ getPropertyValue: (name: string) => (element === root ? `kök ${name}` : '') }));
    vi.stubGlobal('Path2D', class { constructor(readonly d: string) {} });
    const deps = platformPainterDeps();
    expect(deps.createCanvas(1080, 1350)).toMatchObject({ tag: 'canvas', width: 1080, height: 1350 });
    expect(deps.createPath('M0 0Z')).toMatchObject({ d: 'M0 0Z' });
    await deps.loadFont('600 100px serif', 'Iğdır');
    expect(load).toHaveBeenCalledWith('600 100px serif', 'Iğdır');
    expect(deps.readVariable('--card-ink')).toBe('kök --card-ink');
  });
});
