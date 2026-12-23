// Harita föyü: bir ilin haritasını, uygulamanın hesabıyla (src/lib/map/) tek başına açılan bir SVG dosyasına çizer;
// telefon olmadan iğne yerlerine, kümelere ve adlara bakmak içindir. Kullanım:
//   node scripts/map-sheet.ts <plaka> [gezilecek|mekanlar] [seçenekler]
//     --districts <klasör>  ilçe çizimlerinin klasörü (<plaka>.json); verilmezse yedek çizim
//     --district <ilçe>     ilçe seçili görünüm; adı kayıtlardaki gibidir (ör. Palu)
//     --theme light|dark    renk takımı (varsayılan light)
//     --zoom <sayı>         en kalabalık kümeye bu kadar kez yaklaşılmış görünüm
//     --states              iğneleri sırayla gitmedim, istiyorum, gittim diye boyar (varsayılan: hepsi gitmedim)
//     --neighbors           Harita sekmesindeki gibi: il ve komşuları, iğnesiz; bölüm yazılmaz. --states ile iller sırayla
//                           boyasız ve boyalı çizilir (seçili il boyalı)
//     --out <klasör>        varsayılan out/ (depoya girmez)
// Ağa çıkmaz. Renkler src/theme.css'ten okunur. Yazılar kısadır: strings.ts Node ile doğrudan açılamaz.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { PLACE_ICON_PATHS, VENUE_ICON_PATHS } from '../src/components/kindIconPaths.ts';
import type { AtlasPlace, AtlasVenue } from '../src/data/atlas/types.ts';
import { findDistrict, parseDistrictMap, type DistrictMap } from '../src/data/districtMap.ts';
import { provinces } from '../src/data/provinces.ts';
import { CLUSTER_SIZE, PIN_SIZE } from '../src/lib/map/constants.ts';
import { resolveGround } from '../src/lib/map/ground.ts';
import { districtBaseBox, provinceBaseBox, toMapItems, type MapItem } from '../src/lib/map/items.ts';
import { NAME_SIZE, SQUARE_SIZE } from '../src/lib/map/names.ts';
import { neighborhoodOf } from '../src/lib/map/neighborhood.ts';
import { mapScene, type MapScene } from '../src/lib/map/scene.ts';
import { frameFor, scaleBar, type Frame, type MapView, type XY } from '../src/lib/map/view.ts';
import { emptyZoom, layoutMap, tapMark, type PlacedMark } from '../src/lib/map/zoom.ts';
import { foldTr } from '../src/lib/turkish.ts';
import { readAtlasDir } from './lib/atlas-dir.ts';

type Item = AtlasPlace | AtlasVenue;
type Palette = Readonly<Record<string, string>>;

const root = fileURLToPath(new URL('..', import.meta.url));
const SECTIONS = { gezilecek: 'places', mekanlar: 'venues' } as const;
// theme.css'te takımın bloğunu açan satır.
const THEMES: Readonly<Record<string, string>> = { light: '@theme {', dark: ":root[data-theme='dark'] {" };
const USAGE = 'Kullanım: node scripts/map-sheet.ts <plaka> [gezilecek|mekanlar] [--districts <klasör>] [--district <ilçe>] [--theme light|dark] [--zoom <sayı>] [--states] [--neighbors] [--out <klasör>]';
// Haritanın çevresindeki boşluk ve üstündeki sayı satırı.
const MARGIN = 24;
const HEADER = 28;

function readPalette(theme: string): Palette {
  const css = readFileSync(join(root, 'src/theme.css'), 'utf8');
  const start = css.indexOf(THEMES[theme]);
  const block = css.slice(start, css.indexOf('}', start));
  return Object.fromEntries([...block.matchAll(/--color-([\w-]+): (#\w{6});/g)].map(([, name, value]) => [name, value]));
}

const escapeXml = (text: string) => text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const px = (value: number) => Number(value.toFixed(2));

// Ekrandaki "paint-order" yerine kenar ayrı yazılır.
function nameSvg({ x, y }: XY, text: string, fill: string, edge: string): string[] {
  const place = `x="${px(x)}" y="${px(y + NAME_SIZE * 0.36)}" font-size="${NAME_SIZE}" text-anchor="middle"`;
  return [
    `<text ${place} fill="none" stroke="${edge}" stroke-width="3" stroke-linejoin="round">${escapeXml(text)}</text>`,
    `<text ${place} fill="${fill}">${escapeXml(text)}</text>`,
  ];
}

function groundSvg({ transform, areas, outlines, centers, names }: MapScene, { scale }: MapView, colors: Palette): string[] {
  // Çizgi kalınlığı ölçeğe bölünür: her çizim programı "non-scaling-stroke"u tanımaz.
  return [
    `<g transform="${transform}">`,
    ...areas.map(({ d }) => `<path d="${d}" fill="${colors['paper-alt']}" stroke="${colors.divider}" stroke-width="${1 / scale}"/>`),
    ...outlines.map(({ d }) => `<path d="${d}" fill="none" stroke="${colors.ink}" stroke-width="${1.5 / scale}"/>`),
    '</g>',
    ...centers.map(
      ({ x, y }) =>
        `<rect x="${px(x - SQUARE_SIZE / 2)}" y="${px(y - SQUARE_SIZE / 2)}" width="${SQUARE_SIZE}" height="${SQUARE_SIZE}" fill="${colors.ink}"/>`,
    ),
    ...names.flatMap((name) => nameSvg(name, name.text, colors['ink-muted'], colors['paper-alt'])),
  ];
}

const iconPath = (record: Item) => ('kind' in record ? PLACE_ICON_PATHS[record.kind] : VENUE_ICON_PATHS[record.role ?? 'yeme-icme']);

function markSvg({ x, y, members }: PlacedMark<Item>, state: number, colors: Palette): string[] {
  const circle = (size: number, fill: string, stroke: string) =>
    `<circle cx="${px(x)}" cy="${px(y)}" r="${size / 2 - 0.75}" fill="${fill}" stroke="${stroke}" stroke-width="1.5"/>`;
  if (members.length > 1) {
    return [
      circle(CLUSTER_SIZE, colors['paper-alt'], colors.ink),
      `<text x="${px(x)}" y="${px(y + 4.7)}" font-size="13" font-weight="600" text-anchor="middle" fill="${colors.ink}">${members.length}</text>`,
    ];
  }
  const visited = state === 2;
  return [
    circle(PIN_SIZE, visited ? colors.accent : colors.paper, state === 0 ? colors.ink : colors.accent),
    `<path transform="translate(${px(x - 10)} ${px(y - 10)})" d="${iconPath(members[0].record)}" fill="none" stroke="${visited ? colors['on-accent'] : colors.ink}" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/>`,
    ...(state === 1 ? [`<circle cx="${px(x + 10.5)}" cy="${px(y - 10.5)}" r="4" fill="${colors.accent}"/>`] : []),
  ];
}

function scaleSvg(view: MapView, { height }: Frame, colors: Palette): string[] {
  const bar = scaleBar(view);
  if (bar === null) {
    return [];
  }
  const text = bar.meters < 1000 ? `${bar.meters} m` : `${bar.meters / 1000} km`;
  return [
    `<text x="4" y="${height - 12}" font-size="12" fill="${colors.ink}">${text}</text>`,
    `<path d="M4 ${height - 8}V${height - 4}H${px(4 + bar.pixels)}V${height - 8}" fill="none" stroke="${colors.ink}" stroke-width="1"/>`,
  ];
}

function readDistricts(folder: string | undefined, plate: number): DistrictMap | null {
  return folder === undefined ? null : parseDistrictMap(JSON.parse(readFileSync(join(folder, `${plate}.json`), 'utf8')), plate);
}

// Çerçevenin çevresine kâğıt zemin ve üst satır ekler, dosyaya yazar.
function writeSheet(folder: string, name: string, frame: Frame, colors: Palette, title: string, clipped: string[], above: string[] = []): void {
  const [width, height] = [frame.width + 2 * MARGIN, frame.height + 2 * MARGIN + HEADER];
  const svg = [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" font-family="Inter, sans-serif">`,
    `<rect width="${width}" height="${height}" fill="${colors.paper}"/>`,
    `<text x="${MARGIN}" y="${MARGIN + 12}" font-size="12" font-weight="600" letter-spacing="1.44" fill="${colors['ink-muted']}">${title}</text>`,
    `<clipPath id="cerceve"><rect width="${frame.width}" height="${frame.height}"/></clipPath>`,
    `<g transform="translate(${MARGIN} ${MARGIN + HEADER})">`,
    '<g clip-path="url(#cerceve)">',
    ...clipped,
    '</g>',
    ...above,
    '</g>',
    '</svg>',
  ].join('\n');
  mkdirSync(folder, { recursive: true });
  const path = join(folder, `${name}.svg`);
  writeFileSync(path, `${svg}\n`);
  console.log(path);
}

// Harita sekmesinin il ve komşuları düzeyi. states: seçili ilden başlayarak birer atlayarak boyalı.
function writeNeighborhood(plate: number, states: boolean, theme: string, folder: string): void {
  const { frame, view, transform, provinces, outline, names } = neighborhoodOf(plate, 1);
  const colors = readPalette(theme);
  const others = provinces.filter((province) => province.plate !== plate);
  const visited = new Set(states ? [plate, ...others.filter((_, index) => index % 2 === 1).map((province) => province.plate)] : []);
  const [paint, plain] = [colors.accent, colors['paper-alt']];
  const name = ['harita', plate, 'komsular', ...(states ? ['durumlar'] : []), ...(theme === 'light' ? [] : [theme])].join('-');
  writeSheet(folder, name, frame, colors, `${provinces.length} İL · ${names.length} AD`, [
    `<g transform="${transform}">`,
    ...provinces.map((shape) => `<path d="${shape.d}" fill="${visited.has(shape.plate) ? paint : plain}" stroke="${colors.divider}" stroke-width="${1 / view.scale}"/>`),
    `<path d="${outline}" fill="none" stroke="${colors.ink}" stroke-width="${2 / view.scale}"/>`,
    '</g>',
    ...names.flatMap((label) => {
      const [fill, edge] = visited.has(label.plate) ? [colors['on-accent'], paint] : [colors.ink, plain];
      return nameSvg(label, label.text, fill, edge);
    }),
  ]);
}

function main(): void {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      districts: { type: 'string' },
      district: { type: 'string' },
      theme: { type: 'string', default: 'light' },
      zoom: { type: 'string', default: '0' },
      states: { type: 'boolean', default: false },
      neighbors: { type: 'boolean', default: false },
      out: { type: 'string', default: join(root, 'out') },
    },
  });
  const plate = Number(positionals[0]);
  const section = positionals[1] ?? 'gezilecek';
  const steps = Number(values.zoom);
  const atlas = readAtlasDir(join(root, 'src/data/atlas')).find((file) => file.province === plate);
  if (!atlas || !(section === 'gezilecek' || section === 'mekanlar') || !Object.hasOwn(THEMES, values.theme) || !Number.isInteger(steps)) {
    throw new Error(USAGE);
  }
  if (values.neighbors) {
    writeNeighborhood(plate, values.states, values.theme, values.out);
    return;
  }

  const records: readonly Item[] = atlas[SECTIONS[section]];
  const { district = null } = values;
  if (district !== null && !records.some((record) => record.district === district)) {
    throw new Error(`Bu bölümde ilçenin kaydı yok: ${district}`);
  }
  const drawing = readDistricts(values.districts, plate);
  const { items: all } = toMapItems<Item>(records, ({ id }) => id);
  const items = all.filter(({ record }) => district === null || record.district === district);
  // Çerçeve ilindir, ilçe seçilince değişmez.
  const provinceBox = provinceBaseBox(plate, all);
  const frame = frameFor(provinceBox);
  const districtBox =
    district === null ? null : districtBaseBox(drawing && findDistrict(drawing, district, provinces[plate - 1].name), items);
  const baseBox = districtBox ?? provinceBox;
  let zoom = emptyZoom('');
  let layout = layoutMap<Item>(items, zoom, baseBox, frame);
  for (let step = 0; step < steps; step += 1) {
    const [largest] = layout.marks.filter(({ action }) => action === 'zoom').sort((a, b) => b.members.length - a.members.length);
    if (!largest) {
      throw new Error(`Yaklaşılacak küme yok: ${step}. yaklaşmadan sonra`);
    }
    zoom = tapMark(zoom, largest);
    layout = layoutMap<Item>(items, zoom, baseBox, frame);
  }

  const { view, marks } = layout;
  const request = { type: 'province', plate } as const;
  const point = ({ x, y, record }: MapItem<Item>) => ({ x, y, plate, district: record.district });
  const scene = mapScene({
    ground: resolveGround(request, [drawing]),
    district,
    view,
    frame,
    marks,
    points: items.map(point),
    textScale: 1,
  });
  const colors = readPalette(values.theme);
  let pins = 0;
  const name = [
    `harita-${plate}-${section}`,
    ...(values.districts === undefined ? [] : ['ilce']),
    ...(district === null ? [] : [foldTr(district).replace(/[^a-z0-9]+/g, '-')]),
    ...(steps === 0 ? [] : [`yakin${steps}`]),
    ...(values.states ? ['durumlar'] : []),
    ...(values.theme === 'light' ? [] : [values.theme]),
  ].join('-');
  writeSheet(values.out, name, frame, colors, `${layout.items.length} KAYIT · ${marks.length} İŞARET`, groundSvg(scene, view, colors), [
    ...marks.flatMap((mark) => markSvg(mark, values.states && mark.members.length === 1 ? pins++ % 3 : 0, colors)),
    ...scaleSvg(view, frame, colors),
  ]);
}

main();
