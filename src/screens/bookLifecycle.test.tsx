// Kitap ekranının dokunuşları: yazdırma, sonucun yazılması, yıl özetinden gidiş ve dönüş. Gerçek react-dom istemcisi küçük
// bir DOM taklidiyle çalışır; yazdırma ekranı sahtedir.
import { act } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FakeNode, mount, page } from './dom.testHelper';
import { readyState } from '../lib/journal/controller';
import { JournalProvider } from '../lib/journal/react';
import { SAMPLE_JOURNAL } from '../lib/journal/sampleJournal.testHelper';
import { NavigationProvider, useNavigation } from '../lib/navigation';
import { strings } from '../strings';
import { BookScreen } from './BookScreen';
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
  return route.name === 'bookYear' ? <BookScreen year={route.year} print={print} /> : <YearScreen year={2026} />;
}

function open(print: Print, hash = '#/kitap/yil/2026') {
  cleanup = mount(
    <JournalProvider initialState={readyState(SAMPLE_JOURNAL)}>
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

describe('yıl özetinden', () => {
  it('“PDF olarak yazdır” kapağı açar, geri düğmesi yıl özetine döner', async () => {
    open(async () => {}, '#/ozet/2026');
    await tap('PDF olarak yazdır');
    expect(window.location.hash).toBe('#/kitap/yil/2026');
    expect(target(text.print)).toBeDefined();
    await tap('Geri');
    expect(window.location.hash).toBe('#/ozet/2026');
  });

  it('doğrudan adresle açılan kapağın geri düğmesi de yıl özetine çıkar', async () => {
    open(async () => {});
    await tap('Geri');
    expect(window.location.hash).toBe('#/ozet/2026');
  });
});
