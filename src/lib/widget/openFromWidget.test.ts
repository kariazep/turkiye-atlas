import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { atlasByPlate } from '../../data/atlas/index.ts';
import { registerOverlay } from '../overlay';
import { formatRoute, parseRoute, type Route } from '../route';
import { WIDGET_URL_PREFIX, registerWidgetTaps, routeFromWidgetUrl } from './openFromWidget';

const RECORD: Route = { name: 'record', plate: 29, type: 'lezzet', id: '29-gumushane-komesi' };
const RECORD_URL = `${WIDGET_URL_PREFIX}il/29/lezzet/29-gumushane-komesi`;
const MAP_URL = `${WIDGET_URL_PREFIX}harita`;

describe('widget adresinin çözülmesi', () => {
  it('önek, Android tarafının kurduğu adresin başıdır', () => {
    expect(WIDGET_URL_PREFIX).toBe('tr.kisisel.turkiyeatlasi://widget/');
  });

  it('Harita ve üç türün kaydı açılır', () => {
    expect(routeFromWidgetUrl(MAP_URL)).toEqual({ name: 'map' });
    expect(routeFromWidgetUrl(RECORD_URL)).toEqual(RECORD);
    expect(routeFromWidgetUrl(`${WIDGET_URL_PREFIX}il/23/yer/23-harput-kalesi`)).toEqual({
      name: 'record',
      plate: 23,
      type: 'yer',
      id: '23-harput-kalesi',
    });
    expect(routeFromWidgetUrl(`${WIDGET_URL_PREFIX}il/7/mekan/7-lokanta`)).toEqual({ name: 'record', plate: 7, type: 'mekan', id: '7-lokanta' });
  });

  it('atlastaki her yerin, lezzetin ve mekânın adresi açılır', () => {
    let count = 0;
    for (const file of Object.values(atlasByPlate)) {
      const records = [['yer', file.places], ['lezzet', file.foods], ['mekan', file.venues]] as const;
      for (const [type, id] of records.flatMap(([type, list]) => list.map((record) => [type, record.id] as const))) {
        const route: Route = { name: 'record', plate: file.province, type, id };
        expect(routeFromWidgetUrl(WIDGET_URL_PREFIX + formatRoute(route).slice(2)), id).toEqual(route);
        count += 1;
      }
    }
    expect(count).toBeGreaterThan(1900);
  });

  it.each([
    // Başka ekranlar.
    'ayarlar',
    'aktar',
    'ice-al',
    'aktar/hepsi',
    'defterim',
    'yerim/yeni',
    'yerim/yer/kmja3kb12',
    'gezi/gmja3k2x1',
    'ara',
    'iller',
    'il/29',
    'il/29/lezzetler',
    'il/29/alinir/29-pestil',
    // Fazladan sorgu, parça ya da ayraç.
    'harita?sil=1',
    'harita#/ayarlar',
    'harita/',
    'harita/x',
    'il/29/lezzet/29-gumushane-komesi?x=1',
    'il/29/lezzet/29-gumushane-komesi#x',
    'il/29/lezzet/29-gumushane-komesi/',
    'il/29/lezzet/29-gumushane-komesi/x',
    'il/29/lezzet/',
    '/harita',
    '#/harita',
    ' harita',
    'harita ',
    // Rotanın kendi yazımı değil.
    'Harita',
    'il/029/lezzet/29-gumushane-komesi',
    'il/82/yer/x',
    'il/0/yer/x',
    // % ile gizlenmiş yazım: geri yazılınca aynı çıkanlar da.
    'il/29/lezzet/29-gumushane-k%6Fmesi',
    'il/29/lezzet/a%2Fb',
    'il/29/lezzet/a%20b',
    'il/29/lezzet/%',
    'h%61rita',
    // Boş ve çok uzun.
    '',
    `il/29/lezzet/${'a'.repeat(2000)}`,
  ])('önekten sonrası reddedilir: %s', (path) => {
    expect(routeFromWidgetUrl(`${WIDGET_URL_PREFIX}${path}`)).toBeNull();
  });

  it.each([
    '',
    'harita',
    '#/harita',
    'tr.kisisel.turkiyeatlasi://',
    'tr.kisisel.turkiyeatlasi:harita',
    'tr.kisisel.turkiyeatlasi://harita',
    'tr.kisisel.turkiyeatlasi://widget',
    'tr.kisisel.turkiyeatlasi://widgets/harita',
    'tr.kisisel.turkiyeatlasi://baska/harita',
    'tr.kisisel.turkiyeatlasi://widget.kotu.com/harita',
    'TR.KISISEL.TURKIYEATLASI://widget/harita',
    ` ${MAP_URL}`,
    `x${MAP_URL}`,
    'tr.kisisel.baska://widget/harita',
    'https://widget/harita',
    'geo:38.7,39.2',
    'content://tr.kisisel.turkiyeatlasi/widget/harita',
  ])('başka önek reddedilir: %s', (url) => {
    expect(routeFromWidgetUrl(url)).toBeNull();
  });

  it('eşi olmayan vekil karakter taşıyan adres hata vermez, reddedilir', () => {
    // Böyle bir metin adrese çevrilirken encodeURIComponent hata fırlatır.
    for (const path of ['il/29/lezzet/\ud800', 'il/29/lezzet/\udc00', 'il/29/lezzet/29-gumushane\ud83c-komesi', 'il/\ud800/yer/x', 'harita\ud800', '\udfff']) {
      expect(routeFromWidgetUrl(WIDGET_URL_PREFIX + path), JSON.stringify(path)).toBeNull();
    }
  });

  it('adres metin değilse hiçbir şey açılmaz', () => {
    for (const url of [undefined, null, 7, {}, [MAP_URL]]) {
      expect(routeFromWidgetUrl(url)).toBeNull();
    }
  });
});

describe('dokunuşun açtığı ekran', () => {
  let page: EventTarget & { visibilityState: string };
  let send: (url: string) => void;
  let stopListening: ReturnType<typeof vi.fn<() => void>>;
  let cleanup: (() => void)[];

  beforeEach(() => {
    page = Object.assign(new EventTarget(), { visibilityState: 'visible' });
    vi.stubGlobal('document', page);
    stopListening = vi.fn<() => void>();
    cleanup = [];
  });
  afterEach(() => {
    cleanup.forEach((run) => run());
    vi.unstubAllGlobals();
  });

  const show = (state: 'visible' | 'hidden') => {
    page.visibilityState = state;
    page.dispatchEvent(new Event('visibilitychange'));
  };

  // Gezinmenin taklidi: girişler sırayla.
  function start({ first = '#/', moved = false } = {}) {
    const entries = [first];
    const state = { moved };
    const stop = registerWidgetTaps(
      {
        peek: () => ({ route: parseRoute(entries.at(-1) ?? ''), moved: state.moved }),
        navigate: (route, options) => {
          state.moved = true;
          if (options?.replace) {
            entries.pop();
          }
          entries.push(formatRoute(route));
        },
      },
      (onUrl) => {
        send = onUrl;
        return stopListening;
      },
    );
    cleanup.push(() => stop?.());
    return { entries, stop };
  }

  it('dinleyici yoksa (tarayıcı) hiçbir şey kaydedilmez', () => {
    const listen = vi.spyOn(page, 'addEventListener');
    expect(registerWidgetTaps({ peek: () => ({ route: { name: 'nearby' }, moved: false }), navigate: () => {} })).toBeUndefined();
    expect(listen).not.toHaveBeenCalled();
  });

  it('uygulamayı açan dokunuş ilk girişin yerine geçer', () => {
    const { entries } = start();
    send(RECORD_URL);
    expect(entries).toEqual([formatRoute(RECORD)]);
  });

  it('açılışta gezinildiyse yeni giriş ekler', () => {
    const { entries } = start({ first: '#/iller', moved: true });
    send(MAP_URL);
    expect(entries).toEqual(['#/iller', '#/harita']);
  });

  it('ilk ekranında duran uygulamadan çıkılıp widget’a dokunulursa yeni giriş ekler', () => {
    const { entries } = start();
    show('hidden');
    send(MAP_URL);
    show('visible');
    expect(entries).toEqual(['#/', '#/harita']);
  });

  it('açılırken sayfa henüz gizliyse görünür olması uygulamadan çıkmak sayılmaz', () => {
    page.visibilityState = 'hidden';
    const { entries } = start();
    show('visible');
    send(MAP_URL);
    expect(entries).toEqual(['#/harita']);
  });

  it('aynı ekrana ikinci dokunuş giriş eklemez; açılırken art arda gelen iki dokunuşun ikincisi de', () => {
    const { entries } = start();
    send(RECORD_URL);
    send(RECORD_URL);
    expect(entries).toEqual([formatRoute(RECORD)]);
    show('hidden');
    show('visible');
    send(RECORD_URL);
    expect(entries).toEqual([formatRoute(RECORD)]);
    send(MAP_URL);
    expect(entries).toEqual([formatRoute(RECORD), '#/harita']);
  });

  it('açık sayfa varken gezinmez, sayfayı kapatmaz; sayfa kapanınca da eski dokunuş oynamaz', () => {
    const { entries } = start();
    const close = vi.fn();
    const unregister = registerOverlay(close);
    send(MAP_URL);
    unregister();
    expect(close).not.toHaveBeenCalled();
    expect(entries).toEqual(['#/']);
  });

  it('tanınmayan adres hiçbir şey açmaz', () => {
    const { entries } = start();
    for (const url of ['', `${WIDGET_URL_PREFIX}ayarlar`, `${WIDGET_URL_PREFIX}il/29/lezzet/\ud800`, 'https://example.com/']) {
      send(url);
    }
    expect(entries).toEqual(['#/']);
  });

  it('temizlik iki dinleyiciyi de kaldırır', () => {
    const remove = vi.spyOn(page, 'removeEventListener');
    start().stop?.();
    expect(stopListening).toHaveBeenCalledTimes(1);
    expect(remove).toHaveBeenCalledTimes(1);
  });
});
