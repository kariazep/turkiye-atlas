// Dosyadan yer alma: dışa aktarma ekranında dosya seçme, noktaların listesi, ekleme, sonucu ve geri alma. Dosya bellekte
// kurulur; il ve ilçe gerçek çizimlerden bulunur. Bugün 23.12.2026'dır.
import { act } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { all, manageApps, openApp, tap, target, wait, write } from './app.testHelper';
import { enterAddress, mount, page, type FakeNode } from './dom.testHelper';
import { App } from '../App';
import { atlasFor } from '../data/atlas/merged';
import { loadDistricts } from '../data/districts';
import { provinces } from '../data/provinces';
import type { GpxPoint } from '../lib/import/gpx';
import { encode, ourFile } from '../lib/import/gpx.testHelper';
import { ImportProvider, createImportStore } from '../lib/importState';
import { LOADING_STATE, readyState, type JournalState } from '../lib/journal/controller';
import { EMPTY_JOURNAL, MAX_OWN_PLACES, parseEntryKey, serializeJournal, type Journal, type OwnPlace } from '../lib/journal/model';
import { JournalProvider } from '../lib/journal/react';
import { EMPTY_PREFS } from '../lib/prefs/prefs';
import { PrefsProvider } from '../lib/prefs/react';
import { strings } from '../strings';
import { descendants, parseMarkup, textOf } from './a11yRules.testHelper';
import { ExportScreen } from './ExportScreen';
import { ImportScreen } from './ImportScreen';

// Haritalar yedek çizimle çizilir; noktaların ili gerçek dosyalardan bulunur.
vi.mock('../data/districts', async (importOriginal) => ({ ...(await importOriginal<typeof import('../data/districts')>()), peekDistricts: () => null }));
// Çizilen satırların sayısı: her satır ek bilgisini bir kez ister.
const drawn = vi.hoisted(() => ({ rows: 0 }));
vi.mock('./import/pointMeta', async (importOriginal) => {
  const { pointMeta } = await importOriginal<typeof import('./import/pointMeta')>();
  return {
    pointMeta: (point: Parameters<typeof pointMeta>[0]) => {
      drawn.rows += 1;
      return pointMeta(point);
    },
  };
});
beforeAll(async () => {
  await Promise.all(provinces.map(({ plate }) => loadDistricts(plate)));
});
manageApps();

const EXPORT = 'Dışa ve içe aktar';
const CHOOSE = 'GPX dosyası seç';
const OPEN_OWN = "Kendi yerlerin'i aç";

const at = (name: string, lat: number, lon: number): GpxPoint => ({ name, lat, lon });
// Çizimdeki dosya: 12 nokta, biri atlasta, biri kendi yerlerinde, biri dışarıda.
const POINTS = [
  at('Tepe çay bahçesi', 38.47, 39.31),
  at('Batum Bulvarı', 41.6512, 41.6367),
  at('Köy pazarı', 39.05, 38.49),
  at('Harput Kalesi', 38.70343, 39.25764),
  at('Dedemin bağı', 38.44512, 39.3124),
  at('Eski değirmen', 38.6, 39.6),
  at('Sahildeki bank', 36.88, 30.65),
  at('Soğuk pınar', 37.9, 32.6),
  at('Yamaçtaki çeşme', 40.2, 32.1),
  at('Dut ağacı', 38.35, 38.31),
  at('Kerpiç ev', 37.3, 40.6),
  at('Söğütlük', 39.75, 39.4),
];
const VINEYARD = 'yer:kmja3kb12';
const journal: Journal = {
  ...EMPTY_JOURNAL,
  own: { [VINEYARD]: { name: 'Dedemin bağı', province: 23, lat: 38.44512, lon: 39.3124 } },
  lists: { lmja3k9z0: { name: 'Çocuklarla', color: 'teal', items: [VINEYARD] } },
};
// Hepsi eklenebilir, hiçbiri benzer değil: 0,02 derecelik ızgara, Elazığ'ın boş bir yöresi.
const manyPoints = (count: number, name = 'Yer') =>
  Array.from({ length: count }, (_, index) => at(`${name} ${index + 1}`, Number((37.1 + Math.floor(index / 60) * 0.03).toFixed(5)), Number((32.2 + (index % 60) * 0.025).toFixed(5))));
const withOwnCount = (count: number): Journal => ({
  ...EMPTY_JOURNAL,
  own: Object.fromEntries(Array.from({ length: count }, (_, index) => [`yer:kmja3k${(1000 + index).toString(36)}`, { name: `Eski ${index}`, province: 6 }])),
});

const hash = () => window.location.hash;
const heading = (tag: string) => all(tag).map((node) => node.textContent);
const lines = () => all('p').map((node) => node.textContent);
const statusLines = (root: FakeNode = page) => root.descendants().filter(({ attributes }) => attributes.get('role') === 'status').map((node) => node.textContent);
const fileInput = () => all('input').at(-1) as (FakeNode & { value?: string }) | undefined;
const isOff = (name: string) => target(name)?.attributes.has('disabled') === true || target(name)?.attributes.get('aria-disabled') === 'true';

interface Chosen {
  name?: string;
  // Verilmezse dosya hemen okunur.
  arrayBuffer?: () => Promise<ArrayBuffer>;
  size?: number;
}
const bufferOf = (content: string) => encode(content).buffer as ArrayBuffer;
async function pick(content: string, { name = 'kaydettiklerim.gpx', arrayBuffer = async () => bufferOf(content), size = content.length }: Chosen = {}) {
  const input = fileInput();
  expect(input).toBeDefined();
  await act(async () => {
    Object.assign(input ?? {}, { files: [{ name, size, arrayBuffer }], value: `C:\\fakepath\\${name}` });
    input?.dispatch('change');
  });
}
// Dosyayı seçer; ekranı açılana kadar bekler.
async function choose(points: readonly GpxPoint[] = POINTS, chosen?: Chosen) {
  await pick(ourFile(points), chosen);
  for (let step = 0; step < 50 && hash() !== '#/ice-al'; step += 1) {
    await wait(10);
  }
  expect(hash()).toBe('#/ice-al');
}
const open = async (world: Parameters<typeof openApp>[1] = { journal }, address = '#/aktar') => {
  const app = await openApp(address, world);
  return { ...app, own: () => Object.values(app.journal().own ?? {}) };
};

// Son eklemenin sonucuna dönen bağlantılar.
const backLinks = () => all('a').filter(({ attributes }) => attributes.get('href') === '#/ice-al').map((node) => node.textContent);
const boxes = () => page.descendants().filter(({ attributes }) => attributes.get('role') === 'checkbox');
const byId = (id: string | undefined) => page.descendants().find(({ attributes }) => attributes.get('id') === id);
const named = (box: FakeNode) => byId(box.attributes.get('aria-labelledby'))?.textContent ?? '';
const described = (box: FakeNode) => (box.attributes.get('aria-describedby') ?? '').split(' ').map((id) => byId(id)?.textContent).join(' ');
// "x Tepe çay bahçesi: Elazığ, Sivrice"; seçili x, seçili değil o, seçilemeyen –.
const rows = () =>
  boxes().map((box) => {
    const mark = box.attributes.has('disabled') ? '–' : box.attributes.get('aria-checked') === 'true' ? 'x' : 'o';
    return `${mark} ${named(box)}: ${described(box)}`;
  });
const checkedNames = () => boxes().filter(({ attributes }) => attributes.get('aria-checked') === 'true').map(named);
const press = (name: string) => act(async () => void boxes().find((box) => named(box) === name)?.dispatch('click'));
const LISTED = [
  'x Tepe çay bahçesi: Elazığ, Sivrice',
  'x Köy pazarı: Malatya, Arapgir',
  'o Harput Kalesi: Elazığ. Atlasta var',
  'o Dedemin bağı: Elazığ. Kendi yerlerinde var',
  'x Eski değirmen: Elazığ, Merkez',
  'x Sahildeki bank: Antalya, Konyaaltı',
  'x Soğuk pınar: Konya, Karatay',
  'x Yamaçtaki çeşme: Ankara, Güdül',
  'x Dut ağacı: Malatya, Battalgazi',
  'x Kerpiç ev: Mardin, Kızıltepe',
  'x Söğütlük: Erzincan, Merkez',
  "– Batum Bulvarı: Türkiye'nin dışında, eklenemez",
];

describe('dosya seçme', () => {
  const importSection = () => all('section').at(-1) as FakeNode;
  const sectionTexts = () => importSection().descendants().filter(({ nodeName }) => /^(H2|P|BUTTON)$/.test(nodeName)).map((node) => node.textContent);

  it('bölüm ekranın sonundadır; boş defterde de durur; dosya türü süzülmez', async () => {
    for (const given of [journal, EMPTY_JOURNAL]) {
      const { close } = await open({ journal: given });
      expect(sectionTexts()).toEqual(['İÇE AL', 'Başka bir harita uygulamasından aldığın GPX dosyasındaki noktaları kendi yerlerine ekle.', CHOOSE, '']);
      expect(fileInput()?.attributes.has('accept')).toBe(false);
      close();
    }
  });

  it('düğme seçiciyi açar; seçici boş kapanınca bir şey olmaz', async () => {
    await open();
    const input = fileInput() as FakeNode & { click?: () => void };
    const click = vi.fn();
    Object.assign(input, { click });
    await tap(CHOOSE);
    expect(click).toHaveBeenCalledTimes(1);
    await act(async () => {
      Object.assign(input, { files: [] });
      input.dispatch('change');
    });
    expect([hash(), sectionTexts().at(-1)]).toEqual(['#/aktar', '']);
  });

  it('okurken bunu yazar ve düğme etkin değildir; bitince liste kendi ekranında açılır, deftere hiçbir şey yazılmaz', async () => {
    const app = await open();
    const before = serializeJournal(app.journal());
    let read: (buffer: ArrayBuffer) => void = () => {};
    await pick('', { arrayBuffer: () => new Promise((resolve) => (read = resolve)) });
    expect(sectionTexts().slice(-2)).toEqual([CHOOSE, 'Dosya okunuyor…']);
    expect(statusLines(importSection())).toEqual(['Dosya okunuyor…']);
    expect(isOff(CHOOSE)).toBe(true);
    // disabled öğe tarayıcıda odağını yitirirdi.
    expect(target(CHOOSE)?.attributes.has('disabled')).toBe(false);
    const click = vi.fn();
    Object.assign(fileInput() ?? {}, { click });
    await tap(CHOOSE);
    expect(click).not.toHaveBeenCalled();
    await act(async () => read(bufferOf(ourFile(POINTS))));
    await wait(50);
    expect([hash(), heading('h1')]).toEqual(['#/ice-al', ['Yer ekle']]);
    expect(target('9 yeri ekle')).toBeDefined();
    expect(serializeJournal(app.journal())).toBe(before);
    expect(app.controller.getState().undoable).toBeNull();
  });

  it('okunamayan dosyanın nedeni düğmenin altında, canlı bölgede yazar; aynı dosya yeniden seçilebilir', async () => {
    const app = await open();
    const point = '<wpt lat="38.5" lon="39.25"/>';
    const cases: [content: string, message: string, chosen?: Chosen][] = [
      ['<gpx/>', 'Dosya çok büyük; en çok 2 MB olabilir.', { size: 2 * 1024 * 1024 + 1 }],
      [`<gpx>${point.repeat(2001)}</gpx>`, 'Dosyada çok fazla nokta var; en çok 2.000 olabilir.'],
      ['<kml/>', 'Bu bir GPX dosyası değil.'],
      [`<gpx>${point}`, 'Dosya bozuk ya da yarım; okunamadı.'],
      ['<gpx/>', 'Dosya bozuk ya da yarım; okunamadı.', { arrayBuffer: () => Promise.reject(new Error('izin yok')) }],
      ['<gpx/>', 'Bu dosyada nokta yok.'],
      ['<gpx><trk/></gpx>', 'Bu dosyada yalnızca rota ya da iz var; tek tek nokta yok.'],
    ];
    for (const [content, message, chosen] of cases) {
      await pick(content, chosen);
      await wait(10);
      expect([hash(), sectionTexts().at(-1), statusLines(importSection())]).toEqual(['#/aktar', message, [message]]);
      expect([isOff(CHOOSE), fileInput()?.value]).toEqual([false, '']);
    }
    expect(app.journal()).toBe(journal);
    await choose();
    expect(rows()).toEqual(LISTED);
  });

  it('okurken ekrandan çıkılırsa sonuç başka ekranı değiştirmez', async () => {
    const app = await open({ journal }, '#/ayarlar');
    await tap(EXPORT);
    let read: (buffer: ArrayBuffer) => void = () => {};
    await pick('', { arrayBuffer: () => new Promise((resolve) => (read = resolve)) });
    await tap('Geri');
    await act(async () => read(bufferOf(ourFile(POINTS))));
    await wait(50);
    expect(hash()).toBe('#/ayarlar');
    expect(app.imported.getState().file).toBeNull();
  });

  it('kaydetme kapalıyken düğme yoktur, nedeni yazar; yüklenen ve okunamayan defterde bölüm de yoktur', () => {
    const draw = (state: JournalState) => {
      const root = parseMarkup(renderToStaticMarkup(<JournalProvider initialState={state}><PrefsProvider initialPrefs={EMPTY_PREFS}><ExportScreen /></PrefsProvider></JournalProvider>));
      const texts = (tag: string) => descendants(root).filter((item) => item.tag === tag).map(textOf);
      return { headings: texts('h2'), paragraphs: texts('p'), hasButton: texts('button').includes(CHOOSE), hasInput: texts('input').length > 0 };
    };
    const blocked = draw(readyState(journal, 'migration-blocked'));
    expect(blocked).toMatchObject({ hasButton: false, hasInput: false });
    expect(blocked.headings.at(-1)).toBe('İÇE AL');
    expect(blocked.paragraphs.at(-1)).toBe('Değişiklikler şu an kaydedilemediği için yer eklenemiyor. Uygulamayı kapatıp yeniden aç.');
    expect(draw(readyState(EMPTY_JOURNAL, 'load-failed'))).toEqual({
      headings: [], paragraphs: ['AYARLAR', strings.journal.notices['load-failed'], ''], hasButton: false, hasInput: false,
    });
    expect(draw(LOADING_STATE)).toEqual({ headings: [], paragraphs: ['AYARLAR'], hasButton: false, hasInput: false });
    // Önceki kopyadan açılan defterde kaydetme açıktır.
    expect(draw(readyState(journal, 'from-previous')).hasButton).toBe(true);
  });
});

describe('dosyasız ekran', () => {
  it('“Önce bir dosya seç.” der ve dışa aktarma ekranına götürür', async () => {
    await open({ journal }, '#/ice-al');
    expect([heading('h1'), heading('h2'), lines()]).toEqual([['Yer ekle'], [], ['Önce bir dosya seç.']]);
    await tap(EXPORT);
    expect([hash(), heading('h1')]).toEqual(['#/aktar', [EXPORT]]);
  });

  it('kaydetme kapalıyken ve okunamayan defterde yalnızca nedeni yazar', async () => {
    for (const notice of ['migration-blocked', 'load-failed'] as const) {
      const { close } = await open({ notice }, '#/ice-al');
      expect(lines(), notice).toEqual(notice === 'load-failed' ? [strings.journal.notices[notice], ''] : [strings.journal.notices[notice]]);
      close();
    }
    const loading = parseMarkup(renderToStaticMarkup(<JournalProvider initialState={LOADING_STATE}><ImportScreen /></JournalProvider>));
    expect(descendants(loading).filter(({ tag }) => tag === 'p')).toEqual([]);
  });
});

describe('liste', () => {
  it('dosyanın adı ve nokta sayısı, satırlar, seçili gelenler ve düğme çizimdeki gibidir; eklenemeyen sondadır', async () => {
    await open();
    await choose();
    expect([lines()[0], heading('h1'), all('h2')]).toEqual(['KAYDETTİKLERİM.GPX · 12 NOKTA', ['Yer ekle'], []]);
    expect(lines()).toEqual(expect.arrayContaining(['Seçtiklerin “Kendi yerlerin”e eklenir.', 'Hepsi bu türde eklenir; bunu sonra değiştiremezsin.']));
    expect(rows()).toEqual(LISTED);
    expect(target('9 yeri ekle')?.attributes.has('disabled')).toBe(false);
    expect(lines().join()).not.toContain('En çok');
  });

  it('yakındaki kayıt uzaklığıyla, sınırdaki nokta uyarısıyla yazar; ikisi birdense benzerlik yazar; hiçbiri seçili gelmez, hepsi seçilebilir', async () => {
    const meis = { name: 'Meis', province: 7, lat: 36.1512, lon: 29.59 };
    await open({ journal: { ...EMPTY_JOURNAL, own: { [VINEYARD]: meis } } });
    await choose([at('Kale dibi', 38.70451, 39.25764), at('Kapıkule', 41.7167, 26.35), at('Adadaki kahve', 36.15, 29.59), at('', 38.6, 39.6)]);
    expect(rows()).toEqual([
      'o Kale dibi: Elazığ. 120 m yakınında: Harput Kalesi',
      'o Kapıkule: Edirne. Sınırda; ilini kontrol et',
      'o Adadaki kahve: Antalya. 130 m yakınında: Meis',
      'x Adsız nokta: Elazığ, Merkez',
    ]);
    for (const name of ['Kale dibi', 'Kapıkule', 'Adadaki kahve']) {
      await press(name);
    }
    expect(checkedNames()).toEqual(['Kale dibi', 'Kapıkule', 'Adadaki kahve', 'Adsız nokta']);
  });

  it('dokunuş seçer ve bırakır; düğme sayıyı yazar, seçim yokken etkin değildir; eklenemeyen seçilemez', async () => {
    await open();
    await choose();
    await press('Köy pazarı');
    expect(target('8 yeri ekle')).toBeDefined();
    await press('Harput Kalesi');
    await press('Dedemin bağı');
    expect(checkedNames()).toEqual(expect.arrayContaining(['Harput Kalesi', 'Dedemin bağı']));
    expect(target('10 yeri ekle')).toBeDefined();
    await press('Batum Bulvarı');
    expect(target('10 yeri ekle')).toBeDefined();
    await tap('Hiçbirini seçme');
    expect([checkedNames(), isOff('Yer seç')]).toEqual([[], true]);
    // Benzerler “Hepsini seç”e girer, eklenemeyen girmez.
    await tap('Hepsini seç');
    expect(checkedNames()).toHaveLength(11);
    expect([rows().at(-1)?.[0], isOff('11 yeri ekle')]).toEqual(['–', false]);
    await tap('Hiçbirini seçme');
    await press('Köy pazarı');
    expect(isOff('1 yeri ekle')).toBe(false);
  });

  it('eklenecek noktası olmayan dosya da listelenir', async () => {
    await open();
    await choose([at('Paris', 48.8566, 2.3522)]);
    expect([rows(), isOff('Yer seç')]).toEqual([["– Paris: Türkiye'nin dışında, eklenemez"], true]);
    await tap('Hepsini seç');
    expect(isOff('Yer seç')).toBe(true);
  });

  it('satır 48 yüksekliğinde bir seçim kutusudur; tikin çizimi okunmaz', async () => {
    await open();
    await choose();
    for (const box of boxes()) {
      expect(box.nodeName).toBe('BUTTON');
      expect(box.attributes.get('class')).toMatch(/\bmin-h-touch(?!-)/);
      expect(box.descendants().filter(({ nodeName }) => nodeName === 'SVG').every(({ attributes }) => attributes.get('aria-hidden') === 'true')).toBe(true);
    }
    expect(boxes().map((box) => box.descendants().filter(({ nodeName }) => nodeName === 'SVG').length)).toEqual(LISTED.map(([mark]) => (mark === 'x' ? 1 : 0)));
  });

  it('60 satırdan sonrası “daha göster”dir; çizilmeyen noktalar da seçilidir; odak eklenen ilk satırdadır', async () => {
    const app = await open();
    await choose(manyPoints(130));
    expect([boxes().length, target('130 yeri ekle') !== undefined]).toEqual([60, true]);
    await tap('60 nokta daha göster');
    expect([boxes().length, page.activeElement === boxes()[60]]).toEqual([120, true]);
    await tap('10 nokta daha göster');
    expect([boxes().length, page.activeElement === boxes()[120]]).toEqual([130, true]);
    expect(all('button').some((node) => node.textContent.includes('daha göster'))).toBe(false);
    await tap('130 yeri ekle');
    expect(app.own()).toHaveLength(131);
  });

  it('2.000 noktalı dosya 60 satır çizer; bir noktaya dokununca yalnızca onun satırı yeniden çizilir', async () => {
    await open();
    drawn.rows = 0;
    await choose(manyPoints(2000));
    expect([boxes().length, target('2000 yeri ekle')]).toEqual([60, undefined]);
    // Defterde bir yer var: 499'u sığar.
    expect(target('499 yeri ekle')).toBeDefined();
    expect(drawn.rows).toBe(60);
    // Seçim dolu kalırsa seçilemeyen satırların durumu değişmez.
    await tap('Hiçbirini seçme');
    drawn.rows = 0;
    await press('Yer 7');
    expect([drawn.rows, checkedNames()]).toEqual([1, ['Yer 7']]);
    drawn.rows = 0;
    await tap('60 nokta daha göster');
    expect(drawn.rows).toBe(60);
  });

  it('başka ekrana gidip dönünce liste, seçim, tür ve satır sayısı durur', async () => {
    await open();
    await choose(manyPoints(70));
    await tap('10 nokta daha göster');
    await press('Yer 3');
    await tap('Mekân');
    await tap(strings.nav.settings);
    expect(hash()).toBe('#/ayarlar');
    await tap('Geri');
    expect([hash(), boxes().length, checkedNames().includes('Yer 3')]).toEqual(['#/ice-al', 70, false]);
    expect([target('69 yeri ekle') !== undefined, target('Mekân')?.attributes.get('aria-pressed')]).toEqual([true, 'true']);
  });

  it('“Vazgeç” ve geri düğmesi hiçbir şey yazmadan geldiği dışa aktarma ekranına döner', async () => {
    const app = await open({ journal }, '#/aktar/liste-lmja3k9z0');
    for (const leave of ['Vazgeç', 'Geri']) {
      await choose();
      await tap(leave);
      expect([hash(), heading('h1')], leave).toEqual(['#/aktar/liste-lmja3k9z0', [EXPORT]]);
      expect(app.journal(), leave).toBe(journal);
    }
  });
});

describe('kalan yer', () => {
  const LIMIT = 'En çok 500 yer eklenebilir; 10 yer daha ekleyebilirsin.';

  it('490 kendi yerle: ilk 10 nokta seçili gelir, sınır yazar; doluyken yenisi seçilmez, biri bırakılınca seçilir', async () => {
    const app = await open({ journal: withOwnCount(490) });
    await choose(manyPoints(12));
    expect(lines()).toContain(LIMIT);
    expect(checkedNames()).toEqual(manyPoints(10).map(({ name }) => name));
    expect(target('10 yeri ekle')).toBeDefined();
    const stopped = boxes().at(-1) as FakeNode;
    expect([stopped.attributes.get('aria-disabled'), described(stopped)]).toEqual(['true', expect.stringContaining(LIMIT)]);
    await press('Yer 12');
    expect(checkedNames()).toHaveLength(10);
    await press('Yer 1');
    expect((boxes().at(-1) as FakeNode).attributes.has('aria-disabled')).toBe(false);
    await press('Yer 12');
    expect(checkedNames()).toEqual([...manyPoints(10).slice(1).map(({ name }) => name), 'Yer 12']);
    await tap('Hepsini seç');
    expect(checkedNames()).toEqual(manyPoints(10).map(({ name }) => name));
    await tap('10 yeri ekle');
    expect(app.own()).toHaveLength(MAX_OWN_PLACES);
    expect(heading('h2')).toEqual(['10 yer eklendi.']);
  });

  it('geri alınca yalnızca eklenmiş olanlar seçili döner; arada yer açılsa da seçim büyümez', async () => {
    const app = await open({ journal: withOwnCount(490) });
    await choose(manyPoints(12));
    await tap('10 yeri ekle');
    await act(async () => app.controller.deleteOwn('yer', Object.keys(app.journal().own ?? {})[0].slice(4)));
    await tap('Bu 10 yeri geri al');
    expect(checkedNames()).toEqual(manyPoints(10).map(({ name }) => name));
    expect(lines()).toContain('En çok 500 yer eklenebilir; 11 yer daha ekleyebilirsin.');
  });

  it('dosyadaki her noktaya yer varken sınır yazmaz', async () => {
    await open({ journal: withOwnCount(490) });
    await choose(manyPoints(10));
    expect(lines().join()).not.toContain('En çok');
    expect(boxes().some(({ attributes }) => attributes.has('aria-disabled'))).toBe(false);
  });

  it('500 kendi yerle: hiçbir nokta seçilemez, bugünkü sınır cümlesi yazar', async () => {
    await open({ journal: withOwnCount(500) });
    await choose(manyPoints(3));
    expect(lines()).toContain('En çok 500 yer eklenebilir.');
    expect([checkedNames(), isOff('Yer seç')]).toEqual([[], true]);
    await press('Yer 1');
    await tap('Hepsini seç');
    expect([checkedNames(), isOff('Yer seç')]).toEqual([[], true]);
  });
});

describe('ekleme', () => {
  it('seçilenler tek değişiklikle, yalnızca ad, il, ilçe ve noktayla yazılır; türü “Diğer”dir; dosyanın adı deftere girmez', async () => {
    const app = await open();
    const changes = vi.fn();
    app.controller.subscribe(() => changes(app.journal()));
    await choose();
    await tap('9 yeri ekle');
    await wait(1000);
    expect(new Set(changes.mock.calls.map(([given]) => given as Journal)).size).toBe(1);
    const added = Object.entries(app.journal().own ?? {}).slice(1);
    expect(added.every(([key]) => key.startsWith('yer:k'))).toBe(true);
    expect(added.map(([, info]) => info)).toHaveLength(9);
    expect(added[0][1]).toStrictEqual({ name: 'Tepe çay bahçesi', province: 23, district: 'Sivrice', lat: 38.47, lon: 39.31 });
    expect(app.onDisk().own).toEqual(app.journal().own);
    expect(serializeJournal(app.journal())).not.toMatch(/kaydettiklerim|gpx/i);
    // Var olan yer, liste ve ziyaretler aynıdır.
    expect(app.journal().own?.[VINEYARD]).toBe(journal.own?.[VINEYARD]);
    expect(app.journal().lists).toBe(journal.lists);
    const [, first] = Object.values(atlasFor(app.journal())[23].places.filter(({ own }) => own));
    expect(first).toMatchObject({ name: 'Tepe çay bahçesi', kind: 'diger' });
  });

  it('hangi sırayla seçilirse seçilsin listedeki sırayla yazılır', async () => {
    const app = await open();
    await choose();
    await press('Tepe çay bahçesi');
    await press('Tepe çay bahçesi');
    await tap('9 yeri ekle');
    expect(app.own().slice(1, 4).map(({ name }) => name)).toEqual(['Tepe çay bahçesi', 'Köy pazarı', 'Eski değirmen']);
  });

  it('çiple seçilen tür bütün seçilenlere uygulanır', async () => {
    const app = await open();
    await choose();
    expect(['Gezilecek yer', 'Mekân'].map((name) => target(name)?.attributes.get('aria-pressed'))).toEqual(['true', 'false']);
    await tap('Mekân');
    await tap('9 yeri ekle');
    const keys = Object.keys(app.journal().own ?? {}).slice(1);
    expect(keys.map((key) => parseEntryKey(key)?.type)).toEqual(Array(9).fill('mekan'));
    // Sonradan değişmez: düzenleme formunda tür seçilmez, yalnızca yazar.
    await enterAddress(`#/yerim/mekan/${keys[0].slice(6)}`);
    expect(page.descendants().some(({ attributes }) => attributes.has('aria-pressed'))).toBe(false);
    expect(lines()).toContain('Mekân');
  });

  it('sonuç listenin yerindedir: metin ve iki düğme; odak başlığındadır', async () => {
    await open();
    await choose();
    await tap('9 yeri ekle');
    expect([hash(), heading('h1'), heading('h2')]).toEqual(['#/ice-al', ['Yer ekle'], ['9 yer eklendi.']]);
    expect(page.activeElement).toBe(all('h2')[0]);
    expect(boxes()).toEqual([]);
    expect([target(OPEN_OWN)?.attributes.get('href'), target('Bu 9 yeri geri al') !== undefined]).toEqual(['#/liste/kendi-yerlerin', true]);
  });

  it('ikinci dokunuş ne ikinci kez ekler ne de hemen geri alır', async () => {
    const app = await open();
    await choose();
    const button = target('9 yeri ekle');
    await act(async () => {
      button?.dispatch('click');
      button?.dispatch('click');
    });
    expect(app.own()).toHaveLength(10);
    // Çift dokunuşun ikincisi yeni gelen düğmelere düşer.
    await act(async () => void target('Bu 9 yeri geri al')?.dispatch('click'));
    await act(async () => void target(OPEN_OWN)?.dispatch('click'));
    expect([app.own().length, hash()]).toEqual([10, '#/ice-al']);
    // Klavyenin tıklaması beklemez.
    await act(async () => void target('Bu 9 yeri geri al')?.dispatch('click', true, 0));
    expect(app.own()).toHaveLength(1);
  });

  it('geri tuşu listeye değil dışa aktarma ekranına döner', async () => {
    await open({ journal }, '#/aktar/liste-lmja3k9z0');
    await choose();
    await tap('9 yeri ekle');
    await tap('Geri');
    expect(hash()).toBe('#/aktar/liste-lmja3k9z0');
  });
});

describe('geri alma', () => {
  const add = async (points = POINTS, count = 9) => {
    await choose(points);
    await tap(`${count} yeri ekle`);
  };
  const keyOf = (own: Journal['own'], name: string) => Object.keys(own ?? {}).find((key) => own?.[key].name === name) ?? '';

  it('hepsini siler; liste önceki seçimiyle döner, üstünde sayısı yazar, odak başlığındadır; yeniden eklenebilir', async () => {
    const app = await open();
    await choose();
    await press('Köy pazarı');
    await press('Harput Kalesi');
    await tap('9 yeri ekle');
    expect(app.own().map(({ name }) => name)).toContain('Harput Kalesi');
    await tap('Bu 9 yeri geri al');
    expect(serializeJournal(app.journal())).toBe(serializeJournal(journal));
    expect([heading('h1'), all('h2')]).toEqual([['Yer ekle'], []]);
    expect(page.activeElement).toBe(all('h1')[0]);
    expect(statusLines()[0]).toBe('9 yer geri alındı.');
    expect(rows()).toEqual(LISTED.map((row) => (row.includes('Köy pazarı') ? row.replace('x', 'o') : row.includes('Harput') ? row.replace('o ', 'x ') : row)));
    await tap('9 yeri ekle');
    expect([heading('h2'), app.own().length, statusLines()[0]]).toEqual([['9 yer eklendi.'], 10, '']);
  });

  it('arada kullanılan yer kalır ve sayısı yazılır; listede “Kendi yerlerinde var” olur, seçili gelmez', async () => {
    const app = await open();
    await add();
    const { own } = app.journal();
    await act(async () => {
      app.controller.addVisit('yer', keyOf(own, 'Köy pazarı').slice(4));
      app.controller.setListItem('lmja3k9z0', keyOf(own, 'Söğütlük'), true);
    });
    await tap('Bu 7 yeri geri al');
    expect(statusLines()[0]).toBe('7 yer geri alındı. Bu arada kullandığın 2 yer kaldı.');
    expect(app.own().map(({ name }) => name)).toEqual(['Dedemin bağı', 'Köy pazarı', 'Söğütlük']);
    expect(rows().filter((row) => /Köy|Söğüt|Tepe/.test(row))).toEqual([
      'x Tepe çay bahçesi: Elazığ, Sivrice',
      'o Köy pazarı: Malatya. Kendi yerlerinde var',
      'o Söğütlük: Erzincan. Kendi yerlerinde var',
    ]);
    // Yeniden eklemek kalanları ikinci kez yazmaz.
    await tap('7 yeri ekle');
    expect(app.own().map(({ name }) => name).filter((name) => name === 'Köy pazarı')).toHaveLength(1);
  });

  // Her kullanım tek başına yeri durdurur.
  type App = Awaited<ReturnType<typeof open>>;
  const uses: Record<string, (app: App, key: string, id: string) => void> = {
    'bilgisi değişmiş': ({ controller, journal: current }, key, id) => controller.updateOwn('yer', id, { ...(current().own?.[key] as OwnPlace), note: 'Not' }),
    'ziyareti olan': ({ controller }, _key, id) => void controller.addVisit('yer', id),
    'isteği olan': ({ controller }, _key, id) => controller.setWish('yer', id, true),
    'listede olan': ({ controller }, key) => controller.setListItem('lmja3k9z0', key, true),
    'gezi rotasında olan': ({ controller }, key) => {
      const trip = controller.createTrip({ name: 'Gezi' });
      controller.setTripRoute(trip ?? '', { stops: [key] });
    },
    'sıralaması olan': ({ controller }, key) => controller.setRanking('yer:diger', [key]),
    'kapandı notu olan': ({ controller }, key) => controller.setClosed(key, true),
  };
  it.each(Object.keys(uses))('%s yer durur', async (name) => {
    const app = await open();
    await add();
    const key = keyOf(app.journal().own, 'Dut ağacı');
    await act(async () => uses[name](app, key, key.slice(4)));
    await tap('Bu 8 yeri geri al');
    expect(statusLines()[0]).toBe('8 yer geri alındı. Bu arada kullandığın 1 yer kaldı.');
    expect(Object.keys(app.journal().own ?? {})).toEqual([VINEYARD, key]);
  });

  it('Rotam’da durak olan yer durur; durak yerinde kalır', async () => {
    const app = await open();
    await add();
    const key = keyOf(app.journal().own, 'Dut ağacı');
    await act(async () => void (await app.prefs.editRoute((route) => ({ ...route, stops: [key] }))));
    await tap('Bu 8 yeri geri al');
    expect(Object.keys(app.journal().own ?? {})).toEqual([VINEYARD, key]);
    expect(app.saved()?.stops).toEqual([key]);
  });

  it('elle silinen yer hiçbir sayıya girmez; silinecek yer kalmadıysa düğme yoktur', async () => {
    const app = await open();
    await add(POINTS.slice(0, 4), 2);
    const { own } = app.journal();
    await act(async () => app.controller.deleteOwn('yer', keyOf(own, 'Köy pazarı').slice(4)));
    expect([heading('h2'), target('Bu 1 yeri geri al') !== undefined]).toEqual([['2 yer eklendi.'], true]);
    await act(async () => void app.controller.addVisit('yer', keyOf(own, 'Tepe çay bahçesi').slice(4)));
    expect(all('button').some((node) => node.textContent.includes('geri al'))).toBe(false);
    await act(async () => app.controller.removeVisit('yer', keyOf(own, 'Tepe çay bahçesi').slice(4), 0));
    await tap('Bu 1 yeri geri al');
    expect(statusLines()[0]).toBe('1 yer geri alındı.');
  });

  it('silinen yerin yarım kalmış düzenlemesi de gider, kalanınki durur', async () => {
    const app = await open();
    await add(POINTS.slice(0, 4), 2);
    const [tepe, pazar] = ['Tepe çay bahçesi', 'Köy pazarı'].map((name) => keyOf(app.journal().own, name));
    for (const key of [tepe, pazar]) {
      await enterAddress(`#/yerim/yer/${key.slice(4)}`);
      await write('textarea', 'Yarım not');
      await tap('Geri');
    }
    expect(hash()).toBe('#/ice-al');
    await act(async () => void app.controller.addVisit('yer', pazar.slice(4)));
    expect(Object.keys(app.drafts.getState().drafts).sort()).toEqual([tepe, pazar].sort());
    await tap('Bu 1 yeri geri al');
    expect(Object.keys(app.drafts.getState().drafts)).toEqual([pazar]);
  });

  it('çift dokunuş yalnızca bir kez geri alır, gelen listede bir şey seçmez', async () => {
    const app = await open();
    await add();
    const button = target('Bu 9 yeri geri al');
    await act(async () => {
      button?.dispatch('click');
      button?.dispatch('click');
    });
    await press('Köy pazarı');
    expect([statusLines()[0], app.own().length, checkedNames().length]).toEqual(['9 yer geri alındı.', 1, 9]);
  });

  it('“Kendi yerlerin”e gidip dönünce sonuç durur; yeni dosya seçilince gider', async () => {
    await open();
    await add();
    await tap(OPEN_OWN);
    expect([hash(), heading('h1')]).toEqual(['#/liste/kendi-yerlerin', ['Kendi yerlerin']]);
    expect(page.textContent).toContain('10 KAYIT');
    await tap('Geri');
    expect([hash(), heading('h2'), target('Bu 9 yeri geri al') !== undefined]).toEqual(['#/ice-al', ['9 yer eklendi.'], true]);
    // Geri gelince odak başlığa taşınmaz.
    expect(page.activeElement).not.toBe(all('h2')[0]);
    await tap('Geri');
    await choose([at('Fener', 41.2, 29.1)], { name: 'ikinci.gpx' });
    expect([lines()[0], heading('h2')]).toEqual(['İKİNCİ.GPX · 1 NOKTA', []]);
  });

  it('okunamayan yeni dosya da öncekinin sonucunu bırakır', async () => {
    const app = await open();
    await add();
    await tap('Geri');
    await pick('<kml/>');
    expect(app.imported.getState()).toMatchObject({ file: null, added: null });
  });

  it('yedek geri yüklenince sonuç gider; geri çevrilen yedekte durur', async () => {
    const app = await open();
    await add();
    await tap(strings.nav.settings);
    const restore = async (content: string) => {
      const input = fileInput();
      await act(async () => {
        Object.assign(input ?? {}, { files: [{ size: content.length, text: async () => content }] });
        input?.dispatch('change');
      });
      await wait(10);
    };
    await restore('bozuk');
    expect(app.imported.getState().added).toHaveLength(9);
    await restore(serializeJournal(journal));
    expect(app.imported.getState().added).toHaveLength(9);
    await tap(strings.settings.confirm);
    expect(app.own()).toHaveLength(1);
    expect(app.imported.getState().file).toBeNull();
    await tap('Geri');
    expect([hash(), lines()]).toEqual(['#/ice-al', ['Önce bir dosya seç.']]);
    await tap(EXPORT);
    expect([hash(), backLinks()]).toEqual(['#/aktar', []]);
  });
});

describe('sonuca dönüş', () => {
  const LINK = 'Son eklediğin 9 yeri gör';
  const addAndLeave = async (points = POINTS, count = 9) => {
    await choose(points);
    await tap(`${count} yeri ekle`);
    await tap('Geri');
    expect(hash()).toBe('#/aktar');
  };

  it('sonuçtan çıkınca “İÇE AL”da, düğmenin altındadır; sonucu ve geri alma düğmesini açar; geri alınca kalkar', async () => {
    const app = await open();
    expect(backLinks()).toEqual([]);
    await choose();
    await tap('Geri');
    // Dosya seçili ama eklenmedi.
    expect([hash(), backLinks()]).toEqual(['#/aktar', []]);
    await choose();
    await tap('9 yeri ekle');
    await tap('Geri');
    expect(backLinks()).toEqual([LINK]);
    const controls = (all('section').at(-1) as FakeNode).descendants().filter(({ nodeName }) => /^(BUTTON|A)$/.test(nodeName));
    expect(controls.map((node) => node.textContent)).toEqual([CHOOSE, LINK]);
    expect(target(LINK)?.attributes.get('class')).toMatch(/\bmin-h-touch(?!-)/);
    await tap(LINK);
    expect([hash(), heading('h2'), target(OPEN_OWN) !== undefined]).toEqual(['#/ice-al', ['9 yer eklendi.'], true]);
    await tap('Geri');
    await tap(LINK);
    await tap('Bu 9 yeri geri al');
    expect(app.own()).toHaveLength(1);
    await tap('Geri');
    expect([hash(), backLinks()]).toEqual(['#/aktar', []]);
  });

  it('çift dokunuşun ikincisi açılan ekranda geri almaz', async () => {
    const app = await open();
    await addAndLeave();
    await act(async () => void target(LINK)?.dispatch('click'));
    await act(async () => void target('Bu 9 yeri geri al')?.dispatch('click'));
    expect([hash(), app.own().length]).toEqual(['#/ice-al', 10]);
    await tap('Bu 9 yeri geri al');
    expect(app.own()).toHaveLength(1);
  });

  it('geri alınabilecek yer kalmadıysa yoktur: elle silinen, kullanılan ve Rotam’da durak olan sayılmaz', async () => {
    const app = await open();
    await addAndLeave(POINTS.slice(0, 4), 2);
    expect(backLinks()).toEqual(['Son eklediğin 2 yeri gör']);
    const [tepe, pazar] = Object.keys(app.journal().own ?? {}).slice(1);
    await act(async () => app.controller.deleteOwn('yer', tepe.slice(4)));
    // Sayı sonuç başlığınınkidir.
    expect(backLinks()).toEqual(['Son eklediğin 2 yeri gör']);
    await act(async () => void (await app.prefs.editRoute((route) => ({ ...route, stops: [pazar] }))));
    expect(backLinks()).toEqual([]);
    await act(async () => void (await app.prefs.editRoute((route) => ({ ...route, stops: [] }))));
    expect(backLinks()).toHaveLength(1);
    await act(async () => void app.controller.addVisit('yer', pazar.slice(4)));
    expect(backLinks()).toEqual([]);
  });

  it('yeni dosya seçilir seçilmez kalkar; dosya okunamasa da geri gelmez', async () => {
    const app = await open();
    await addAndLeave();
    let read: (buffer: ArrayBuffer) => void = () => {};
    await pick('', { arrayBuffer: () => new Promise((resolve) => (read = resolve)) });
    expect([statusLines(), backLinks()]).toEqual([expect.arrayContaining(['Dosya okunuyor…']), []]);
    await act(async () => read(bufferOf('<kml/>')));
    await wait(10);
    expect([statusLines(), backLinks()]).toEqual([expect.arrayContaining(['Bu bir GPX dosyası değil.']), []]);
    // Eklenenler defterde durur.
    expect(app.own()).toHaveLength(10);
  });

  it('kaydetme kapalıyken ve okunamayan defterde yoktur', async () => {
    const app = await open();
    await addAndLeave();
    const { own } = app.journal();
    const [key] = Object.keys(own ?? {}).slice(1);
    const added = [{ key, info: own?.[key] as OwnPlace, index: 0 }];
    const file = { name: 'a.gpx', source: atlasFor(app.journal()), points: [] };
    for (const [notice, links] of [[undefined, 1], ['from-previous', 1], ['migration-blocked', 0], ['load-failed', 0]] as const) {
      const store = createImportStore();
      store.open(file, new Set());
      store.change({ added });
      const root = parseMarkup(
        renderToStaticMarkup(
          <JournalProvider initialState={readyState(app.journal(), notice)}>
            <PrefsProvider initialPrefs={EMPTY_PREFS}>
              <ImportProvider store={store}>
                <ExportScreen />
              </ImportProvider>
            </PrefsProvider>
          </JournalProvider>,
        ),
      );
      expect(descendants(root).filter(({ attrs }) => attrs.href === '#/ice-al').map(textOf), notice).toEqual(Array(links).fill('Son eklediğin 1 yeri gör'));
    }
  });
});

describe('uygulamada', () => {
  let unmount = () => {};
  afterEach(() => {
    unmount();
    unmount = () => {};
  });

  it('ekran ayrı parçadır: önce yalnızca başlığı çizilir, alt gezinmede etkin sekme yoktur; geri düğmesi dışa aktarma ekranını açar', async () => {
    vi.useRealTimers();
    unmount = mount(<App />, '#/ice-al');
    expect([heading('h1'), lines()]).toEqual([['Yer ekle'], []]);
    expect(all('a').filter(({ attributes }) => attributes.has('aria-current'))).toEqual([]);
    await vi.waitFor(async () => {
      await act(async () => {});
      expect(lines()).toContain('Önce bir dosya seç.');
    });
    await act(async () => void target('Geri')?.dispatch('click'));
    expect([hash(), heading('h1')]).toEqual(['#/aktar', [EXPORT]]);
  });
});
