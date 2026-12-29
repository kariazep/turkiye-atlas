// Kitap ekranının dokunuşları: anahtarlar, yazdırma anındaki belge, sonucun yazılması, girişler ve dönüş. Gerçek react-dom
// istemcisi küçük bir DOM taklidiyle çalışır; yazdırma ekranı sahtedir.
import { act } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FakeNode, mount, page } from './dom.testHelper';
import { atlasByPlate } from '../data/atlas/index.ts';
import type { BookOptions } from '../lib/book/book';
import { BOOK_OPTIONS, MARKS, markedJournal } from '../lib/book/book.testHelper';
import { createJournalController, readyState } from '../lib/journal/controller';
import { serializeJournal, type Journal } from '../lib/journal/model';
import { JournalProvider } from '../lib/journal/react';
import { SAMPLE_JOURNAL, SAMPLE_TRIP_IDS, SAMPLE_TRIP_JOURNAL } from '../lib/journal/sampleJournal.testHelper';
import { CURRENT_FILE, createJournalStorage, createMemoryAdapter } from '../lib/journal/storage';
import { NavigationProvider, useNavigation } from '../lib/navigation';
import { PREFS_FILE, createPrefsController } from '../lib/prefs/controller';
import { PrefsProvider } from '../lib/prefs/react';
import { formatRoute } from '../lib/route';
import { strings } from '../strings';
import { fromFake, type Element } from './a11yRules.testHelper';
import { BookScreen } from './BookScreen';
import { TripScreen } from './TripScreen';
import { YearScreen } from './YearScreen';

const text = strings.book;
let cleanup = () => {};

beforeEach(() => {
  vi.useFakeTimers({ now: new Date(2026, 11, 23, 12) });
});
afterEach(() => {
  cleanup();
  cleanup = () => {};
  vi.useRealTimers();
});

type Print = (jobName: string) => Promise<void>;

function Current({ print }: { print: Print }) {
  const { route } = useNavigation();
  switch (route.name) {
    case 'bookYear':
    case 'bookTrip':
      return <BookScreen key={formatRoute(route)} route={route} print={print} />;
    case 'trip':
      return <TripScreen id={route.id} />;
    default:
      return <YearScreen year={2026} />;
  }
}

const YEAR_HASH = '#/kitap/yil/2026';

function open(print: Print, hash = YEAR_HASH, journal: Journal = SAMPLE_JOURNAL) {
  cleanup = mount(
    <JournalProvider initialState={readyState(journal)}>
      <NavigationProvider>
        <Current print={print} />
      </NavigationProvider>
    </JournalProvider>,
    hash,
  );
}

const target = (name: string) =>
  page.descendants().find((node) => /^(BUTTON|A)$/.test(node.nodeName) && [node.textContent, node.attributes.get('aria-label')].includes(name)) as FakeNode;
const tap = (name: string) =>
  act(async () => {
    target(name).focus();
    target(name).dispatch('click');
  });
const status = () => page.descendants().filter(({ attributes }) => attributes.get('role') === 'status' && attributes.has('aria-live'));

describe('yazdırma', () => {
  it('işi “Türkiye Atlası 2026” adıyla açar; açılınca bunu yazar, odak düğmede kalır', async () => {
    const print = vi.fn<Print>(async () => {});
    open(print);
    const [line] = status();
    expect(line.textContent).toBe('');
    await tap(text.print);
    expect(print.mock.calls).toEqual([['Türkiye Atlası 2026']]);
    expect(line.textContent).toBe('Yazdırma ekranı açıldı.');
    // Aynı canlı bölge: sökülüp yeniden kurulan bölge okunmazdı.
    expect(status()).toEqual([line]);
    expect(page.activeElement).toBe(target(text.print));
  });

  it('eklenti yoksa, reddederse ya da hata fırlatırsa nedeni yazar; düğme yeniden kullanılır', async () => {
    const failures: Print[] = [
      () => Promise.reject(Object.assign(new Error('Yazdırma hizmeti yok'), { code: 'print-unavailable' })),
      () => Promise.reject(new Error('"AtlasPrint" plugin is not implemented on android')),
      () => {
        throw new Error('köprü yok');
      },
    ];
    const print = vi.fn<Print>(async () => {});
    failures.forEach((failure) => print.mockImplementationOnce(failure));
    open(print);
    for (const [index] of failures.entries()) {
      await tap(text.print);
      expect(status()[0].textContent, String(index)).toBe('Yazdırma ekranı açılamadı. Telefonunda yazdırma hizmeti kapalı olabilir.');
      expect(target(text.print).attributes.has('aria-disabled')).toBe(false);
    }
    await tap(text.print);
    expect(print).toHaveBeenCalledTimes(4);
    expect(status()[0].textContent).toBe(text.opened);
  });

  it('iş sürerken ikinci dokunuş ikinci çağrı yapmaz; önceki sonuç silinir', async () => {
    let finish = () => {};
    const print = vi.fn<Print>(async () => {});
    open(print);
    await tap(text.print);
    print.mockImplementationOnce(() => new Promise((resolve) => (finish = resolve)));
    await act(async () => {
      // İki dokunuş aynı çizimin içinde: ikincisi düğme değişmeden gelir.
      target(text.print).dispatch('click');
      target(text.print).dispatch('click');
    });
    await tap(text.print);
    expect(print).toHaveBeenCalledTimes(2);
    expect(status()[0].textContent).toBe('');
    expect(target(text.print).attributes.get('aria-disabled')).toBe('true');
    // Pasif düğme odağını düşürmez.
    expect(target(text.print).attributes.has('disabled')).toBe(false);
    await act(async () => finish());
    expect(status()[0].textContent).toBe(text.opened);
    expect(target(text.print).attributes.has('aria-disabled')).toBe(false);
  });
});

const { karadeniz } = SAMPLE_TRIP_IDS;
const TRIP_HASH = `#/kitap/gezi/${MARKS.tripId}`;
const LABELS: Record<keyof BookOptions, string> = { notes: 'Notlarım', companions: 'Kiminle', narrative: 'Atlasın anlatımı' };
const switches = () => page.descendants().filter(({ attributes }) => attributes.get('role') === 'switch');
const switchOf = (label: string) => switches().find((node) => node.textContent.startsWith(label)) as FakeNode;
const states = () => switches().map((node) => [node.attributes.get('aria-checked'), node.textContent]);
const flip = (option: keyof BookOptions) =>
  act(async () => {
    switchOf(LABELS[option]).focus();
    switchOf(LABELS[option]).dispatch('click');
  });

// Kâğıda giden öğeler, belgedeki sırayla: ad, bütün öznitelikler ve metin. Baskıda gizlenen öğe içindekilerle atlanır.
const printed = (node: Element | string): string[] => {
  if (typeof node === 'string') {
    return [node];
  }
  const { tag, attrs, children } = node;
  return (attrs.class ?? '').split(' ').includes('print:hidden') ? [] : [`<${tag} ${JSON.stringify(attrs)}>`, ...children.flatMap(printed)];
};
const printedPage = () => printed(fromFake(page.body)).join('\n');
// Gizlenenler dahil belgenin tamamı.
const wholePage = () => page.descendants().flatMap(({ nodeValue, attributes }) => [nodeValue ?? '', ...attributes.values()]).join('\n');

const NOTES = [MARKS.visitNote, MARKS.secondNote, MARKS.ownVisitNote, MARKS.tripNote];
const COMPANIONS = [MARKS.companion, MARKS.ownCompanion];
const NARRATIVE = atlasByPlate[61].places[0].why;

describe('anahtarlar', () => {
  it('açıklaması durumla değişir, odak anahtarda kalır; sayısı kapanıp açılınca aynıdır', async () => {
    for (const hash of [YEAR_HASH, TRIP_HASH]) {
      open(async () => {}, hash, markedJournal());
      const first = states();
      expect(first).toEqual([
        ['true', 'Notlarım4 notun kitaba girer'],
        ['false', 'KiminleKiminle bilgisi kitaba girmez'],
        ['false', 'Atlasın anlatımıYalnızca kendi yazdıkların basılır'],
      ]);
      await flip('notes');
      expect(page.activeElement).toBe(switchOf('Notlarım'));
      await flip('companions');
      await flip('narrative');
      expect(states()).toEqual([
        ['false', 'NotlarımNotların kitaba girmez'],
        ['true', 'Kiminle3 ziyarette yazılı'],
        ['true', 'Atlasın anlatımıKayıtların kısa anlatımı da basılır'],
      ]);
      await flip('notes');
      await flip('companions');
      await flip('narrative');
      expect(states()).toEqual(first);
      cleanup();
    }
    cleanup = () => {};
  });

  it('yazdırma çağrısı anındaki belge son durumu taşır: kapalı anahtarın bilgisi belgenin hiçbir yerinde yoktur', async () => {
    for (const hash of [YEAR_HASH, TRIP_HASH]) {
      const documents: { paper: string; whole: string }[] = [];
      open(async () => void documents.push({ paper: printedPage(), whole: wholePage() }), hash, markedJournal());
      const shown = { notes: true, companions: false, narrative: false };
      for (const wanted of BOOK_OPTIONS) {
        for (const option of ['notes', 'companions', 'narrative'] as const) {
          if (shown[option] !== wanted[option]) {
            await flip(option);
            shown[option] = wanted[option];
          }
        }
        await tap(text.print);
        const { paper, whole } = documents.at(-1) as (typeof documents)[number];
        const at = `${hash} ${JSON.stringify(wanted)}`;
        for (const [list, on] of [[NOTES, wanted.notes], [COMPANIONS, wanted.companions], [[NARRATIVE], wanted.narrative]] as const) {
          for (const item of list) {
            expect([paper.includes(item), whole.includes(item)], `${at} ${item}`).toEqual([on, on]);
          }
        }
        expect(paper).toContain(text.colophon(wanted.narrative));
        for (const secret of MARKS.never) {
          expect(whole, at).not.toContain(secret);
        }
        // Anahtar, düğme ve açıklama kâğıda geçmez.
        for (const hidden of [...Object.values(LABELS), text.print, text.hint]) {
          expect([paper.includes(hidden), whole.includes(hidden)], hidden).toEqual([false, true]);
        }
      }
      expect(documents).toHaveLength(8);
      cleanup();
    }
    cleanup = () => {};
  });

  it('kapalı anahtarla basılan belge, o bilgi hiç yazılmamış defterinkiyle harfi harfine aynıdır', async () => {
    const paperOf = async (hash: string, journal: Journal, off: (keyof BookOptions)[] = []) => {
      let paper = '';
      open(async () => void (paper = printedPage()), hash, journal);
      for (const option of off) {
        await flip(option);
      }
      await tap(text.print);
      cleanup();
      cleanup = () => {};
      return paper;
    };
    for (const hash of [YEAR_HASH, TRIP_HASH]) {
      const full = await paperOf(hash, markedJournal());
      expect(full).toContain(MARKS.visitNote);
      // “Kiminle” kapalı gelir; açılınca adlar kâğıda geçer.
      expect(full).not.toContain(MARKS.companion);
      expect(await paperOf(hash, markedJournal(), ['companions'])).toContain(MARKS.companion);
      expect(await paperOf(hash, markedJournal(), ['notes'])).toBe(await paperOf(hash, markedJournal({ notes: false })));
      expect(full).toBe(await paperOf(hash, markedJournal({ companions: false })));
      expect(await paperOf(hash, markedJournal(), ['notes'])).toBe(await paperOf(hash, markedJournal({ notes: false, companions: false })));
      expect(await paperOf(hash, markedJournal(), ['notes', 'notes', 'companions', 'companions', 'narrative', 'narrative'])).toBe(full);
    }
  });

  it('saklanmaz: ekran yeniden açılınca baştaki hâliyle gelir, defterin ve ayarların dosyası değişmez', async () => {
    const files = createMemoryAdapter({ [CURRENT_FILE]: serializeJournal(markedJournal()) });
    const prefsFile = createMemoryAdapter({ [PREFS_FILE]: JSON.stringify({ schemaVersion: 1, introSeen: true }) });
    const writes = [files, prefsFile].flatMap((adapter) => [vi.spyOn(adapter, 'writeText'), vi.spyOn(adapter, 'rename'), vi.spyOn(adapter, 'remove')]);
    const contents = () => [files, prefsFile].map((adapter) => [...adapter.files]);
    const before = contents();
    const prefs = createPrefsController(prefsFile);
    await prefs.load();
    const controller = createJournalController({ storage: createJournalStorage(files), initialState: readyState(markedJournal()) });
    const unmount = mount(
      <JournalProvider controller={controller}>
        <PrefsProvider controller={prefs}>
          <NavigationProvider>
            <Current print={async () => {}} />
          </NavigationProvider>
        </PrefsProvider>
      </JournalProvider>,
      '#/ozet/2026',
    );
    cleanup = () => {
      unmount();
      controller.dispose();
    };
    await tap('Kitabını hazırla');
    const first = states();
    for (const option of ['notes', 'companions', 'narrative'] as const) {
      await flip(option);
    }
    expect(states()).not.toEqual(first);
    await tap(text.print);
    await tap('Geri');
    await tap('Kitabını hazırla');
    expect(states()).toEqual(first);
    await act(async () => void (await vi.advanceTimersByTimeAsync(60_000)));
    expect(contents()).toEqual(before);
    expect(writes.map(({ mock }) => mock.calls.length)).toEqual(writes.map(() => 0));
  });

  it('anahtar değişince önceki yazdırmanın sonucu silinir; yazdırma sürerken değişse de ikinci iş açılmaz', async () => {
    let finish = () => {};
    const print = vi.fn<Print>(async () => {});
    open(print, YEAR_HASH, markedJournal());
    await tap(text.print);
    expect(status()[0].textContent).toBe(text.opened);
    await flip('narrative');
    expect(status()[0].textContent).toBe('');
    print.mockImplementationOnce(() => new Promise((resolve) => (finish = resolve)));
    await tap(text.print);
    await flip('notes');
    await tap(text.print);
    expect(print).toHaveBeenCalledTimes(2);
    await act(async () => finish());
    expect(status()[0].textContent).toBe(text.opened);
  });
});

describe('girişler', () => {
  it('yıl özetindeki “Kitabını hazırla” yılın kitabını açar, geri düğmesi yıl özetine döner', async () => {
    open(async () => {}, '#/ozet/2026');
    await tap('Kitabını hazırla');
    expect(window.location.hash).toBe(YEAR_HASH);
    expect(target(text.print)).toBeDefined();
    await tap('Geri');
    expect(window.location.hash).toBe('#/ozet/2026');
  });

  it('gezi sayfasındaki “Kitabını hazırla” gezinin kitabını açar, geri düğmesi geziye döner; işin adı gezininkidir', async () => {
    const print = vi.fn<Print>(async () => {});
    open(print, `#/gezi/${karadeniz}`, SAMPLE_TRIP_JOURNAL);
    await tap('Kitabını hazırla');
    expect(window.location.hash).toBe(`#/kitap/gezi/${karadeniz}`);
    await tap(text.print);
    expect(print.mock.calls).toEqual([['Karadeniz 2026']]);
    await tap('Geri');
    expect(window.location.hash).toBe(`#/gezi/${karadeniz}`);
  });

  it('doğrudan adresle açılan kitabın geri düğmesi yıl özetine ya da geziye çıkar', async () => {
    for (const [hash, parent] of [[YEAR_HASH, '#/ozet/2026'], [`#/kitap/gezi/${karadeniz}`, `#/gezi/${karadeniz}`]]) {
      open(async () => {}, hash, SAMPLE_TRIP_JOURNAL);
      await tap('Geri');
      expect(window.location.hash).toBe(parent);
      cleanup();
    }
    cleanup = () => {};
  });
});
