// "Ayarları aç" ve "Konum ayarlarını aç": Yakınımda'da ve kendi yerin formunda hangi durumda çizildiği, eklentiyi nasıl
// çağırdığı ve sayfa açılamayınca ne söylediği. Telefon, eklentinin taklidiyle canlandırılır.
import { act, type ReactNode } from 'react';
import { Capacitor } from '@capacitor/core';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { MarkSheetProvider } from '../components/MarkSheet';
import { createCapacitorLocationSource } from '../lib/location/capacitor';
import { EMPTY_JOURNAL } from '../lib/journal/model';
import { readyState } from '../lib/journal/controller';
import { JournalProvider } from '../lib/journal/react';
import {
  IDLE_STATE,
  createLocationController,
  type LocationPosition,
  type LocationStatus,
} from '../lib/location/controller';
import type { LocationSource, PermissionCheck } from '../lib/location/source';
import { LocationProvider } from '../lib/location/react';
import { NavigationProvider } from '../lib/navigation';
import { OwnDraftProvider } from '../lib/ownDrafts';
import type { PhoneSettingsApi } from '../lib/phoneSettings/plugin';
import { EMPTY_PREFS } from '../lib/prefs/prefs';
import { PrefsProvider } from '../lib/prefs/react';
import { strings } from '../strings';
import { mount, page, type FakeNode } from './dom.testHelper';
import { NearbyScreen } from './NearbyScreen';
import { OwnPlaceScreen } from './OwnPlaceScreen';

// Platformun kendi eklentisi (ekrana özellik verilmeden): yerli yöntemlerin taklidi.
const native = vi.hoisted(() => ({ openApp: vi.fn(async () => {}), openLocation: vi.fn(async () => {}) }));
vi.mock('@capacitor/core', async (importOriginal) => {
  const original = await importOriginal<typeof import('@capacitor/core')>();
  const registerPlugin: typeof original.registerPlugin = (name, implementations) =>
    name === 'AtlasSettings' ? (native as never) : original.registerPlugin(name, implementations);
  return { ...original, registerPlugin };
});

const { nearby, ownPlace } = strings;
const STEPS = "Açılan sayfada İzinler'e, sonra Konum'a dokunup izin ver.";
const APP = 'Ayarları aç';
const LOCATION = 'Konum ayarlarını aç';
const FAILED = 'Ayarlar açılamadı. Telefonun ayarlarından elle açabilirsin.';
const STATUSES: readonly LocationStatus[] = ['idle', 'prompt', 'denied', 'off', 'locating', 'ready', 'error'];

let unmount = () => {};
afterEach(() => {
  unmount();
  unmount = () => {};
  vi.restoreAllMocks();
  native.openApp.mockClear();
  native.openLocation.mockClear();
});

function fakeSettings(open: () => Promise<unknown> = async () => {}) {
  return { openApp: vi.fn(open), openLocation: vi.fn(open) };
}

type Screen = (settings: PhoneSettingsApi | null | undefined) => ReactNode;
const SCREENS: readonly [string, Screen][] = [
  ['Yakınımda', (settings) => <NearbyScreen phoneSettings={settings} />],
  ['kendi yerin formu', (settings) => <OwnPlaceScreen phoneSettings={settings} />],
];

// settings verilmezse ekran platformun eklentisini kendisi arar (burada tarayıcı: yoktur).
// source verilirse denetleyici sahte kaynak yerine onu kullanır.
// position eldeki konumdur. Denetleyici gerçek saati kullanır: anı 60 saniyeden eski verilirse öne dönüş konumu yeniden ister.
function start(
  screen: Screen,
  status: LocationStatus,
  settings?: PhoneSettingsApi | null,
  source?: LocationSource,
  position: LocationPosition | null = null,
) {
  const locate = vi.fn(() => new Promise<never>(() => {}));
  // Uygulama öne dönünce yapılan yoklamanın sonucu.
  let permission: PermissionCheck = 'prompt';
  const location = createLocationController({
    source: source ?? { check: () => Promise.resolve(permission), locate },
    initialState: { ...IDLE_STATE, status, position },
  });
  unmount = mount(
    <JournalProvider initialState={readyState(EMPTY_JOURNAL)}>
      <PrefsProvider initialPrefs={EMPTY_PREFS}>
        <LocationProvider controller={location}>
          <OwnDraftProvider>
            <NavigationProvider>
              <MarkSheetProvider>{screen(settings)}</MarkSheetProvider>
            </NavigationProvider>
          </OwnDraftProvider>
        </LocationProvider>
      </PrefsProvider>
    </JournalProvider>,
  );
  const comeBack = (next: PermissionCheck) =>
    act(async () => {
      permission = next;
      await location.handleVisible();
    });
  return {
    locate,
    // İzin verilip dönülünce konum alınmaya başlar ve istek sürer: handleVisible beklenmez.
    grant: () =>
      act(async () => {
        permission = 'granted';
        void location.handleVisible();
      }),
    comeBack,
  };
}

// Ekranda görülen ve erişilebilen: kendisi ya da atalarından biri gizlenmiş düğme sayılmaz.
const reachable = (node: FakeNode | null): boolean =>
  node === null ||
  (!node.attributes.has('hidden') &&
    !node.attributes.has('inert') &&
    node.attributes.get('aria-hidden') !== 'true' &&
    !/(^|\s)(hidden|invisible|sr-only)(\s|$)/.test(node.attributes.get('class') ?? '') &&
    reachable(node.parentNode));

// Eldeki taze ve kaba olmayan konum.
const freshPosition = (): LocationPosition => ({ lat: 38.6748, lon: 39.2225, accuracy: 12, at: Date.now() });

const buttons = () => page.descendants().filter((node) => node.nodeName === 'BUTTON' && reachable(node));
const button = (name: string) => buttons().find((node) => node.textContent === name);
const shown = () => page.textContent;
const tap = (name: string) =>
  act(async () => {
    const found = button(name);
    expect(found, name).toBeDefined();
    found?.dispatch('click');
  });

describe.each(SCREENS)('%s: ayar düğmesi', (_, screen) => {
  it.each([
    ['denied', APP, 'openApp', 'openLocation'],
    ['off', LOCATION, 'openLocation', 'openApp'],
  ] as const)('%s: "%s" bir dokunuşta eklentiyi tam bir kez çağırır', async (status, name, called, other) => {
    const settings = fakeSettings();
    const { locate } = start(screen, status, settings);
    expect(settings[called]).not.toHaveBeenCalled();
    expect(button(status === 'denied' ? LOCATION : APP)).toBeUndefined();
    await tap(name);
    expect(settings[called]).toHaveBeenCalledTimes(1);
    expect(settings[other]).not.toHaveBeenCalled();
    expect(locate).not.toHaveBeenCalled();
    expect(shown()).not.toContain(FAILED);
  });

  it.each(['denied', 'off'] as const)('%s: sayfa açılamazsa canlı bölgede söyler; yeniden basılabilir', async (status) => {
    const open = vi.fn<() => Promise<void>>().mockRejectedValueOnce(new Error('settings-unavailable')).mockResolvedValue();
    start(screen, status, fakeSettings(open));
    const name = status === 'denied' ? APP : LOCATION;
    await tap(name);
    expect(shown().split(FAILED)).toHaveLength(2);
    const regions = page.descendants().filter((node) => node.attributes.get('role') === 'status' && node.textContent.includes(FAILED));
    expect(regions).toHaveLength(1);
    await tap(name);
    expect(shown()).not.toContain(FAILED);
    expect(open).toHaveBeenCalledTimes(2);
  });

  it.each(STATUSES.filter((status) => status !== 'denied' && status !== 'off'))('%s: ayar düğmesi yoktur', (status) => {
    start(screen, status, fakeSettings());
    expect(button(APP)).toBeUndefined();
    expect(button(LOCATION)).toBeUndefined();
  });

  it.each(['denied', 'off'] as const)('%s: eklenti yokken (tarayıcı) düğme çizilmez', (status) => {
    for (const settings of [null, undefined]) {
      start(screen, status, settings);
      expect(button(APP)).toBeUndefined();
      expect(button(LOCATION)).toBeUndefined();
      unmount();
    }
    unmount = () => {};
  });
});

describe.each(SCREENS)('%s: telefondaki davranış', (_, screen) => {
  it.each([
    ['denied', APP, 'openApp'],
    ['off', LOCATION, 'openLocation'],
  ] as const)('%s: özellik verilmeden de platformun eklentisi kullanılır', async (status, name, called) => {
    vi.spyOn(Capacitor, 'isNativePlatform').mockReturnValue(true);
    start(screen, status);
    await tap(name);
    expect(native[called]).toHaveBeenCalledTimes(1);
  });

  it('izne giden yol yalnız telefonda ve izin kapalıyken yazar', () => {
    for (const [status, settings, expected] of [
      ['denied', fakeSettings(), true],
      ['off', fakeSettings(), false],
      ['denied', null, false],
      ['off', null, false],
    ] as const) {
      start(screen, status, settings);
      expect(shown().includes(STEPS), `${status} ${settings === null}`).toBe(expected);
      unmount();
    }
    unmount = () => {};
  });

  it('çağrı sürerken ikinci dokunuş yok sayılır; sonuçlanınca yeniden basılır', async () => {
    let finish = () => {};
    const settings = fakeSettings(() => new Promise<void>((resolve) => (finish = resolve)));
    start(screen, 'denied', settings);
    await act(async () => {
      button(APP)?.dispatch('click');
      button(APP)?.dispatch('click');
    });
    await tap(APP);
    expect(settings.openApp).toHaveBeenCalledTimes(1);
    await act(async () => finish());
    await tap(APP);
    expect(settings.openApp).toHaveBeenCalledTimes(2);
  });

  it('ret sözü öteki düğmeye geçince taşınmaz', async () => {
    const { comeBack } = start(screen, 'denied', fakeSettings(() => Promise.reject(new Error('settings-unavailable'))));
    await tap(APP);
    expect(shown()).toContain(FAILED);
    await comeBack('off');
    expect(button(LOCATION)).toBeDefined();
    expect(shown()).not.toContain(FAILED);
  });

  it('ret sözünün canlı bölgesi baştan sayfadadır ve söz boşlukla ayrılır', async () => {
    start(screen, 'denied', fakeSettings(() => Promise.reject(new Error('settings-unavailable'))));
    const region = button(APP)?.parentNode?.childNodes.find((node) => node.attributes.get('role') === 'status');
    expect(region?.textContent).toBe('');
    await tap(APP);
    expect(region?.textContent).toBe(FAILED);
    expect(region?.childNodes[0]?.attributes.get('class')).toContain('mt-2');
  });
});

describe('kapalı konumun sözü', () => {
  it('telefonda düğmeyle tutarlıdır, tarayıcıda eskisi kalır', () => {
    for (const [screen, onPhone] of [
      [SCREENS[0][1], nearby.off.phoneBody],
      [SCREENS[1][1], ownPlace.point.offOnPhone],
    ] as const) {
      start(screen, 'off', fakeSettings());
      expect(shown()).toContain(onPhone);
      expect(shown()).not.toContain(nearby.off.body);
      unmount();
      start(screen, 'off', null);
      expect(shown()).toContain(nearby.off.body);
      expect(shown()).not.toContain(onPhone);
      unmount();
    }
    unmount = () => {};
  });
});

describe('kendi yerin formu: odak', () => {
  it('odaktaki ayar düğmesi sökülünce odak "Bulunduğum yeri yaz"a geçer', async () => {
    const { grant } = start(SCREENS[1][1], 'denied', fakeSettings());
    button(APP)?.focus();
    expect(page.activeElement).toBe(button(APP));
    await grant();
    expect(button(APP)).toBeUndefined();
    expect(page.activeElement).toBe(button(ownPlace.point.locate));
  });

  it('düğme odakta değilse odak taşınmaz', async () => {
    const { grant } = start(SCREENS[1][1], 'denied', fakeSettings());
    await grant();
    expect(button(APP)).toBeUndefined();
    expect(page.activeElement).toBe(page.body);
  });

  it('konum açılıp dönülünce sökülen konum ayarları düğmesinin odağı "Bulunduğum yeri yaz"a geçer', async () => {
    const { comeBack } = start(SCREENS[1][1], 'off', fakeSettings(), undefined, freshPosition());
    button(LOCATION)?.focus();
    expect(page.activeElement).toBe(button(LOCATION));
    await comeBack('granted');
    expect(button(LOCATION)).toBeUndefined();
    expect(page.activeElement).toBe(button(ownPlace.point.locate));
  });
});

describe('Yakınımda: "Yeniden dene"', () => {
  it.each(['denied', 'off'] as const)('%s: telefonda ikinci düğmedir ve konum ister; tarayıcıda birincildir', async (status) => {
    const retry = nearby[status].action;
    const { locate } = start(SCREENS[0][1], status, fakeSettings());
    const names = buttons().map((node) => node.textContent);
    expect(names.indexOf(status === 'denied' ? APP : LOCATION)).toBeLessThan(names.indexOf(retry));
    expect(button(retry)?.attributes.get('class')).not.toContain('bg-accent');
    await tap(retry);
    expect(locate).toHaveBeenCalledTimes(1);
    unmount();
    start(SCREENS[0][1], status, null);
    expect(button(retry)?.attributes.get('class')).toContain('bg-accent');
  });
});

describe('kendi yerin formu', () => {
  it('izin kapalıyken cümle telefonda da tarayıcıda da yazar', () => {
    for (const settings of [fakeSettings(), null]) {
      start(SCREENS[1][1], 'denied', settings);
      expect(shown()).toContain(ownPlace.point.denied);
      expect(button(ownPlace.point.locate)).toBeDefined();
      unmount();
    }
    unmount = () => {};
  });

  it('konum açılıp dönülünce kapalı konum yazısı ve düğmesi kalkar; nokta yeni konum istemeden yazılır', async () => {
    const { locate, comeBack } = start(SCREENS[1][1], 'off', fakeSettings(), undefined, freshPosition());
    expect(shown()).toContain(nearby.off.title);
    expect(shown()).toContain(ownPlace.point.offOnPhone);
    expect(button(LOCATION)).toBeDefined();
    await comeBack('granted');
    expect(shown()).not.toContain(nearby.off.title);
    expect(shown()).not.toContain(ownPlace.point.offOnPhone);
    expect(button(LOCATION)).toBeUndefined();
    expect(locate).not.toHaveBeenCalled();
    await tap(ownPlace.point.locate);
    expect(shown()).toContain(ownPlace.point.located('38.67480, 39.22250', 12));
    expect(locate).not.toHaveBeenCalled();
    expect(shown()).not.toContain(nearby.off.title);
  });

  it('kapalı konumda bellekten yazılan nokta, konum açılıp dönülünce değişmez; kapalı konum yazısı ve düğmesi kalkar', async () => {
    const { locate, comeBack } = start(SCREENS[1][1], 'off', fakeSettings(), undefined, freshPosition());
    await tap(ownPlace.point.locate);
    expect(shown()).toContain(ownPlace.point.located('38.67480, 39.22250', 12));
    expect(shown()).toContain(nearby.off.title);
    await comeBack('granted');
    expect(shown()).toContain(ownPlace.point.located('38.67480, 39.22250', 12));
    expect(shown()).not.toContain(nearby.off.title);
    expect(button(LOCATION)).toBeUndefined();
    expect(locate).not.toHaveBeenCalled();
  });

  it('konum hâlâ kapalıyken dönülünce kapalı konum yazısı ve düğmesi yerinde kalır', async () => {
    const { comeBack } = start(SCREENS[1][1], 'off', fakeSettings(), undefined, freshPosition());
    await comeBack('off');
    expect(shown()).toContain(nearby.off.title);
    expect(shown()).toContain(ownPlace.point.offOnPhone);
    expect(button(LOCATION)).toBeDefined();
  });
});

describe('konum kapalıyken yeniden istek (gerçek bağlayıcı, sahte eklenti)', () => {
  // Google Play hizmeti olmayan telefon: konum isteği zaman aşımına düşer, yoklama "konum servisi kapalı" der.
  function phone() {
    // İki yöntemin çağrıları, yapıldıkları sırayla.
    const calls: string[] = [];
    const reject = (name: string, code: string) => async () => {
      calls.push(name);
      throw Object.assign(new Error('eklenti hatası'), { code });
    };
    const plugin = {
      checkPermissions: vi.fn(reject('checkPermissions', 'OS-PLUG-GLOC-0007')),
      getCurrentPosition: vi.fn(reject('getCurrentPosition', 'OS-PLUG-GLOC-0010')),
    };
    return { calls, source: createCapacitorLocationSource(async () => plugin) };
  }

  // Açılış yoklaması bittikten sonra basılır; yalnız basıştan sonraki çağrılar döner.
  async function retry(screen: Screen, name: string) {
    const { calls, source } = phone();
    start(screen, 'off', fakeSettings(), source);
    await act(async () => {});
    const before = calls.length;
    await tap(name);
    return calls.slice(before);
  }

  it('Yakınımda: "Yeniden dene" kapalı konum ekranında bırakır', async () => {
    await retry(SCREENS[0][1], nearby.off.action);
    expect(shown()).toContain(nearby.off.title);
    expect(shown()).toContain(nearby.off.phoneBody);
    expect(button(LOCATION)).toBeDefined();
    expect(button(nearby.off.action)).toBeDefined();
    expect(shown()).not.toContain(nearby.error.title);
  });

  it('kendi yerin formu: "Bulunduğum yeri yaz" kapalı konumu söyler', async () => {
    await retry(SCREENS[1][1], ownPlace.point.locate);
    expect(shown()).toContain(nearby.off.title);
    expect(shown()).toContain(ownPlace.point.offOnPhone);
    expect(button(LOCATION)).toBeDefined();
    expect(shown()).not.toContain(nearby.error.body);
  });

  it.each([
    ['Yakınımda', SCREENS[0][1], nearby.off.action],
    ['kendi yerin formu', SCREENS[1][1], ownPlace.point.locate],
  ] as const)('%s: basış konumu bir kez ister, ardından bir kez yoklar', async (_, screen, name) => {
    expect(await retry(screen, name)).toEqual(['getCurrentPosition', 'checkPermissions']);
  });
});
