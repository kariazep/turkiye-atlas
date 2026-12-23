// Paylaşım kartı ekranının dokunuşları: kart seçimi, çizimin sırası ve hatası, görselin gönderilmesi, girişler ve geri
// dönüş. Gerçek react-dom istemcisi küçük bir DOM taklidiyle çalışır; çizici ve paylaşma menüsü sahtedir.
import { act } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FakeNode, mount, page } from './dom.testHelper';
import { all, choose, nameOf } from './app.testHelper';
import { App } from '../App';
import { createJournalController, readyState, type JournalNotice } from '../lib/journal/controller';
import { serializeJournal, type Journal } from '../lib/journal/model';
import { JournalProvider } from '../lib/journal/react';
import { SAMPLE_TRIP_IDS, SAMPLE_TRIP_JOURNAL, journalWith, recordKeys, visitsOf } from '../lib/journal/sampleJournal.testHelper';
import { CURRENT_FILE, createJournalStorage, createMemoryAdapter } from '../lib/journal/storage';
import { NavigationProvider, useNavigation } from '../lib/navigation';
import type { CardContent } from '../lib/share/cardContent';
import type { ExportOutcome, ShareFile } from '../lib/share/shareFile';
import { CardScreen } from './CardScreen';
import { MapScreen } from './MapScreen';
import { TripScreen } from './TripScreen';
import { YearScreen } from './YearScreen';

// Uygulamanın bütünü örnek defterle açılır: depo, bellekteki dosyadan okur.
vi.mock('../lib/journal/capacitorStorage', () => ({
  createPlatformJournalStorage: () => createJournalStorage(createMemoryAdapter({ [CURRENT_FILE]: serializeJournal(SAMPLE_TRIP_JOURNAL) })),
}));

const fake = vi.hoisted(() => ({
  draw: null as unknown as (content: CardContent) => Promise<Uint8Array>,
  share: null as unknown as (file: ShareFile) => Promise<ExportOutcome>,
}));
vi.mock('../lib/share/cardPainter', () => ({ renderCard: (content: CardContent) => fake.draw(content) }));
vi.mock('../lib/share/shareFile', () => ({ platformShareDeps: () => ({}), shareFile: (file: ShareFile) => fake.share(file) }));

const { karadeniz, kapadokya } = SAMPLE_TRIP_IDS;
const DONE = 'Dosya, seçtiğin uygulamaya verildi.';
const WAITING = 'Kart hazırlanıyor…';

// Kartın sahte PNG'si: başlığı, bayt olarak.
const pngOf = ({ title }: Pick<CardContent, 'title'>) => new TextEncoder().encode(title);
const textIn = (bytes: Uint8Array) => new TextDecoder().decode(bytes);

// Bellekteki görsel adresleri: adres → içeriği; bırakılan adres çıkar.
let blobs: Map<string, Blob>;
let created: number;
let sent: ShareFile[];
let cleanup: (() => void)[] = [];

beforeEach(() => {
  vi.useFakeTimers({ now: new Date(2026, 11, 23, 12) });
  blobs = new Map();
  created = 0;
  sent = [];
  vi.spyOn(URL, 'createObjectURL').mockImplementation((blob) => {
    created += 1;
    const url = `blob:kart-${created}`;
    blobs.set(url, blob as Blob);
    return url;
  });
  vi.spyOn(URL, 'revokeObjectURL').mockImplementation((url) => {
    // Aynı adres iki kez bırakılmaz.
    expect(blobs.delete(url), url).toBe(true);
  });
  vi.spyOn(console, 'error').mockImplementation((...args) => {
    throw new Error(args.map(String).join(' '));
  });
  fake.draw = async (content) => pngOf(content);
  fake.share = async (file) => {
    sent.push(file);
    return 'shared';
  };
});
afterEach(() => {
  cleanup.forEach((run) => run());
  cleanup = [];
  expect(blobs.size, 'bırakılmayan görsel adresi').toBe(0);
  vi.restoreAllMocks();
  vi.useRealTimers();
});

function Current() {
  const { route } = useNavigation();
  switch (route.name) {
    case 'map':
      return <MapScreen />;
    case 'year':
      return <YearScreen year={route.year} />;
    case 'trip':
      return <TripScreen id={route.id} />;
    case 'cardMap':
    case 'cardYear':
    case 'cardTrip':
      return <CardScreen route={route} />;
    default:
      return null;
  }
}

async function open(hash: string, journal: Journal = SAMPLE_TRIP_JOURNAL, notice?: JournalNotice) {
  const controller = createJournalController({ storage: createJournalStorage(createMemoryAdapter()), initialState: readyState(journal, notice) });
  const unmount = mount(
    <JournalProvider controller={controller}>
      <NavigationProvider>
        <Current />
      </NavigationProvider>
    </JournalProvider>,
    hash,
  );
  const close = () => {
    unmount();
    cleanup = cleanup.filter((run) => run !== close);
  };
  cleanup.push(close, controller.dispose);
  await act(async () => {});
  return { controller, close };
}

const hash = () => window.location.hash;
const target = (name: string) => page.descendants().find((node) => /^(BUTTON|A)$/.test(node.nodeName) && nameOf(node) === name) as FakeNode;
const tap = (name: string) =>
  act(async () => {
    expect(target(name), name).toBeDefined();
    target(name).focus();
    target(name).dispatch('click');
  });
// Önizlenen görsel: içeriği (kartın başlığı) ve okunuşu; hazırlanıyorsa ya da çizilemediyse undefined.
const image = () => page.querySelector('img') as FakeNode | null;
async function preview() {
  const blob = blobs.get(image()?.attributes.get('src') ?? '');
  return blob && textIn(new Uint8Array(await blob.arrayBuffer()));
}
const lines = () => all('p').map(({ textContent }) => textContent);
// Sonucun canlı bölgesi (alt çubuklarınki aria-live taşımaz).
const status = () => page.descendants().filter(({ attributes }) => attributes.get('role') === 'status' && attributes.has('aria-live'));
const inactive = () => target('Paylaş').attributes.get('aria-disabled') === 'true';

// Çizimler elle bitirilir; sırayla, içeriğin başlığıyla.
function holdDrawings() {
  const pending: { title: string; finish: () => void; fail: () => void }[] = [];
  fake.draw = (content) =>
    new Promise((resolve, reject) => {
      pending.push({ title: content.title, finish: () => resolve(pngOf(content)), fail: () => reject(new Error('çizilemedi')) });
    });
  return pending;
}

describe('kart seçimi', () => {
  it('çipler en yeni yılı ve başlangıcı en yeni geziyi, listeler seçileni açar; geçmişe giriş eklenmez', async () => {
    await open('#/harita');
    await tap('Haritamı paylaş');
    expect([hash(), await preview()]).toEqual(['#/paylas/haritam', 'Haritam']);
    await tap('Yılım');
    expect([hash(), await preview()]).toEqual(['#/paylas/yil/2026', '2026']);
    await choose('2025');
    expect([hash(), await preview()]).toEqual(['#/paylas/yil/2025', '2025']);
    await tap('Gezim');
    expect([hash(), await preview()]).toEqual([`#/paylas/gezi/${karadeniz}`, 'Karadeniz 2026']);
    await choose('Kapadokya');
    expect([hash(), await preview()]).toEqual([`#/paylas/gezi/${kapadokya}`, 'Kapadokya']);
    await tap('Geri');
    expect(hash()).toBe('#/harita');
  });

  it('seçim odağı düşürmez ve ekranı kaydırmaz', async () => {
    const scroll = vi.spyOn(window, 'scrollTo');
    await open('#/paylas/haritam');
    await tap('Yılım');
    expect(page.activeElement === target('Yılım')).toBe(true);
    const [select] = all('select');
    await choose('2025');
    expect(all('select')[0] === select).toBe(true);
    expect(scroll).not.toHaveBeenCalled();
  });

  it('seçili çip açık olan yılı değiştirmez; kaydı olmayan yıldan ve bilinmeyen geziden en yenisine götürür', async () => {
    const draw = vi.fn(fake.draw);
    fake.draw = draw;
    await open('#/paylas/yil/2025');
    await tap('Yılım');
    expect(hash()).toBe('#/paylas/yil/2025');
    expect(draw).toHaveBeenCalledTimes(1);
    for (const [from, chip, to] of [['#/paylas/yil/1999', 'Yılım', '#/paylas/yil/2026'], ['#/paylas/gezi/gyoktur00', 'Gezim', `#/paylas/gezi/${karadeniz}`]]) {
      cleanup.splice(0).forEach((run) => run());
      await open(from);
      expect(image()).toBeNull();
      await tap(chip);
      expect(hash()).toBe(to);
      expect(image()).not.toBeNull();
    }
  });
});

describe('girişler ve geri', () => {
  it.each([
    ['#/harita', 'Haritamı paylaş', '#/paylas/haritam'],
    ['#/ozet/2025', 'Kartını paylaş', '#/paylas/yil/2025'],
    [`#/gezi/${kapadokya}`, 'Kartını paylaş', `#/paylas/gezi/${kapadokya}`],
  ])('%s: düğme kendi kartını açar, geri düğmesi döner', async (from, button, to) => {
    await open(from);
    await tap(button);
    expect(hash()).toBe(to);
    await tap('Geri');
    expect(hash()).toBe(from);
  });

  it.each([
    ['#/paylas/haritam', '#/harita'],
    ['#/paylas/yil/2025', '#/ozet/2025'],
    [`#/paylas/gezi/${kapadokya}`, `#/gezi/${kapadokya}`],
  ])('doğrudan açılan %s geri düğmesiyle üst ekranına çıkar', async (from, parent) => {
    await open(from);
    await tap('Geri');
    expect(hash()).toBe(parent);
  });
});

describe('önizleme', () => {
  it('görselin okunuşu kartın bütün sayılarını taşır', async () => {
    const cases = [
      ['#/paylas/haritam', 'Haritam kartı: 15 il, 65 yer, 44 lezzet, 4 mekân, 6 damga.'],
      ['#/paylas/yil/2026', '2026 kartı: 10 il, 8 yeni il, 37 yer, 25 lezzet, 4 damga.'],
      [`#/paylas/gezi/${karadeniz}`, 'Karadeniz 2026 kartı: 3 gün, 3 il, 11 yer, 7 lezzet.'],
    ];
    for (const [address, spoken] of cases) {
      const { close } = await open(address);
      expect(image()?.attributes.get('alt')).toBe(spoken);
      expect(image()?.attributes.get('class')?.split(' ')).toContain('aspect-4/5');
      close();
    }
  });

  it('seçim hızla değişince önceki çizimin sonucu ekrana gelmez', async () => {
    const pending = holdDrawings();
    await open('#/paylas/yil/2026');
    await choose('2025');
    await tap('Haritam');
    expect(pending.map(({ title }) => title)).toEqual(['2026', '2025', 'Haritam']);
    expect(lines()).toContain(WAITING);
    // Önce beklenen, sonra eskiler biter; eskisinin hatası da yazılmaz.
    await act(async () => pending[0].finish());
    expect([image(), created]).toEqual([null, 0]);
    await act(async () => pending[2].finish());
    expect(await preview()).toBe('Haritam');
    await act(async () => pending[1].fail());
    expect(await preview()).toBe('Haritam');
    expect(created).toBe(1);
  });

  it('kart değişince önceki görsel hemen kalkar ve adresi bırakılır', async () => {
    const pending = holdDrawings();
    await open('#/paylas/yil/2026');
    await act(async () => pending[0].finish());
    expect([...blobs.keys()]).toEqual(['blob:kart-1']);
    await choose('2025');
    expect([image(), blobs.size, inactive()]).toEqual([null, 0, true]);
    expect(lines()).toContain(WAITING);
    await act(async () => pending[1].finish());
    expect(await preview()).toBe('2025');
    // Aynı karta dönünce yeniden çizilir: bırakılmış adres kullanılmaz.
    await choose('2026');
    await act(async () => pending[2].finish());
    expect(await preview()).toBe('2026');
  });

  it('ekrandan çıkınca bekleyen çizim hiçbir şey yazmaz, görselin adresi bırakılır', async () => {
    const pending = holdDrawings();
    const first = await open('#/paylas/haritam');
    first.close();
    await act(async () => pending[0].finish());
    expect(created).toBe(0);
    const second = await open('#/paylas/haritam');
    await act(async () => pending[1].finish());
    expect(blobs.size).toBe(1);
    second.close();
    expect(blobs.size).toBe(0);
  });

  it('defter değişince kart yeniden çizilir; paylaşılacak kayıt kalmazsa cümlesi yazar', async () => {
    const [place, second] = recordKeys(23, 'yer');
    const { controller } = await open('#/paylas/haritam', journalWith({ [place]: ['2026-05-01'], [second]: ['2026-05-01'] }));
    expect(image()?.attributes.get('alt')).toBe('Haritam kartı: 1 il, 2 yer.');
    await act(async () => controller.removeVisit('yer', place.slice(4), 0));
    expect(image()?.attributes.get('alt')).toBe('Haritam kartı: 1 il, 1 yer.');
    // “Geri al” çubuğu gibi, dokunulan düğme kaybolduysa odak boşta kalmaz.
    expect(page.activeElement.nodeName).toBe('MAIN');
    await act(async () => controller.removeVisit('yer', second.slice(4), 0));
    expect([image(), blobs.size]).toEqual([null, 0]);
    expect(lines()).toEqual(['Paylaşılacak kaydın yok.']);
  });
});

describe('çizim hatası', () => {
  it('“Kart çizilemedi.” ve “Yeniden dene” yazar, “Paylaş” yoktur; yeniden denenince çizer', async () => {
    const failures = [
      () => Promise.reject(new Error('yazı tipi değişkeni yok')),
      () => {
        throw new Error('canvas yok');
      },
    ];
    const draw = vi.fn(fake.draw);
    failures.forEach((failure) => draw.mockImplementationOnce(failure));
    fake.draw = draw;
    await open('#/paylas/haritam');
    for (const attempt of [1, 2]) {
      expect(draw).toHaveBeenCalledTimes(attempt);
      expect(lines()).toEqual(['Kart çizilemedi.']);
      expect([image(), target('Paylaş')]).toEqual([null, undefined]);
      const frame = target('Yeniden dene').parentNode;
      expect(frame?.attributes.get('class')?.split(' ')).toContain('aspect-4/5');
      await tap('Yeniden dene');
    }
    expect(await preview()).toBe('Haritam');
    expect(inactive()).toBe(false);
    // Düğme kayboldu; odak onun durduğu çerçevededir.
    expect(page.activeElement === image()?.parentNode).toBe(true);
  });

  it('yeniden denerken hazırlandığını yazar; hata başka karta geçince kalmaz', async () => {
    const pending = holdDrawings();
    await open('#/paylas/yil/2026');
    await act(async () => pending[0].fail());
    await tap('Yeniden dene');
    expect(lines()).toContain(WAITING);
    expect(inactive()).toBe(true);
    await act(async () => pending[1].fail());
    expect(lines()).toEqual(['Kart çizilemedi.']);
    await choose('2025');
    expect(lines()).toContain(WAITING);
    await act(async () => pending[2].finish());
    expect(await preview()).toBe('2025');
  });
});

describe('“Paylaş”', () => {
  it('önizlenen görselin baytlarını, kartın adıyla gönderir', async () => {
    const drawn: Uint8Array[] = [];
    fake.draw = async (content) => {
      const bytes = pngOf(content);
      drawn.push(bytes);
      return bytes;
    };
    await open('#/paylas/haritam');
    for (const [index, [select, name, title]] of ([
      [undefined, 'turkiye-atlasi-haritam-2026-12-23.png', 'Haritam'],
      ['Yılım', 'turkiye-atlasi-2026.png', '2026'],
      ['Gezim', 'turkiye-atlasi-karadeniz-2026.png', 'Karadeniz 2026'],
    ] as const).entries()) {
      if (select) {
        await tap(select);
      }
      await tap('Paylaş');
      const { content, ...rest } = sent[index];
      expect(rest).toEqual({ name, title: `Türkiye Atlası: ${title}`, dialogTitle: 'Kartı nereye göndereceğini seç' });
      expect(content).toMatchObject({ kind: 'binary', mimeType: 'image/png' });
      // Yeniden çizilmez: gönderilen, önizlemesi yapılan çizimin kendisidir.
      expect(content.kind === 'binary' && content.bytes).toBe(drawn[index]);
      expect(await preview()).toBe(textIn(drawn[index]));
      expect([...blobs.values()].map(({ type }) => type)).toEqual(['image/png']);
    }
    expect(drawn).toHaveLength(3);
  });

  it('adı harf ve rakam taşımayan gezinin dosyası “gezi”dir', async () => {
    await open(`#/paylas/gezi/${karadeniz}`, journalWith(visitsOf(23, 'yer', ['2026-05-01']), { trips: { [karadeniz]: { name: '🏔️', start: '2026-05-01', end: '2026-05-02' } } }));
    await tap('Paylaş');
    expect(sent[0]).toMatchObject({ name: 'turkiye-atlasi-gezi.png', title: 'Türkiye Atlası: 🏔️' });
  });

  it('sonucu düğmenin altındaki canlı bölgeye yazar; iptalde hiçbir şey yazmaz, odak düğmede kalır', async () => {
    const outcomes: [() => Promise<ExportOutcome>, string][] = [
      [async () => 'shared', DONE],
      [async () => 'cancelled', ''],
      [() => Promise.reject(new Error('dosya yazılamadı')), 'Dosya hazırlanamadı. Yeniden dene.'],
      [async () => 'downloaded', 'Dosya indirildi.'],
    ];
    await open('#/paylas/haritam');
    const [region] = status();
    expect(region.textContent).toBe('');
    for (const [outcome, text] of outcomes) {
      fake.share = outcome;
      await tap('Paylaş');
      expect([status().length, status()[0] === region]).toEqual([1, true]);
      expect(region.textContent).toBe(text);
      expect(page.activeElement === target('Paylaş')).toBe(true);
      expect(inactive()).toBe(false);
    }
    expect(await preview()).toBe('Haritam');
  });

  it('hazırlanırken ve iş sürerken etkin değildir; ikinci dokunuş ikinci paylaşma açmaz', async () => {
    const pending = holdDrawings();
    await open('#/paylas/haritam');
    expect(inactive()).toBe(true);
    await tap('Paylaş');
    expect(sent).toEqual([]);
    await act(async () => pending[0].finish());
    expect(inactive()).toBe(false);
    let finish: (outcome: ExportOutcome) => void = () => {};
    const share = vi.fn(() => new Promise<ExportOutcome>((resolve) => (finish = resolve)));
    fake.share = share;
    await act(async () => {
      target('Paylaş').dispatch('click');
      target('Paylaş').dispatch('click');
    });
    await tap('Paylaş');
    expect(share).toHaveBeenCalledTimes(1);
    expect([inactive(), target('Paylaş').attributes.has('disabled')]).toEqual([true, false]);
    await act(async () => finish('shared'));
    expect([inactive(), status()[0].textContent]).toEqual([false, DONE]);
  });

  it('başka karta geçince önceki kartın sonucu kalmaz; iş sürerken geçilirse de yazmaz', async () => {
    await open('#/paylas/haritam');
    await tap('Paylaş');
    expect(status()[0].textContent).toBe(DONE);
    await tap('Yılım');
    expect(status().map(({ textContent }) => textContent)).toEqual(['']);
    let finish: (outcome: ExportOutcome) => void = () => {};
    fake.share = () => new Promise<ExportOutcome>((resolve) => (finish = resolve));
    await tap('Paylaş');
    await choose('2025');
    expect(inactive()).toBe(true);
    await act(async () => finish('shared'));
    expect([inactive(), status()[0].textContent]).toEqual([false, '']);
  });

  it('defteri değiştirmez', async () => {
    const { controller } = await open('#/paylas/haritam', SAMPLE_TRIP_JOURNAL, 'from-previous');
    await tap('Gezim');
    await tap('Paylaş');
    expect(controller.getState().journal).toBe(SAMPLE_TRIP_JOURNAL);
  });
});

describe('uygulamada', () => {
  async function openApp(address: string) {
    cleanup.push(mount(<App />, address));
    vi.useRealTimers();
    await vi.waitFor(async () => {
      await act(async () => {});
      expect(image()).not.toBeNull();
    });
  }

  it('ekran yüklenir; kart değişince sökülüp yeniden kurulmaz, odak çipte kalır', async () => {
    await openApp('#/paylas/haritam');
    const [heading] = all('h1');
    await tap('Yılım');
    await tap('Gezim');
    expect(all('h1')[0] === heading).toBe(true);
    expect(page.activeElement === target('Gezim')).toBe(true);
    expect([hash(), await preview()]).toEqual([`#/paylas/gezi/${karadeniz}`, 'Karadeniz 2026']);
  });
});
