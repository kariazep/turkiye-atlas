// Damga föyü: 81 ilin damgasını ve boş çerçevesini, uygulamanın hesabıyla (src/lib/stampGeometry.ts) tek başına açılan
// SVG dosyalarına çizer; telefon olmadan kesilen harfe, taşan ya da tanınmayan biçime bakmak içindir. Kullanım:
//   node scripts/stamp-sheet.ts [--out <klasör>]
//     --out <klasör>   varsayılan out/ (depoya girmez)
// Açık ve koyu takımda üçer dosya yazar: damga-buyuk (her beşinci il tarihsiz), damga-kucuk (küçük damga, başlanmış ve
// gidilmemiş ilin çerçevesi) ve damga-cerceve (büyük boş çerçeve). Ağa çıkmaz. Renkler src/theme.css'ten okunur.
import { mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { provinces } from '../src/data/provinces.ts';
import { frameDrawing, STAMP_PIXELS, stampDrawing, type ArcText, type StampSize } from '../src/lib/stampGeometry.ts';
import { readPalette, THEMES, type Palette } from './lib/palette.ts';

const root = fileURLToPath(new URL('..', import.meta.url));
const SAMPLE_DATE = '2026-11-14';
const GAP = 16;
const CAPTION = 18;

const arcSvg = ({ letters, size }: ArcText, color: string) =>
  letters.map(
    ({ letter, x, y, rotate }) =>
      `<text transform="translate(${x} ${y}) rotate(${rotate})" font-size="${size}" font-weight="700" text-anchor="middle" fill="${color}">${letter}</text>`,
  );

function stampSvg(plate: number, size: StampSize, { accent }: Palette, date?: string): string {
  const { tilt, rings, shape, name, date: dateText } = stampDrawing(plate, size, date);
  return [
    `<g transform="rotate(${tilt})">`,
    ...rings.map(({ radius, width }) => `<circle r="${radius}" fill="none" stroke="${accent}" stroke-width="${width}"/>`),
    `<path fill="${accent}" transform="${shape.transform}" d="${shape.d}"/>`,
    ...(name ? arcSvg(name, accent) : []),
    ...(dateText ? arcSvg(dateText, accent) : []),
    '</g>',
  ].join('\n');
}

function frameSvg(plate: number, size: StampSize, colors: Palette, started: boolean): string {
  const { ring, shape, lineWidth } = frameDrawing(plate, size);
  const color = colors['ink-muted'];
  return [
    `<g opacity="${started ? 1 : 0.45}">`,
    `<circle r="${ring.radius}" fill="none" stroke="${color}" stroke-width="${ring.width}" stroke-dasharray="${ring.dash.join(' ')}"/>`,
    `<path fill="none" stroke="${color}" stroke-width="${lineWidth}" stroke-linejoin="round" transform="${shape.transform}" d="${shape.d}"/>`,
    '</g>',
  ].join('\n');
}

interface Sheet {
  readonly name: string;
  readonly size: StampSize;
  readonly columns: number;
  // İlin hücresinde yan yana duran çizimler.
  readonly draw: (plate: number, colors: Palette) => readonly string[];
}

const SHEETS: readonly Sheet[] = [
  {
    name: 'damga-buyuk',
    size: 'large',
    columns: 6,
    draw: (plate, colors) => [stampSvg(plate, 'large', colors, plate % 5 === 0 ? undefined : SAMPLE_DATE)],
  },
  {
    name: 'damga-kucuk',
    size: 'small',
    columns: 5,
    draw: (plate, colors) => [stampSvg(plate, 'small', colors), frameSvg(plate, 'small', colors, true), frameSvg(plate, 'small', colors, false)],
  },
  { name: 'damga-cerceve', size: 'large', columns: 6, draw: (plate, colors) => [frameSvg(plate, 'large', colors, true)] },
];

function sheetSvg({ size, columns, draw }: Sheet, colors: Palette): string {
  const side = STAMP_PIXELS[size];
  const cells = provinces.map(({ plate, name }) => ({ caption: `${plate} ${name}`, drawings: draw(plate, colors) }));
  const cellWidth = cells[0].drawings.length * side + GAP;
  const cellHeight = side + CAPTION + GAP;
  const [width, height] = [columns * cellWidth + GAP, Math.ceil(cells.length / columns) * cellHeight + GAP];
  return [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" font-family="'Source Serif 4 Variable', 'Source Serif 4', serif">`,
    `<rect width="${width}" height="${height}" fill="${colors.paper}"/>`,
    ...cells.flatMap(({ caption, drawings }, index) => {
      const [left, top] = [GAP + (index % columns) * cellWidth, GAP + Math.floor(index / columns) * cellHeight];
      return [
        ...drawings.map((drawing, order) => {
          const [x, y] = [left + (order + 0.5) * side, top + side / 2];
          return `<g transform="translate(${x} ${y}) scale(${side / STAMP_PIXELS.large})">\n${drawing}\n</g>`;
        }),
        `<text x="${left + (cellWidth - GAP) / 2}" y="${top + side + 14}" font-size="13" font-weight="600" text-anchor="middle" fill="${colors.ink}">${caption}</text>`,
      ];
    }),
    '</svg>',
  ].join('\n');
}

// args: komut satırının betik adından sonrası.
export function main(args: string[]): void {
  const { values } = parseArgs({ args, options: { out: { type: 'string', default: join(root, 'out') } } });
  mkdirSync(values.out, { recursive: true });
  for (const theme of Object.keys(THEMES)) {
    const colors = readPalette(theme);
    for (const sheet of SHEETS) {
      const path = join(values.out, `${sheet.name}${theme === 'light' ? '' : `-${theme}`}.svg`);
      writeFileSync(path, `${sheetSvg(sheet, colors)}\n`);
      console.log(path);
    }
  }
}

if (process.argv[1] !== undefined && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main(process.argv.slice(2));
}
