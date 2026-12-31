// Harita bileşeninin durağan çizimi: işaretler, durumlar, altlık, okunuşlar ve erişilebilirlik taramaları. Dokunma, odak
// ve bellek mapViewLifecycle.test.tsx'tedir.
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { AtlasRecordRef } from '../data/atlas/lookup';
import { atlasByPlate } from '../data/atlas';
import { venueCount } from '../data/atlas/atlasCount.testHelper';
import { createDistrictReader, type DistrictReader } from '../data/districtMap';
import { centerOf } from '../data/provinceGraph';
import { turkeyMap } from '../data/turkeyMap';
import { readyState } from '../lib/journal/controller';
import type { JournalRecord } from '../lib/journal/model';
import { JournalProvider } from '../lib/journal/react';
import { MIN_MARK_DISTANCE } from '../lib/map/constants';
import { provinceBaseBox, toMapItems } from '../lib/map/items';
import { frameFor } from '../lib/map/view';
import { emptyZoom, layoutMap, tapMark } from '../lib/map/zoom';
import { MapViewProvider, createMapViewStore } from '../lib/mapViewState';
import {
  descendants,
  kindIconProblems,
  kindIcons,
  nameProblems,
  parseMarkup,
  textOf,
  textProblems,
  touchProblems,
  widthProblems,
  type Element,
} from '../screens/a11yRules.testHelper';
import { strings } from '../strings';
import { KindIcon } from './KindIcon';
import { MapMark } from './map/MapMark';
import { MapView, type MapEntry } from './MapView';
import { RecordRow } from './RecordRow';

const files = vi.hoisted(() => ({ reader: undefined as DistrictReader | undefined }));
vi.mock('../data/districts', () => ({
  loadDistricts: (plate: number) => files.reader?.load(plate),
  peekDistricts: (plate: number) => files.reader?.peek(plate),
}));
const noFiles = () => createDistrictReader({});
beforeEach(() => {
  files.reader = noFiles();
});

const MARDIN_VENUES = venueCount(47);
// Atlas kayıtlarına bağlı beklentiler; Elazığ'ın içeriği değişince yalnızca burası güncellenir.
const DATA = {
  elazigMarks: ['16 kayıt, yaklaş', '6 kayıt, yaklaş', '3 kayıt, yaklaş'],
  elazigCount: '27 KAYIT · 5 İŞARET',
  elazigZoomed: '16 KAYIT · 3 İŞARET',
  elazigVenues: ['10 kayıt, yaklaş'],
  mardinCount: new RegExp(`^${MARDIN_VENUES.located} KAYIT · \\d İŞARET$`),
  mardinUnlocated: `Haritada yeri yok (${MARDIN_VENUES.unlocated})`,
  // Taban görünümde tek başına duran iğne.
  pin: { id: '23-golan-kaplicalari', label: 'Golan Kaplıcaları, Kaplıca, ' },
  cave: '23-buzluk-magarasi',
};

const SAMPLE = 'M560 200L600 200L600 230Z';
const sample = (plate: number) => ({
  plate,
  source: '© OpenStreetMap katkıda bulunanlar, ODbL 1.0',
  osmBase: '2026-12-20T00:00:00Z',
  outline: turkeyMap.provinces[plate - 1].d,
  districts: [{ name: `İlçe ${plate}`, d: SAMPLE, lx: turkeyMap.provinces[plate - 1].lx, ly: turkeyMap.provinces[plate - 1].ly }],
});
const readerOf = (...plates: number[]) =>
  createDistrictReader(Object.fromEntries(plates.map((plate) => [`./districts/${plate}.json`, async () => sample(plate)])));

const entriesOf = (plate: number, section: 'places' | 'venues'): MapEntry[] =>
  section === 'places'
    ? atlasByPlate[plate].places.map((record) => ({ plate, found: { type: 'yer', record } }))
    : atlasByPlate[plate].venues.map((record) => ({ plate, found: { type: 'mekan', record } }));

const itemsOf = (entries: readonly MapEntry[]) =>
  toMapItems(
    entries.map(({ found: { type, record } }) => ({
      name: record.name,
      key: `${type}:${record.id}`,
      ...(type === 'lezzet' ? { lat: null, lon: null } : { lat: record.lat, lon: record.lon }),
    })),
    ({ key }) => key,
  ).items;

const row = ({ plate, found }: MapEntry) => (
  <RecordRow to={{ name: 'record', plate, type: found.type, id: found.record.id }} name={found.record.name} meta="Kale" markable />
);

type Props = Partial<Parameters<typeof MapView<MapEntry>>[0]>;
interface World {
  journal?: Record<string, JournalRecord>;
  // En kalabalık kümeye bu kadar kez yaklaşılmış.
  zoom?: number;
}

function draw(entries: readonly MapEntry[], props: Props = {}, { journal = {}, zoom = 0 }: World = {}): Element {
  const items = itemsOf(entries);
  const baseBox = props.baseBox ?? provinceBaseBox(entries[0]?.plate ?? 23, items);
  const frame = props.frame ?? frameFor(baseBox);
  const store = createMapViewStore();
  let state = emptyZoom('a');
  for (let step = 0; step < zoom; step += 1) {
    const { marks } = layoutMap(items, state, baseBox, frame);
    state = tapMark(state, marks.reduce((best, mark) => (mark.members.length > best.members.length ? mark : best)));
  }
  store.setZoom('harita', state);
  return parseMarkup(
    renderToStaticMarkup(
      <JournalProvider initialState={readyState({ schemaVersion: 4, entries: journal })}>
        <MapViewProvider store={store}>
          <MapView
            mapId="harita"
            contextKey="a"
            entries={entries}
            renderRow={row}
            baseBox={baseBox}
            frame={frame}
            ground={{ type: 'province', plate: entries[0]?.plate ?? 23 }}
            baseButton={{ label: strings.mapView.wholeProvince }}
            {...props}
          />
        </MapViewProvider>
      </JournalProvider>,
    ),
  );
}

const all = (root: Element, tag: string) => descendants(root).filter((item) => item.tag === tag);
const markButtons = (root: Element) => all(root, 'button').filter(({ attrs }) => attrs.style !== undefined);
const labels = (root: Element) => markButtons(root).map(({ attrs }) => attrs['aria-label']);
const paragraphs = (root: Element) => all(root, 'p').map(textOf);
const ground = (root: Element) => all(root, 'svg').find(({ attrs }) => attrs.viewbox?.startsWith('0 0 312')) as Element;
const groundNames = (root: Element) => all(ground(root), 'text').map(textOf);
const places = entriesOf(23, 'places');
const pinEntry = places.find(({ found }) => found.record.id === DATA.pin.id) as MapEntry;
const cave = places.find(({ found }) => found.record.id === DATA.cave) as MapEntry;

describe('işaretler ve sayı satırı', () => {
  it('Elazığ, Gezilecek: üç küme ve iki iğne; sayı satırı kayıtları ve işaretleri sayar', () => {
    const root = draw(places);
    expect(markButtons(root)).toHaveLength(5);
    expect(labels(root)).toEqual(expect.arrayContaining(DATA.elazigMarks));
    expect(paragraphs(root)).toContain(DATA.elazigCount);
    expect(paragraphs(draw(places, {}, { zoom: 1 }))).toContain(DATA.elazigZoomed);
  });

  it('taban görünüm tek küme olsa da yaklaşmadan çizilir', () => {
    expect(labels(draw(entriesOf(23, 'venues')))).toEqual(DATA.elazigVenues);
  });

  it('konumsuz kayıtlar sayılmaz, kapalı bir düğmede bekler; yoksa düğme de yoktur', () => {
    const root = draw(entriesOf(47, 'venues'));
    expect(paragraphs(root)).toContainEqual(expect.stringMatching(DATA.mardinCount));
    const button = all(root, 'button').find((item) => textOf(item) === DATA.mardinUnlocated);
    expect(button?.attrs['aria-expanded']).toBe('false');
    expect(all(root, 'li')).toEqual([]);
    expect(all(draw(places), 'button').some((item) => textOf(item).startsWith('Haritada yeri yok'))).toBe(false);
  });

  it('konumlu kayıt yoksa çizim yerine metin gelir; konumsuzlar yine açılabilir', () => {
    const missing = entriesOf(47, 'venues').filter(({ found }) => found.type === 'mekan' && found.record.lat === null && found.record.approx === undefined);
    const root = draw(missing);
    expect(paragraphs(root)).toEqual(['', strings.mapView.empty]);
    expect(all(root, 'svg')).toEqual([]);
    expect(all(root, 'button').map(textOf)).toEqual([DATA.mardinUnlocated]);
  });

  it('işaretin satır içi stili yalnızca yüzdeyle konumdur; çerçevenin yalnızca en boy oranı yazılır', () => {
    const root = draw(places);
    for (const { attrs } of markButtons(root)) {
      expect(attrs.style).toMatch(/^left:[\d.]+%;top:[\d.]+%$/);
      expect(attrs.class).toContain('rounded-full');
    }
    const frames = (item: Element) => descendants(item).filter(({ attrs }) => attrs.style?.startsWith('aspect-ratio'));
    expect(frames(root).map(({ attrs }) => attrs.style)).toEqual(['aspect-ratio:312 / 250']);
    expect(frames(draw(places, {}, { zoom: 2 })).map(({ attrs }) => attrs.style)).toEqual(['aspect-ratio:312 / 250']);
  });

  it('iki işaretin merkezi 48 pikselden yakın değildir', () => {
    const cases = [23, 34, 42].flatMap((plate) => [0, 1, 2].map((zoom) => draw(entriesOf(plate, 'places'), {}, { zoom })));
    for (const root of cases) {
      const height = Number(ground(root).attrs.viewbox.split(' ')[3]);
      const points = markButtons(root).map(({ attrs }) => {
        const [left, top] = [...attrs.style.matchAll(/([\d.]+)%/g)].map(([, value]) => Number(value) / 100);
        return { x: left * 312, y: top * height };
      });
      expect(points.length).toBeGreaterThan(1);
      points.forEach((a, i) =>
        points.slice(i + 1).forEach((b) => expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeGreaterThanOrEqual(MIN_MARK_DISTANCE - 1e-6)),
      );
    }
  });
});

describe('iğne', () => {
  const pin = (journal: Record<string, JournalRecord> = {}) =>
    markButtons(draw(places, {}, { journal })).find(({ attrs }) => attrs['aria-label'].startsWith(DATA.pin.label)) as Element;
  const key = `yer:${DATA.pin.id}`;
  const classes = (button: Element) => descendants(button).map(({ attrs }) => attrs.class ?? '').join(' ');

  it('tür simgesi türünün adıyla etiketlidir; düğmenin adı kaydı, türü ve durumu söyler', () => {
    const button = pin();
    expect(kindIcons(button).map(({ icon }) => icon.attrs['aria-label'])).toEqual(['Kaplıca']);
    expect(button.attrs['aria-label']).toBe(`${DATA.pin.label}gitmedim`);
    expect(button.attrs['aria-pressed']).toBe('false');
    expect(labels(draw([cave]))).toEqual(['Buzluk Mağarası, Mağara, gitmedim']);
  });

  it('üç durum dolgu, çerçeve ve köşe noktasıyla ayrılır; simgenin rengi zemine uyar', () => {
    const dot = (button: Element) => descendants(button).filter(({ attrs }) => attrs.class?.includes('-top-0.5')).length;
    const none = pin();
    expect(classes(none)).toMatch(/border-ink bg-paper /);
    expect([dot(none), kindIcons(none)[0].icon.attrs.class]).toEqual([0, 'shrink-0 text-ink']);

    const wished = pin({ [key]: { wish: '2026-12-01' } });
    expect(wished.attrs['aria-label']).toBe(`${DATA.pin.label}istiyorum`);
    expect(classes(wished)).toMatch(/border-accent bg-paper /);
    expect([dot(wished), kindIcons(wished)[0].icon.attrs.class]).toEqual([1, 'shrink-0 text-ink']);

    const visited = pin({ [key]: { visits: [{ date: '2026-12-01' }] } });
    expect(visited.attrs['aria-label']).toBe(`${DATA.pin.label}gittim`);
    expect(classes(visited)).toMatch(/border-accent bg-accent /);
    expect([dot(visited), kindIcons(visited)[0].icon.attrs.class]).toEqual([0, 'shrink-0 text-on-accent']);
  });

  it('renk verilmeyen tür simgesi bugünkü rengindedir', () => {
    expect(renderToStaticMarkup(<KindIcon family="place" kind="kale" />)).toContain('class="shrink-0 text-ink-muted"');
  });
});

describe('renkler', () => {
  // Öğenin (ve içindekilerin) renk adları; kontrastları scripts/lib/contrast.test.mjs'te bu adlarla ölçülür.
  const COLOR = /^(?:fill|stroke|border|bg|text)-(?:paper(?:-alt)?|divider|map-border(?:-visited)?|track|ink(?:-muted)?|accent|on-accent)$/;
  const colorsOf = (...items: Element[]) => [...new Set(items.flatMap((item) => (item.attrs.class ?? '').split(' ').filter((name) => COLOR.test(name))))].sort();
  const withAttr = (root: Element, name: string) => descendants(root).filter(({ attrs }) => attrs[name] !== undefined);

  it('altlık, çizgiler, adlar, küme, halka, konum ve ölçek kontrastı ölçülen renkleri kullanır', () => {
    // Konum, tek başına duran iğnenin altındadır: halkası da çizilir.
    const at = pinEntry.found.record as { lat: number; lon: number };
    const root = draw(places, { line: [centerOf(23), centerOf(44)], circle: { center: centerOf(23), radiusKm: 20 }, position: at });
    const svg = ground(root);
    const [area, outline] = [all(svg, 'path')[0], all(svg, 'path').at(-1) as Element];
    expect(colorsOf(area)).toEqual(['fill-paper-alt', 'stroke-map-border']);
    expect(colorsOf(outline, ...all(svg, 'polyline'), ...all(svg, 'ellipse'))).toEqual(['stroke-ink']);
    expect(colorsOf(...all(svg, 'rect'))).toEqual(['fill-ink']);
    expect(colorsOf(...all(svg, 'text'))).toEqual(['fill-ink-muted', 'stroke-paper-alt']);
    const cluster = markButtons(root).find(({ attrs }) => attrs['aria-label'] === DATA.elazigMarks[0]) as Element;
    expect(colorsOf(...descendants(cluster))).toEqual(['bg-paper-alt', 'border-ink', 'text-ink']);
    expect(colorsOf(...withAttr(root, 'data-map-position'))).toEqual(['bg-accent', 'border-paper']);
    expect(colorsOf(...withAttr(root, 'data-map-position-ring'))).toEqual(['border-accent']);
    const [scale] = withAttr(root, 'data-map-scale');
    expect(colorsOf(scale, ...descendants(scale))).toEqual(['border-ink', 'text-ink']);
  });

  it('seçili işaretin halkası mürekkeptir; öteki işaretlerde görünmez', () => {
    const rings = (selected: boolean) => {
      const markup = renderToStaticMarkup(
        <JournalProvider initialState={readyState({ schemaVersion: 4, entries: {} })}>
          <MapMark left="50%" top="50%" found={[cave.found]} action="select" selected={selected} onTap={() => {}} />
        </JournalProvider>,
      );
      return descendants(parseMarkup(markup))[1].attrs.class;
    };
    expect(rings(true)).toMatch(/border-2 .*border-ink$/);
    expect(rings(false)).toMatch(/border-2 .*border-transparent$/);
  });
});

describe('durakların haritası', () => {
  // Üç durak: ikisi aynı yerde, biri uzakta.
  const [far, near, twin] = [pinEntry, cave, { ...cave, found: { ...cave.found, record: { ...cave.found.record, id: 'ikiz', name: 'İkiz' } } as AtlasRecordRef }];

  it('iğne sırasını, birleşen duraklar en küçük numarayı ve artıyı taşır; okunuşları sırayı söyler', () => {
    const root = draw([far, near], { numbered: true });
    expect(markButtons(root).map(textOf).sort()).toEqual(['1', '2']);
    expect(labels(root).sort()).toEqual(['1. durak: Golan Kaplıcaları', '2. durak: Buzluk Mağarası']);
    const merged = draw([far, near, twin], { numbered: true });
    expect(markButtons(merged).map(textOf).sort()).toEqual(['1', '2+']);
    expect(labels(merged)).toContain('2 durak, ilki 2. durak, listele');
    expect(labels(draw(places, { numbered: true })).filter((name) => /^16 durak, ilki \d+\. durak, yaklaş$/.test(name))).toHaveLength(1);
  });

  it('numaralı iğnede de durum yalnızca renkle ayrılmaz: istekte köşe noktası, gidilmişte dolgu vardır', () => {
    const [none, wished, visited] = [{}, { wish: '2026-12-01' }, { visits: [{ date: '2026-12-01' }] }].map((state) => {
      const [button] = markButtons(draw([cave], { numbered: true }, { journal: { [`yer:${DATA.cave}`]: state } }));
      const circle = descendants(button).find(({ attrs }) => attrs.class?.includes('min-h-pin')) as Element;
      return { filled: circle.attrs.class.split(' ').includes('bg-accent'), dots: descendants(circle).length, text: textOf(circle) };
    });
    expect([none, wished, visited]).toEqual([
      { filled: false, dots: 0, text: '1' },
      { filled: false, dots: 1, text: '1' },
      { filled: true, dots: 0, text: '1' },
    ]);
  });

  it('açıklama satırı sayılı daireyi küme diye anlatmaz', () => {
    const text = paragraphs(draw([far, near], { numbered: true })).join(' ');
    expect(text).toContain(strings.mapView.stopLegendSpoken);
    expect(text).not.toContain(strings.mapView.legendSpoken);
    expect(paragraphs(draw(places))).toContain(strings.mapView.legendSpoken);
  });
});

describe('altlık', () => {
  const auto: Props = { ground: { type: 'auto' } };
  const { districtSource } = strings.mapView;
  const paths = (root: Element) => all(ground(root), 'path').map(({ attrs }) => attrs.d);

  it('ilçe dosyası yoksa il çokgeni, kaydı olan ilçelerin adları ve il merkezi; kaynağı Natural Earth', () => {
    const root = draw(places);
    expect(paths(root)).toEqual([turkeyMap.provinces[22].d, turkeyMap.provinces[22].d]);
    expect(groundNames(root)).toEqual(expect.arrayContaining(['Elazığ', 'Keban', 'Palu']));
    expect(all(ground(root), 'rect')).toHaveLength(1);
    expect(paragraphs(root)).toContain(strings.map.source);
    expect(ground(root).attrs['aria-hidden']).toBe('true');
  });

  it('dosya yüklenmişse ilçe çizimi ve OpenStreetMap satırı', async () => {
    files.reader = readerOf(23);
    await files.reader.load(23);
    const root = draw(places);
    expect(paths(root)).toEqual([SAMPLE, turkeyMap.provinces[22].d]);
    expect(groundNames(root)).toContain('İlçe 23');
    expect(paragraphs(root)).toContain(districtSource);
    expect(paragraphs(root)).not.toContain(strings.map.source);
    expect(markButtons(root)).toHaveLength(5);
  });

  it('il haritası dosya sonuçlanana dek aynı oranda boş çerçevedir; öteki haritada işaretler hemen çizilir', () => {
    files.reader = readerOf(23);
    const waiting = draw(places);
    expect(markButtons(waiting)).toEqual([]);
    expect(all(waiting, 'svg').filter(({ attrs }) => attrs.viewbox?.startsWith('0 0 312'))).toEqual([]);
    expect(descendants(waiting).some(({ attrs }) => attrs.style === 'aspect-ratio:312 / 250')).toBe(true);
    const other = draw(places, auto, { zoom: 1 });
    expect(markButtons(other)).toHaveLength(3);
    expect(paths(other)).toEqual([]);
  });

  it('genişliğe göre seçimde uzakta il çokgenleri, yakında ilçe çizimi; yüklenen altlık işaretleri oynatmaz', async () => {
    files.reader = readerOf(23);
    const wide = draw(places, auto);
    expect(paths(wide).length).toBeGreaterThan(3);
    expect(groundNames(wide)).toContain('Elazığ');
    const before = draw(places, auto, { zoom: 1 });
    await files.reader.load(23);
    const after = draw(places, auto, { zoom: 1 });
    expect(paths(after)).toEqual([SAMPLE]);
    expect(markButtons(after).map(({ attrs }) => attrs.style)).toEqual(markButtons(before).map(({ attrs }) => attrs.style));
    expect(paragraphs(after)).toContain(districtSource);
  });

  it('yakında hiçbir ilin dosyası yoksa il çokgenleri kalır', () => {
    const root = draw(places, auto, { zoom: 1 });
    expect(paths(root)).toContain(turkeyMap.provinces[22].d);
    expect(paragraphs(root)).toContain(strings.map.source);
  });
});

describe('çizgi, daire, konum ve ölçek', () => {
  const marked = (root: Element, name: string) => descendants(root).filter(({ attrs }) => attrs[name] !== undefined);

  it('yalnızca verilince çizilir; çerçeveye sığmayan kısım kırpılır', () => {
    const plain = draw(places);
    expect([...all(plain, 'polyline'), ...all(plain, 'ellipse'), ...marked(plain, 'data-map-position')]).toEqual([]);
    const center = centerOf(23);
    const root = draw(places, { line: [center, centerOf(44)], circle: { center, radiusKm: 500 }, position: center });
    expect(all(root, 'polyline')[0].attrs.points.split(' ')).toHaveLength(2);
    expect(all(root, 'ellipse')).toHaveLength(1);
    expect(ground(root).attrs.class).toContain('overflow-hidden');
    const [dot] = marked(root, 'data-map-position');
    expect(dot.tag).toBe('span');
    expect(dot.attrs['aria-hidden']).toBe('true');
    expect(dot.attrs.style).toMatch(/^left:[\d.]+%;top:[\d.]+%$/);
    expect(marked(draw(places, { position: centerOf(34) }), 'data-map-position')).toEqual([]);
  });

  it('kesikli çizgi ve daire sınırların üstünde, yer adlarının ve il merkezlerinin altındadır', () => {
    const center = centerOf(23);
    const root = ground(draw(places, { line: [center, centerOf(44)], circle: { center, radiusKm: 20 } }));
    const tags = descendants(root).map(({ tag }) => tag);
    for (const tag of ['polyline', 'ellipse']) {
      expect(tags.indexOf(tag), tag).toBeGreaterThan(tags.lastIndexOf('path'));
      expect(tags.indexOf(tag), tag).toBeLessThan(Math.min(tags.indexOf('rect'), tags.indexOf('text')));
    }
    expect(tags).toEqual(expect.arrayContaining(['rect', 'text']));
  });

  it('konum işaretlerin altında çizilir; yalnızca bir işaretle çakışınca halkalanır, ikisi de dokunma almaz', () => {
    // Elazığ merkezindeki küme konumu örter, uzaktaki tek iğne örtmez.
    const covered = draw(places, { position: centerOf(23) });
    const order = descendants(covered);
    const [dot] = marked(covered, 'data-map-position');
    const [ring] = marked(covered, 'data-map-position-ring');
    for (const item of [dot, ring]) {
      expect(order.indexOf(item)).toBeLessThan(order.indexOf(markButtons(covered)[0]));
      expect(item.attrs.class).toContain('pointer-events-none');
      expect(item.attrs['aria-hidden']).toBe('true');
    }
    expect(ring.attrs.style).toBe(dot.attrs.style);
    expect(ring.parent?.attrs.class).toContain('overflow-hidden');
    expect(ring.attrs.class).toContain('size-map-position-ring');
    expect(ring.attrs.class).toContain('border-accent');

    const alone = draw(places.filter(({ found }) => found.record.id === DATA.pin.id), { position: centerOf(23), baseBox: provinceBaseBox(23, []) });
    expect(marked(alone, 'data-map-position')).toHaveLength(1);
    expect(marked(alone, 'data-map-position-ring')).toEqual([]);
  });

  it('ölçek çubuğu görünüme göre değişir', () => {
    const scaleOf = (zoom: number) => marked(draw(places, {}, { zoom }), 'data-map-scale').map(textOf);
    expect([scaleOf(0), scaleOf(1)]).toEqual([['50 km'], ['10 km']]);
    expect(strings.mapView.scale(500)).toBe('500 m');
  });

  it('ölçek çubuğu çerçevenin altındadır; çubuk çizilmeyen görünümde de yeri ayrılıdır', () => {
    const scaleIn = (root: Element) => {
      const frames = descendants(root).filter(({ attrs }) => attrs.style?.startsWith('aspect-ratio'));
      expect(frames).toHaveLength(1);
      expect(marked(frames[0], 'data-map-scale')).toEqual([]);
      const [scale] = marked(root, 'data-map-scale');
      expect(descendants(root).indexOf(scale)).toBeGreaterThan(descendants(root).indexOf(frames[0]));
      return scale;
    };
    const bar = scaleIn(draw(places));
    // 50 m bile sığmayacak kadar büyük ölçek; ekranların çerçevesinde olmaz.
    const [{ x, y }] = itemsOf([cave]);
    const none = scaleIn(draw([cave], { baseBox: { minX: x, maxX: x, minY: y, maxY: y }, frame: { width: 9000, height: 9000 } }));
    expect(none.attrs.class).toBe(bar.attrs.class);
    expect(textOf(none)).toBe('\u00a0');
  });
});

describe('erişilebilirlik taramaları', () => {
  const venues = entriesOf(47, 'venues');
  const cases: [string, () => Element][] = [
    ['taban', () => draw(places)],
    ['yaklaşmış', () => draw(places, { position: centerOf(23) }, { zoom: 1 })],
    ['iki kez yaklaşmış', () => draw(places, {}, { zoom: 2 })],
    ['küme listesi açık', () => draw(places, {}, { zoom: 5 })],
    ['konumsuzlu', () => draw(venues)],
    ['tek iğne seçili', () => draw([cave], {}, { zoom: 1 })],
    ['duraklar', () => draw(places, { numbered: true }, { zoom: 1 })],
    ['boş', () => draw([], { baseButton: { label: strings.mapView.wholeProvince, always: true } })],
  ];

  it.each(cases)('%s: hedef, yazı boyu, ad ve simge kuralları istisnasız geçer', (name, build) => {
    const root = build();
    expect(touchProblems(root)).toEqual([]);
    expect(widthProblems(root)).toEqual([]);
    expect(nameProblems(root)).toEqual([]);
    expect(kindIconProblems(root)).toEqual([]);
    const used = new Set<string>();
    expect(textProblems(root, used)).toEqual([]);
    // Tek istisna, çağıranın liste satırındaki bugünkü ek bilgi satırıdır.
    expect([...used].filter((item) => item !== 'Liste satırının ek bilgisi')).toEqual([]);
    expect(markButtons(root).length > 0).toBe(name !== 'boş');
    expect(all(root, 'li').length > 0).toBe(/seçili|listesi açık/.test(name));
  });
});
