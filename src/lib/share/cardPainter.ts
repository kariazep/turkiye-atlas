// Paylaşım kartını canvas'a çizen ve PNG veren ince katman. Renkler ve yazı tipleri theme.css'teki değişkenlerden okunur;
// ölçü ve yerleşim sahneden gelir (cardScene.ts). Widget'ın harita resimleri de buradan çizilir. Uygulamada yalnızca
// burası canvas'a dokunur; testler taklidini verir.
import { provinces } from '../../data/provinces.ts';
import { strings } from '../../strings';
import type { CardContent } from './cardContent';
import { cardScene, type CardColor, type CardFont, type CardScene, type CardShape, type MeasureText } from './cardScene';

export interface PainterDeps {
  createCanvas(width: number, height: number): Pick<HTMLCanvasElement, 'getContext' | 'toBlob'>;
  // Çizim yolu metninden Path2D.
  createPath(d: string): Path2D;
  // text: yazılacak metin; yazı tipinin alt kümeleri (ğ, ş, İ ayrı dosyadadır) ona göre yüklenir.
  loadFont(font: string, text: string): Promise<unknown>;
  // Kök öğenin hesaplanmış stilinden bir CSS değişkeni.
  readVariable(name: string): string;
}

// Yalnızca tarayıcıda ve uygulamada çağrılır.
export function platformPainterDeps(): PainterDeps {
  const style = getComputedStyle(document.documentElement);
  return {
    createCanvas: (width, height) => Object.assign(document.createElement('canvas'), { width, height }),
    createPath: (d) => new Path2D(d),
    loadFont: (font, text) => document.fonts.load(font, text),
    readVariable: (name) => style.getPropertyValue(name),
  };
}

const FONTS = {
  serif: { weight: 600, family: '--font-serif' },
  sans: { weight: 400, family: '--font-sans' },
  'sans-semibold': { weight: 600, family: '--font-sans' },
} as const satisfies Record<CardFont, { weight: number; family: string }>;

// Boş değer çizimi sessizce bozardı: canvas geçersiz rengi ve yazı tipini yok sayar.
function variable(name: string, deps: PainterDeps): string {
  const value = deps.readVariable(name).trim();
  if (value === '') {
    throw new Error(`theme.css değişkeni okunamadı: ${name}`);
  }
  return value;
}

// Renklerin theme.css'teki öneki: paylaşım kartınınkiler ya da widget'ın koyu haritasınınkiler (yalnızca haritanın dört adı).
export type ColorSet = 'card' | 'widget-dark';

export const colorOf = (name: CardColor, colors: ColorSet, deps: PainterDeps): string => variable(`--${colors}-${name}`, deps);

const fontOf = (font: CardFont, size: number, deps: PainterDeps): string =>
  `${FONTS[font].weight} ${size}px ${variable(FONTS[font].family, deps)}`;

const FONT_WAIT_MS = 3000;
// Yüklenen dosya boya bağlı değildir.
const ANY_SIZE = 100;

// Yazı tiplerini bekler. Süresinde gelmezse ya da yüklenemezse kart sistemin yazı tipiyle çizilir.
async function waitForFonts(text: string, deps: PainterDeps): Promise<void> {
  const loads = (Object.keys(FONTS) as CardFont[]).map(async (font) => deps.loadFont(fontOf(font, ANY_SIZE, deps), text));
  let timer: ReturnType<typeof setTimeout> | undefined;
  const limit = new Promise((resolve) => {
    timer = setTimeout(resolve, FONT_WAIT_MS);
  });
  await Promise.race([Promise.allSettled(loads), limit]);
  clearTimeout(timer);
}

function drawShape(context: CanvasRenderingContext2D, shape: CardShape, deps: PainterDeps, colors: ColorSet): void {
  const color = (name: CardColor) => colorOf(name, colors, deps);
  switch (shape.kind) {
    case 'rect':
      context.fillStyle = color(shape.fill);
      context.fillRect(shape.x, shape.y, shape.width, shape.height);
      return;
    case 'path': {
      const { d, x, y, scale, fill, stroke, lineWidth, clip } = shape;
      if (clip) {
        context.beginPath();
        context.rect(clip.x, clip.y, clip.width, clip.height);
        context.clip();
      }
      context.translate(x, y);
      context.scale(scale, scale);
      const path = deps.createPath(d);
      context.fillStyle = color(fill);
      context.fill(path);
      context.strokeStyle = color(stroke);
      context.lineWidth = lineWidth / scale;
      context.lineJoin = 'round';
      context.stroke(path);
      return;
    }
    case 'text':
      context.font = fontOf(shape.font, shape.size, deps);
      // Eski WebView'de bu alan yoktur; etiket o zaman aralıksız, daha dar yazılır.
      context.letterSpacing = `${shape.spacing ?? 0}px`;
      context.textAlign = shape.align ?? 'left';
      context.textBaseline = 'alphabetic';
      context.fillStyle = color(shape.color);
      context.fillText(shape.text, shape.x, shape.y);
      return;
    case 'line':
      context.fillStyle = color(shape.color);
      context.fillRect(shape.x, shape.y - shape.lineWidth / 2, shape.width, shape.lineWidth);
      return;
    case 'stamp': {
      const { tilt, rings, shape: province } = shape.drawing;
      context.translate(shape.x, shape.y);
      context.rotate((tilt * Math.PI) / 180);
      context.scale(shape.scale, shape.scale);
      context.strokeStyle = color(shape.color);
      for (const { radius, width } of rings) {
        context.beginPath();
        context.arc(0, 0, radius, 0, 2 * Math.PI);
        context.lineWidth = width;
        context.stroke();
      }
      context.scale(province.scale, province.scale);
      context.translate(...province.offset);
      context.fillStyle = color(shape.color);
      context.fill(deps.createPath(province.d));
    }
  }
}

function openCanvas(width: number, height: number, deps: PainterDeps) {
  const canvas = deps.createCanvas(width, height);
  const context = canvas.getContext('2d');
  if (!context) {
    throw new Error('Canvas açılamadı');
  }
  return { canvas, context };
}

// Sahneyi hemen çizer; yazısı olan sahnede yazı tipleri önceden beklenmiş olmalıdır.
export async function paintScene({ width, height, shapes }: CardScene, deps: PainterDeps, colors: ColorSet = 'card'): Promise<Uint8Array> {
  const { canvas, context } = openCanvas(width, height, deps);
  for (const shape of shapes) {
    context.save();
    drawShape(context, shape, deps, colors);
    context.restore();
  }
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
  if (!blob) {
    throw new Error('Kartın görseli üretilemedi');
  }
  return new Uint8Array(await blob.arrayBuffer());
}

// Sahneyi çizer; sonuç PNG baytlarıdır.
export async function paintCard(scene: CardScene, deps: PainterDeps = platformPainterDeps()): Promise<Uint8Array> {
  await waitForFonts(scene.shapes.flatMap((shape) => (shape.kind === 'text' ? [shape.text] : [])).join(' '), deps);
  return paintScene(scene, deps);
}

// İçerikten görsele. Başlığın, sayıların ve il adlarının boyu yazının gerçek genişliğine göre seçildiği için sahne, yazı
// tipleri geldikten sonra ve canvas'ın kendi ölçümüyle kurulur.
export async function renderCard(content: CardContent, deps: PainterDeps = platformPainterDeps()): Promise<Uint8Array> {
  const { kind, kicker, title, note, stats, provinces: painted } = content;
  const names = kind === 'trip' ? painted.map((plate) => provinces[plate - 1].name) : [];
  const numbers = stats.flatMap(({ value, label }) => [String(value), label]);
  await waitForFonts([kicker, title, note, ...numbers, ...names, strings.appName].join(' '), deps);
  const { context } = openCanvas(1, 1, deps);
  const measure: MeasureText = (text, font, size) => {
    context.font = fontOf(font, size, deps);
    return context.measureText(text).width;
  };
  return paintScene(cardScene(content, measure), deps);
}
