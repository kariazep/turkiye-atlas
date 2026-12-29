// Harita föyü: ilin, il ve komşularının, Yakınımda'nın, Rotam'ın ya da Yol üstü'nün haritasını, uygulamanın hesabıyla
// (src/lib/map/) tek başına açılan bir SVG dosyasına çizer; telefon olmadan iğne yerlerine, kümelere ve adlara bakmak
// içindir. Kullanım:
//   node scripts/map-sheet.ts <plaka> [gezilecek|mekanlar] [--district <ilçe>] [seçenekler]
//   node scripts/map-sheet.ts <plaka> --neighbors [--states] [--theme …] [--out …]
//   node scripts/map-sheet.ts --near <enlem>,<boylam> [--radius <km>] [seçenekler]
//   node scripts/map-sheet.ts --route <kimlik>,<kimlik>,… [seçenekler]
//   node scripts/map-sheet.ts --corridor <plaka>,<plaka> [--radius <km>] [seçenekler]
//     --route               Rotam'ın haritası: yer ve mekân kimlikleri, durak sırasıyla (ör. 23-harput-kalesi)
//     --radius <km>         Yakınımda'nın yarıçapı (varsayılan 20) ya da güzergâha yakınlık (varsayılan 25)
//     --districts <klasör>  ilçe çizimlerinin klasörü (<plaka>.json); verilmezse yedek çizim
//     --district <ilçe>     ilçe seçili görünüm; adı kayıtlardaki gibidir (ör. Palu)
//     --theme light|dark    renk takımı (varsayılan light)
//     --zoom <sayı>         en kalabalık kümeye bu kadar kez yaklaşılmış görünüm
//     --states              iğneleri sırayla gitmedim, istiyorum, gittim diye boyar (varsayılan: hepsi gitmedim)
//     --neighbors           Harita sekmesindeki gibi: il ve komşuları, iğnesiz; bölüm yazılmaz. --states ile iller sırayla
//                           boyasız ve boyalı çizilir (seçili il boyalı)
//     --out <klasör>        varsayılan out/ (depoya girmez)
// Ağa çıkmaz. Renkler src/theme.css'ten okunur. Yazılar kısadır: strings.ts Node ile doğrudan açılamaz.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { PLACE_ICON_PATHS, VENUE_ICON_PATHS } from '../src/components/kindIconPaths.ts';
import type { AtlasPlace, AtlasSource, AtlasVenue } from '../src/data/atlas/types.ts';
import { findDistricts, parseDistrictMap, type DistrictMap } from '../src/data/districtMap.ts';
import { provinces } from '../src/data/provinces.ts';
import { centerOf } from '../src/data/provinceGraph.ts';
import type { Coordinates } from '../src/lib/distance.ts';
import { CLUSTER_SIZE, PIN_SIZE, POSITION_DOT_SIZE, POSITION_RING_SIZE } from '../src/lib/map/constants.ts';
import { corridorBaseBox, corridorFrame, corridorNames } from '../src/lib/map/corridor.ts';
import { groundPlates, resolveGround, type GroundRequest } from '../src/lib/map/ground.ts';
import { districtBaseBox, provinceBaseBox, toMapItems, type MapItem } from '../src/lib/map/items.ts';
import { NAME_SIZE, SQUARE_SIZE } from '../src/lib/map/names.ts';
import { NEARBY_FRAME, nearbyBaseBox } from '../src/lib/map/nearby.ts';
import { neighborhoodOf } from '../src/lib/map/neighborhood.ts';
import { circleShape, linePoints, mapScene, type MapCircle, type MapScene } from '../src/lib/map/scene.ts';
import { frameFor, pointsBox, scaleBar, type Box, type Frame, type MapView, type XY } from '../src/lib/map/view.ts';
import { emptyZoom, layoutMap, tapMark, type PlacedMark } from '../src/lib/map/zoom.ts';
import { foldTr } from '../src/lib/turkish.ts';
import { readAtlasDir } from './lib/atlas-dir.ts';
import { readPalette, THEMES, type Palette } from './lib/palette.ts';

type Item = AtlasPlace | AtlasVenue;
interface Entry {
  readonly plate: number;
  readonly record: Item;
}

// Haritanın ekrandan ekrana değişen yanı.
interface Sheet {
  // Çıktı dosyasının adı.
  readonly name: string;
  readonly items: readonly MapItem<Entry>[];
  readonly baseBox: Box;
  readonly frame: Frame;
  readonly ground: GroundRequest;
  // İl haritasında seçili ilçe; adı kayıtlardaki gibidir.
  readonly district?: string;
  // Yakınımda'nın konumu ve yarıçapı.
  readonly circle?: MapCircle;
  // Kesikli çizginin noktaları: Rotam'da duraklar, Yol üstü'nde zincirdeki il merkezleri.
  readonly line?: readonly Coordinates[];
  // Adı önce yazılacak iller.
  readonly namedPlates?: readonly number[];
  // Rotam: items durak sırasındadır, işaretler numaralıdır.
  readonly isRoute?: boolean;
}

const root = fileURLToPath(new URL('..', import.meta.url));
const SECTIONS = { gezilecek: 'places', mekanlar: 'venues' } as const;
const USAGE = 'Kullanım: node scripts/map-sheet.ts <plaka> [gezilecek|mekanlar] [--district <ilçe>] | <plaka> --neighbors | --near <enlem>,<boylam> [--radius <km>] | --corridor <plaka>,<plaka> [--radius <km>] | --route <kimlik>,… [--districts <klasör>] [--theme light|dark] [--zoom <sayı>] [--states] [--out <klasör>]';
// Haritanın çevresindeki boşluk, üstündeki sayı satırı ve altındaki ölçek çubuğu.
const MARGIN = 24;
const HEADER = 28;
const FOOTER = 26;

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

// lines: kesikli çizgi ve daire; sınırların üstünde, adların altında.
function groundSvg({ transform, areas, outlines, centers, names }: MapScene, { scale }: MapView, colors: Palette, lines: readonly string[]): string[] {
  // Çizgi kalınlığı ölçeğe bölünür: her çizim programı "non-scaling-stroke"u tanımaz.
  return [
    `<g transform="${transform}">`,
    ...areas.map(({ d }) => `<path d="${d}" fill="${colors['paper-alt']}" stroke="${colors['map-border']}" stroke-width="${1 / scale}"/>`),
    ...outlines.map(({ d }) => `<path d="${d}" fill="none" stroke="${colors.ink}" stroke-width="${1.5 / scale}"/>`),
    '</g>',
    ...lines,
    ...centers.map(
      ({ x, y }) =>
        `<rect x="${px(x - SQUARE_SIZE / 2)}" y="${px(y - SQUARE_SIZE / 2)}" width="${SQUARE_SIZE}" height="${SQUARE_SIZE}" fill="${colors.ink}"/>`,
    ),
    ...names.flatMap((name) => nameSvg(name, name.text, colors['ink-muted'], colors['paper-alt'])),
  ];
}

// Yer ile mekânı foods ayırır: her mekânda vardır, yerde yoktur; kind ikisinde de olabilir.
export const iconPath = (record: Item) => ('foods' in record ? VENUE_ICON_PATHS[record.role ?? 'yeme-icme'] : PLACE_ICON_PATHS[record.kind]);

// stops: Rotam'da üyelerin durak numaraları, küçükten büyüğe.
function markSvg({ x, y, members }: PlacedMark<Entry>, state: number, colors: Palette, stops?: readonly number[]): string[] {
  const circle = (size: number, fill: string, stroke: string) =>
    `<circle cx="${px(x)}" cy="${px(y)}" r="${size / 2 - 0.75}" fill="${fill}" stroke="${stroke}" stroke-width="1.5"/>`;
  const label = (text: string | number, size: number, fill: string) =>
    `<text x="${px(x)}" y="${px(y + size * 0.36)}" font-size="${size}" font-weight="600" text-anchor="middle" fill="${fill}">${text}</text>`;
  if (members.length > 1) {
    return [circle(CLUSTER_SIZE, colors['paper-alt'], colors.ink), label(stops ? `${stops[0]}+` : members.length, 13, colors.ink)];
  }
  const visited = state === 2;
  const content = visited ? colors['on-accent'] : colors.ink;
  return [
    circle(PIN_SIZE, visited ? colors.accent : colors.paper, state === 0 ? colors.ink : colors.accent),
    stops
      ? label(stops[0], 12, content)
      : `<path transform="translate(${px(x - 10)} ${px(y - 10)})" d="${iconPath(members[0].record.record)}" fill="none" stroke="${content}" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/>`,
    ...(state === 1 ? [`<circle cx="${px(x + 10.5)}" cy="${px(y - 10.5)}" r="4" fill="${colors.accent}"/>`] : []),
  ];
}

// Ekrandaki gibi çerçevenin altında: solda çubuk, sağında yazısı.
function scaleSvg(view: MapView, { height }: Frame, colors: Palette): string[] {
  const bar = scaleBar(view);
  if (bar === null) {
    return [];
  }
  const text = bar.meters < 1000 ? `${bar.meters} m` : `${bar.meters / 1000} km`;
  return [
    `<path d="M0.5 ${px(height + 13)}V${px(height + 19)}H${px(bar.pixels - 0.5)}V${px(height + 13)}" fill="none" stroke="${colors.ink}" stroke-width="1"/>`,
    `<text x="${px(bar.pixels + 8)}" y="${px(height + 20)}" font-size="12" fill="${colors.ink}">${text}</text>`,
  ];
}

// Yarıçap dairesi; çerçevede kırpılır.
function circleSvg(circle: MapCircle, view: MapView, colors: Palette): string {
  const { x, y, rx, ry } = circleShape(view, circle);
  return `<ellipse cx="${px(x)}" cy="${px(y)}" rx="${px(rx)}" ry="${px(ry)}" fill="none" stroke="${colors.ink}" stroke-width="1.5" stroke-dasharray="5 4"/>`;
}

// Durakları ya da güzergâhtaki il merkezlerini bağlayan çizgi.
function lineSvg(line: readonly Coordinates[], view: MapView, colors: Palette): string {
  return `<polyline points="${linePoints(view, line)}" fill="none" stroke="${colors.ink}" stroke-width="1.5" stroke-dasharray="5 4"/>`;
}

// Konum noktası ve (bir işaretin altındaysa) çerçevede kırpılan halkası.
function positionSvg({ position }: MapScene, colors: Palette): { ring: string[]; dot: string[] } {
  if (position === null) {
    return { ring: [], dot: [] };
  }
  const center = `cx="${px(position.x)}" cy="${px(position.y)}"`;
  return {
    ring: position.ringed ? [`<circle ${center} r="${POSITION_RING_SIZE / 2 - 0.75}" fill="none" stroke="${colors.accent}" stroke-width="1.5"/>`] : [],
    dot: [`<circle ${center} r="${POSITION_DOT_SIZE / 2 - 1}" fill="${colors.accent}" stroke="${colors.paper}" stroke-width="2"/>`],
  };
}

// Çerçevenin çevresine kâğıt zemin ve üst satır ekler, dosyaya yazar. footer: çerçevenin altında ayrılan yer.
function writeSheet(folder: string, name: string, frame: Frame, colors: Palette, title: string, clipped: string[], above: string[] = [], footer = 0): void {
  const [width, height] = [frame.width + 2 * MARGIN, frame.height + 2 * MARGIN + HEADER + footer];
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
  const border = (shape: (typeof provinces)[number], fill: string, color: string) =>
    `<path d="${shape.d}" fill="${fill}" stroke="${color}" stroke-width="${1 / view.scale}"/>`;
  const name = ['harita', plate, 'komsular', ...(states ? ['durumlar'] : []), ...(theme === 'light' ? [] : [theme])].join('-');
  writeSheet(folder, name, frame, colors, `${provinces.length} İL · ${names.length} AD`, [
    `<g transform="${transform}">`,
    ...provinces.map((shape) =>
      visited.has(shape.plate) ? border(shape, paint, colors['map-border-visited']) : border(shape, plain, colors['map-border']),
    ),
    // Uygulamadaki gibi: gidilmiş illerin sınırı en üstte bir kez daha çizilir.
    ...provinces.filter((shape) => visited.has(shape.plate)).map((shape) => border(shape, 'none', colors['map-border-visited'])),
    `<path d="${outline}" fill="none" stroke="${colors.ink}" stroke-width="${2 / view.scale}"/>`,
    '</g>',
    ...names.flatMap((label) => {
      const [fill, edge] = visited.has(label.plate) ? [colors['on-accent'], paint] : [colors.ink, plain];
      return nameSvg(label, label.text, fill, edge);
    }),
  ]);
}

// Dosyası olmayan il uygulamadaki gibi "yok"tur; il haritasında istenen dosyanın olmaması yanlış klasördür.
function readDistricts(folder: string | undefined, plate: number, required: boolean): DistrictMap | null {
  if (folder === undefined) {
    return null;
  }
  const path = join(folder, `${plate}.json`);
  return required || existsSync(path) ? parseDistrictMap(JSON.parse(readFileSync(path, 'utf8')), plate) : null;
}

const itemsOf = (entries: readonly Entry[]) =>
  toMapItems(
    entries.map((entry) => ({ name: entry.record.name, lat: entry.record.lat, lon: entry.record.lon, entry })),
    ({ entry }) => entry.record.id,
  ).items.map((item): MapItem<Entry> => ({ ...item, record: item.record.entry }));

function provinceSheet(plate: number, section: string, district: string | undefined, folder: string | undefined): Sheet {
  const atlas = readAtlasDir(join(root, 'src/data/atlas')).find((file) => file.province === plate);
  if (!atlas || !(section === 'gezilecek' || section === 'mekanlar')) {
    throw new Error(USAGE);
  }
  const all = itemsOf(atlas[SECTIONS[section]].map((record) => ({ plate, record })));
  const drawing = readDistricts(folder, plate, true);
  const provinceBox = provinceBaseBox(plate, all, drawing);
  // Çerçeve ilindir; ilçe seçilince ve ilçe çizimiyle değişmez.
  const frame = frameFor(provinceBaseBox(plate, all));
  const sheet: Sheet = { name: `harita-${plate}-${section}`, items: all, baseBox: provinceBox, frame, ground: { type: 'province', plate } };
  if (district === undefined) {
    return sheet;
  }
  const records: readonly Item[] = atlas[SECTIONS[section]];
  if (!records.some((record) => record.district === district)) {
    throw new Error(`Bu bölümde ilçenin kaydı yok: ${district}`);
  }
  const items = all.filter(({ record: { record } }) => record.district === district);
  const shapes = drawing ? findDistricts(drawing, district, provinces[plate - 1].name) : [];
  return { ...sheet, items, baseBox: districtBaseBox(shapes, items) ?? provinceBox, district };
}

// src/data/atlas/nearby.ts'in ve src/lib/corridor.ts'in burada kullanılan parçaları.
interface NearbyModule {
  nearbyRecords: (origin: Coordinates, radiusKm: number, source: AtlasSource) => readonly { entry: Entry }[];
}
interface CorridorModule {
  suggestChain: (from: number, to: number) => number[];
  corridorRecords: (chain: readonly number[], nearKm: number, source: AtlasSource) => readonly { entry: Entry }[];
}

// Kayıtların kaynağı: atlasın dosyaları, plakaya göre.
const atlasSource = (): AtlasSource =>
  Object.fromEntries(readAtlasDir(join(root, 'src/data/atlas')).map((file) => [file.province, file]));

// Kayıtları ekranın kendi işlevi seçer. O modüller atlası Vite ile yüklediği için (import.meta.glob) Vite'tan geçer;
// sunucu dinlemez, ağa çıkmaz.
async function loadModule<T>(path: string): Promise<T> {
  const { createServer } = await import('vite');
  const server = await createServer({
    root,
    configFile: false,
    logLevel: 'error',
    appType: 'custom',
    server: { middlewareMode: true, ws: false, watch: null },
    optimizeDeps: { noDiscovery: true },
  });
  try {
    return (await server.ssrLoadModule(path)) as T;
  } finally {
    await server.close();
  }
}

async function nearbySheet(near: string, radius: string): Promise<Sheet> {
  const [lat, lon, ...rest] = near.split(',').map(Number);
  const radiusKm = Number(radius);
  if (!Number.isFinite(lat) || !Number.isFinite(lon) || rest.length > 0 || !(radiusKm > 0)) {
    throw new Error(USAGE);
  }
  const center = { lat, lon };
  const { nearbyRecords } = await loadModule<NearbyModule>('/src/data/atlas/nearby.ts');
  const items = itemsOf(nearbyRecords(center, radiusKm, atlasSource()).map(({ entry }) => entry));
  if (items.length === 0) {
    throw new Error(`Bu yarıçapta kayıt yok: ${near}, ${radius} km`);
  }
  return {
    name: `harita-yakinimda-${lat}-${lon}-${radiusKm}km`,
    items,
    baseBox: nearbyBaseBox(center, items),
    frame: NEARBY_FRAME,
    ground: { type: 'auto' },
    circle: { center, radiusKm },
  };
}

function routeSheet(ids: readonly string[]): Sheet {
  const entries = readAtlasDir(join(root, 'src/data/atlas')).flatMap(({ province, places, venues }) =>
    [...places, ...venues].map((record): Entry => ({ plate: province, record })),
  );
  const items = itemsOf(ids.flatMap((id) => entries.find(({ record }) => record.id === id) ?? []));
  const baseBox = pointsBox(items);
  if (baseBox === null || items.length < ids.length) {
    throw new Error(`Konumlu kaydı bulunamayan durak var: ${ids.filter((id) => !items.some(({ key }) => key === id)).join(', ')}`);
  }
  return { name: `harita-rotam-${ids.length}-durak`, items, baseBox, frame: frameFor(baseBox), ground: { type: 'auto' }, line: items.length > 1 ? items : undefined, isRoute: true };
}

async function corridorSheet(ends: string, near: string): Promise<Sheet> {
  const plates = ends.split(',').map(Number);
  const [from, to] = plates;
  const nearKm = Number(near);
  const known = plates.every((plate) => provinces.some((province) => province.plate === plate));
  if (plates.length !== 2 || from === to || !known || !(nearKm > 0)) {
    throw new Error(USAGE);
  }
  const { suggestChain, corridorRecords } = await loadModule<CorridorModule>('/src/lib/corridor.ts');
  const chain = suggestChain(from, to);
  const items = itemsOf(corridorRecords(chain, nearKm, atlasSource()).map(({ entry }) => entry));
  return {
    name: `harita-yol-ustu-${from}-${to}-${nearKm}km`,
    items,
    baseBox: corridorBaseBox(chain, items),
    frame: corridorFrame(chain),
    ground: { type: 'auto' },
    line: chain.map(centerOf),
    namedPlates: corridorNames(chain),
  };
}

// args: komut satırının betik adından sonrası.
export async function main(args: string[]): Promise<void> {
  const { values, positionals } = parseArgs({
    args,
    allowPositionals: true,
    options: {
      near: { type: 'string' },
      corridor: { type: 'string' },
      radius: { type: 'string' },
      route: { type: 'string' },
      districts: { type: 'string' },
      district: { type: 'string' },
      theme: { type: 'string', default: 'light' },
      zoom: { type: 'string', default: '0' },
      states: { type: 'boolean', default: false },
      neighbors: { type: 'boolean', default: false },
      out: { type: 'string', default: join(root, 'out') },
    },
  });
  const steps = Number(values.zoom);
  const plate = Number(positionals[0]);
  // Birbirine karışan kipler: yarıçap yalnızca Yakınımda'nın ve Yol üstü'nün, ilçe yalnızca il haritasınındır.
  const modes = [values.near, values.route, values.corridor].filter((value) => value !== undefined);
  const mixed =
    modes.length > 1 ||
    (values.near === undefined && values.corridor === undefined && values.radius !== undefined) ||
    (modes.length === 0 ? values.neighbors && values.district !== undefined : positionals.length > 0 || values.neighbors || values.district !== undefined);
  if (mixed || !Object.hasOwn(THEMES, values.theme) || !Number.isInteger(steps)) {
    throw new Error(USAGE);
  }
  if (values.neighbors) {
    if (!provinces.some((province) => province.plate === plate)) {
      throw new Error(USAGE);
    }
    writeNeighborhood(plate, values.states, values.theme, values.out);
    return;
  }

  const sheet =
    values.route !== undefined
      ? routeSheet(values.route.split(','))
      : values.near !== undefined
        ? await nearbySheet(values.near, values.radius ?? '20')
        : values.corridor !== undefined
          ? await corridorSheet(values.corridor, values.radius ?? '25')
          : provinceSheet(plate, positionals[1] ?? 'gezilecek', values.district, values.districts);

  const { items, baseBox, frame, ground: request, district, circle, line, namedPlates, isRoute = false } = sheet;
  let zoom = emptyZoom('');
  let layout = layoutMap(items, zoom, baseBox, frame);
  for (let step = 0; step < steps; step += 1) {
    const [largest] = layout.marks.filter(({ action }) => action === 'zoom').sort((a, b) => b.members.length - a.members.length);
    if (!largest) {
      throw new Error(`Yaklaşılacak küme yok: ${step}. yaklaşmadan sonra`);
    }
    zoom = tapMark(zoom, largest);
    layout = layoutMap(items, zoom, baseBox, frame);
  }

  const { view, marks } = layout;
  const plates = groundPlates(request, view, layout.items.map(({ record }) => record.plate));
  const scene = mapScene({
    ground: resolveGround(request, plates.map((plate) => readDistricts(values.districts, plate, request.type === 'province'))),
    district,
    position: circle?.center,
    namedPlates,
    view,
    frame,
    marks,
    points: items.map(({ x, y, record: { plate, record } }) => ({ x, y, plate, district: record.district })),
    textScale: 1,
  });
  const colors = readPalette(values.theme);
  let pins = 0;
  const name = [
    sheet.name,
    ...(values.districts === undefined ? [] : ['ilce']),
    ...(district === undefined ? [] : [foldTr(district).replace(/[^a-z0-9]+/g, '-')]),
    ...(steps === 0 ? [] : [`yakin${steps}`]),
    ...(values.states ? ['durumlar'] : []),
    ...(values.theme === 'light' ? [] : [values.theme]),
  ].join('-');
  const position = positionSvg(scene, colors);
  const stopsIn = ({ members }: PlacedMark<Entry>) =>
    isRoute ? members.map(({ key }) => items.findIndex((item) => item.key === key) + 1).sort((a, b) => a - b) : undefined;
  const lines = [...(circle ? [circleSvg(circle, view, colors)] : []), ...(line ? [lineSvg(line, view, colors)] : [])];
  const clipped = [...groundSvg(scene, view, colors, lines), ...position.ring];
  const above = [
    ...position.dot,
    ...marks.flatMap((mark) => markSvg(mark, values.states && mark.members.length === 1 ? pins++ % 3 : 0, colors, stopsIn(mark))),
    ...scaleSvg(view, frame, colors),
  ];
  writeSheet(values.out, name, frame, colors, `${layout.items.length} KAYIT · ${marks.length} İŞARET`, clipped, above, FOOTER);
}

if (process.argv[1] !== undefined && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  await main(process.argv.slice(2));
}
