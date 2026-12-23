// Ayrı parça olarak yüklenen ekran: yüklenirken yalnızca başlık, yüklenemezse verilen metin. Gerçek react-dom istemcisi
// küçük bir DOM taklidiyle çalışır.
import { act, type ComponentType } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { mount, page } from '../screens/dom.testHelper';
import { lazyScreen } from './lazyScreen';

type Props = { year: number };
const FAILED = 'Açılamadı.';
const Content = ({ year }: Props) => <h1>{`İçerik ${year}`}</h1>;
const build = (load: () => Promise<ComponentType<Props>>) => lazyScreen(load, { title: ({ year }) => <h1>{year}</h1>, failed: FAILED });
const titles = () => page.descendants().filter(({ nodeName }) => nodeName === 'H1').map((node) => node.textContent);
const alerts = () => page.descendants().filter(({ attributes }) => attributes.get('role') === 'alert').map((node) => node.textContent);

let unmount = () => {};
afterEach(() => {
  unmount();
  unmount = () => {};
});

describe('lazyScreen', () => {
  it('kod yüklenirken yalnızca başlık görünür, yüklenince ekran gelir', async () => {
    let finish: (value: ComponentType<Props>) => void = () => {};
    const Lazy = build(() => new Promise((resolve) => (finish = resolve)));
    unmount = mount(<Lazy year={2026} />);
    expect(titles()).toEqual(['2026']);
    expect(page.querySelector('main')?.descendants().filter(({ nodeName }) => /^(P|H2|UL|DL)$/.test(nodeName))).toEqual([]);
    await act(async () => finish(Content));
    expect(titles()).toEqual(['İçerik 2026']);
    expect(alerts()).toEqual([]);
  });

  it('bir kez yüklenen ekran sonraki açılışta beklemeden gelir', async () => {
    const load = vi.fn(async () => Content);
    const Lazy = build(load);
    unmount = mount(<Lazy year={2026} />);
    await act(async () => {});
    unmount();
    unmount = mount(<Lazy year={2025} />);
    expect(titles()).toEqual(['İçerik 2025']);
    expect(load).toHaveBeenCalledTimes(1);
  });

  it('yüklenemezse başlığın altında verilen metin yazar; ekran yeniden açılınca yeniden denenir', async () => {
    let online = false;
    const Lazy = build(() => (online ? Promise.resolve(Content) : Promise.reject(new Error('parça yok'))));
    unmount = mount(<Lazy year={2026} />);
    await act(async () => {});
    expect(titles()).toEqual(['2026']);
    expect(alerts()).toEqual([FAILED]);
    unmount();
    online = true;
    unmount = mount(<Lazy year={2026} />);
    await act(async () => {});
    expect(titles()).toEqual(['İçerik 2026']);
  });

  it('yükleme bitmeden kapanan ekran hata vermez', async () => {
    let finish: (value: ComponentType<Props>) => void = () => {};
    const Lazy = build(() => new Promise((resolve) => (finish = resolve)));
    mount(<Lazy year={2026} />)();
    await act(async () => finish(Content));
    expect(titles()).toEqual([]);
  });

  it('ilk çizimde yükleme başlamaz', () => {
    const load = vi.fn(async () => Content);
    const Lazy = build(load);
    expect(renderToStaticMarkup(<Lazy year={2026} />)).toContain('<h1>2026</h1>');
    expect(load).not.toHaveBeenCalled();
  });
});
