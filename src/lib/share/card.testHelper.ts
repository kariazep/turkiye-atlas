// Paylaşım kartı testlerinin ortak parçaları: tarayıcısız ölçüm, sahnenin yazıları ve çağrıları yazan taklit canvas.
import { nameWidth } from '../map/names';
import { serifTextWidth } from '../stampGeometry';
import type { PainterDeps } from './cardPainter';
import type { CardScene, CardShape, MeasureText } from './cardScene';

// İki tahmin de gerçek genişliğin altına inmez: burada sığan yazı telefonda da sığar.
export const measureText: MeasureText = (text, font, size) => (font === 'serif' ? serifTextWidth(text, size) : nameWidth(text, size));

export type TextShape = Extract<CardShape, { kind: 'text' }>;

export const shapesOf = <K extends CardShape['kind']>({ shapes }: CardScene, kind: K) =>
  shapes.filter((shape): shape is Extract<CardShape, { kind: K }> => shape.kind === kind);

// Sahnenin yazıları, çizim sırasıyla.
export const textsOf = (scene: CardScene): string[] => shapesOf(scene, 'text').map(({ text }) => text);

// Çizim çağrısı ve o andaki renk, yazı tipi, kalınlık.
export interface PaintCall {
  readonly name: string;
  readonly args: readonly unknown[];
  readonly fillStyle: string;
  readonly strokeStyle: string;
  readonly lineWidth: number;
  readonly font: string;
}

const METHODS = ['save', 'restore', 'translate', 'rotate', 'scale', 'beginPath', 'rect', 'clip', 'arc', 'fill', 'stroke', 'fillRect', 'fillText'] as const;

// PNG yerine çağrıları yazan çizici. Yol nesnesi yerine yolun metni geçer.
export function fakePainter(readVariable: (name: string) => string, overrides: Partial<PainterDeps> = {}) {
  const calls: PaintCall[] = [];
  const canvases: { width: number; height: number }[] = [];
  const png = new Uint8Array([137, 80, 78, 71]);
  const deps: PainterDeps = {
    createCanvas(width, height) {
      canvases.push({ width, height });
      const state = { fillStyle: '', strokeStyle: '', lineWidth: 1, font: '' };
      const context = Object.assign(state, {
        measureText: (text: string) => ({ width: measureText(text, state.font.includes('Serif') ? 'serif' : 'sans', Number(/ ([\d.]+)px/.exec(state.font)?.[1])) }),
        ...Object.fromEntries(
          METHODS.map((name) => [
            name,
            (...args: unknown[]) => {
              const { fillStyle, strokeStyle, lineWidth, font } = state;
              calls.push({ name, args, fillStyle, strokeStyle, lineWidth, font });
            },
          ]),
        ),
      });
      return {
        getContext: () => context,
        toBlob: (done: BlobCallback, type?: string) => done(new Blob([png], { type })),
      } as unknown as ReturnType<PainterDeps['createCanvas']>;
    },
    createPath: (d) => d as unknown as Path2D,
    loadFont: async () => [],
    readVariable,
    ...overrides,
  };
  return { deps, calls, canvases, png, callsOf: (name: (typeof METHODS)[number]) => calls.filter((call) => call.name === name) };
}
