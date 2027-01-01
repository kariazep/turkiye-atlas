// Konum denetleyicisi: açılışta kendiliğinden izin istenmez, istek ve yenileme, öne gelme, tek istek.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  CHECK_TIMEOUT_MS,
  COARSE_ACCURACY_M,
  LOCATE_TIMEOUT_MS,
  STALE_AFTER_MS,
  createLocationController,
  type LocationState,
} from './controller';
import { isDefaultFilters } from '../../data/atlas/nearby';
import { LocationSourceError, type Fix, type LocationErrorKind, type LocationSource, type PermissionCheck } from './source';

const ELAZIG: Fix = { lat: 38.6748, lon: 39.2225, accuracy: 12 };
const HARPUT: Fix = { lat: 38.7066, lon: 39.2552, accuracy: 30 };

interface Pending {
  resolve: (fix: Fix) => void;
  reject: (kind: LocationErrorKind) => void;
}

// Elle yönetilen sahte kaynak: izin durumu ayarlanır, her konum isteği dışarıdan sonuçlandırılır.
function fakeSource(initial: PermissionCheck = 'prompt') {
  let permission: PermissionCheck = initial;
  let checkFails = false;
  // Yoklama elle sonuçlandırılacaksa bekleyen çözümleyiciler.
  let holdChecks = false;
  const pendingChecks: ((value: PermissionCheck) => void)[] = [];
  const pending: Pending[] = [];
  const calls = { check: 0, locate: 0 };
  const source: LocationSource = {
    async check() {
      calls.check += 1;
      if (checkFails) {
        throw new Error('yoklanamadı');
      }
      if (holdChecks) {
        return new Promise<PermissionCheck>((resolve) => {
          pendingChecks.push(resolve);
        });
      }
      return permission;
    },
    locate() {
      calls.locate += 1;
      return new Promise<Fix>((resolve, reject) => {
        pending.push({ resolve, reject: (kind) => reject(new LocationSourceError(kind)) });
      });
    },
  };
  return {
    source,
    calls,
    setPermission(value: PermissionCheck) {
      permission = value;
    },
    failCheck() {
      checkFails = true;
    },
    // Yoklama dönmez; resolveCheck ile sonradan sonuçlandırılır.
    holdCheck() {
      holdChecks = true;
    },
    resolveCheck(value: PermissionCheck) {
      const next = pendingChecks.shift();
      if (!next) {
        throw new Error('bekleyen yoklama yok');
      }
      next(value);
    },
    resolveNext(fix: Fix) {
      const next = pending.shift();
      if (!next) {
        throw new Error('bekleyen konum isteği yok');
      }
      next.resolve(fix);
    },
    rejectNext(kind: LocationErrorKind) {
      const next = pending.shift();
      if (!next) {
        throw new Error('bekleyen konum isteği yok');
      }
      next.reject(kind);
    },
    pendingCount: () => pending.length,
  };
}

async function settle() {
  for (let i = 0; i < 20; i += 1) {
    await Promise.resolve();
  }
}

function setup(permission: PermissionCheck = 'prompt') {
  const fake = fakeSource(permission);
  let time = 1_000_000;
  const clock = {
    now: () => time,
    advance(ms: number) {
      time += ms;
    },
  };
  const controller = createLocationController({ source: fake.source, now: clock.now });
  const seen: LocationState['status'][] = [];
  controller.subscribe(() => {
    const status = controller.getState().status;
    if (seen[seen.length - 1] !== status) {
      seen.push(status);
    }
  });
  return { fake, clock, controller, seen };
}

describe('açılış', () => {
  it('başlangıç durumu idle, konum yok, yarıçap 20, süzgeç kapalı', () => {
    const { controller } = setup();
    expect(controller.getState()).toEqual({
      status: 'idle',
      position: null,
      errorKind: null,
      radiusKm: 20,
      filters: { kind: 'all', status: 'all' },
    });
  });

  it('izin sorulmamışsa (prompt) konum istenmez; durum prompt', async () => {
    const { fake, controller } = setup('prompt');
    await controller.init();
    await settle();
    expect(fake.calls.check).toBe(1);
    expect(fake.calls.locate).toBe(0);
    expect(controller.getState().status).toBe('prompt');
    expect(controller.getState().position).toBeNull();
  });

  it('izin reddedilmişse ya da konum kapalıysa da konum istenmez', async () => {
    for (const permission of ['denied', 'off'] as const) {
      const { fake, controller } = setup(permission);
      await controller.init();
      await settle();
      expect(fake.calls.locate).toBe(0);
      expect(controller.getState().status).toBe(permission);
    }
  });

  it('yoklama hata verirse prompt sayılır, konum istenmez', async () => {
    const { fake, controller } = setup('granted');
    fake.failCheck();
    await controller.init();
    expect(fake.calls.locate).toBe(0);
    expect(controller.getState().status).toBe('prompt');
  });

  it('izin varsa sessizce konum alınır: locating → ready', async () => {
    const { fake, controller, seen, clock } = setup('granted');
    const done = controller.init();
    await settle();
    expect(fake.calls.locate).toBe(1);
    expect(controller.getState().status).toBe('locating');
    fake.resolveNext(ELAZIG);
    await done;
    expect(seen).toEqual(['locating', 'ready']);
    expect(controller.getState().position).toEqual({ ...ELAZIG, at: clock.now() });
    expect(controller.getState().errorKind).toBeNull();
  });

  it('init bir kez çalışır', async () => {
    const { fake, controller } = setup('prompt');
    await Promise.all([controller.init(), controller.init()]);
    await controller.init();
    expect(fake.calls.check).toBe(1);
  });
});

describe('kullanıcı isteği', () => {
  it('request: izin verilir, konum gelir', async () => {
    const { fake, controller } = setup('prompt');
    await controller.init();
    const done = controller.request();
    expect(controller.getState().status).toBe('locating');
    fake.resolveNext(ELAZIG);
    await done;
    expect(controller.getState().status).toBe('ready');
    expect(controller.getState().position?.lat).toBe(ELAZIG.lat);
  });

  it('request: izin penceresinde reddedilirse denied', async () => {
    const { fake, controller } = setup('prompt');
    await controller.init();
    const done = controller.request();
    fake.rejectNext('denied');
    await done;
    expect(controller.getState()).toMatchObject({ status: 'denied', errorKind: 'denied', position: null });
  });

  it('request: telefonun konumu kapalıysa off', async () => {
    const { fake, controller } = setup('prompt');
    const done = controller.request();
    fake.rejectNext('off');
    await done;
    expect(controller.getState()).toMatchObject({ status: 'off', errorKind: 'off', position: null });
  });

  it('zaman aşımı ve alınamama error olur', async () => {
    for (const kind of ['timeout', 'unavailable'] as const) {
      const { fake, controller } = setup('granted');
      const done = controller.request();
      fake.rejectNext(kind);
      await done;
      expect(controller.getState()).toMatchObject({ status: 'error', errorKind: kind, position: null });
    }
  });

  it('kullanıcı açılış yoklaması bitmeden bastıysa sonucu korunur', async () => {
    const { fake, controller } = setup('prompt');
    const requested = controller.request();
    const initialized = controller.init();
    fake.resolveNext(ELAZIG);
    await Promise.all([requested, initialized]);
    expect(controller.getState().status).toBe('ready');
  });
});

describe('yenileme', () => {
  async function ready() {
    const ctx = setup('granted');
    const done = ctx.controller.init();
    await settle();
    ctx.fake.resolveNext(ELAZIG);
    await done;
    return ctx;
  }

  it('başarılı yenileme konumu ve anı günceller', async () => {
    const { fake, controller, clock } = await ready();
    clock.advance(5_000);
    const done = controller.refresh();
    expect(controller.getState().status).toBe('locating');
    // Yenilenirken eski konum kullanılmaya devam eder.
    expect(controller.getState().position?.lat).toBe(ELAZIG.lat);
    fake.resolveNext(HARPUT);
    await done;
    expect(controller.getState().position).toEqual({ ...HARPUT, at: clock.now() });
  });

  it('zaman aşımında error olur ve önceki konum korunur', async () => {
    const { fake, controller } = await ready();
    const before = controller.getState().position;
    const done = controller.refresh();
    fake.rejectNext('timeout');
    await done;
    expect(controller.getState().status).toBe('error');
    expect(controller.getState().errorKind).toBe('timeout');
    expect(controller.getState().position).toBe(before);
  });

  it('konum kapalıysa off olur, önceki konum korunur', async () => {
    const { fake, controller } = await ready();
    const before = controller.getState().position;
    const done = controller.refresh();
    fake.rejectNext('off');
    await done;
    expect(controller.getState().status).toBe('off');
    expect(controller.getState().position).toBe(before);
  });

  it('izin reddedilirse önceki konum silinir', async () => {
    const { fake, controller } = await ready();
    const done = controller.refresh();
    fake.rejectNext('denied');
    await done;
    expect(controller.getState()).toMatchObject({ status: 'denied', position: null });
  });

  it('üst üste çağrılar tek konum isteğinde birleşir', async () => {
    const { fake, controller } = setup('granted');
    const a = controller.request();
    const b = controller.refresh();
    const c = controller.request();
    expect(fake.calls.locate).toBe(1);
    expect(fake.pendingCount()).toBe(1);
    fake.resolveNext(ELAZIG);
    await Promise.all([a, b, c]);
    expect(controller.getState().status).toBe('ready');
    // İstek bitince yenisi açılabilir.
    const d = controller.refresh();
    expect(fake.calls.locate).toBe(2);
    fake.resolveNext(HARPUT);
    await d;
  });
});

describe('öne gelme', () => {
  async function ready() {
    const ctx = setup('granted');
    const done = ctx.controller.init();
    await settle();
    ctx.fake.resolveNext(ELAZIG);
    await done;
    return ctx;
  }

  it('konum 60 saniyeden yeniyse yeniden istenmez', async () => {
    const { fake, controller, clock } = await ready();
    clock.advance(STALE_AFTER_MS);
    await controller.handleVisible();
    expect(fake.calls.locate).toBe(1);
    expect(controller.getState().status).toBe('ready');
  });

  it('konum 60 saniyeden eskiyse yeniden istenir', async () => {
    const { fake, controller, clock } = await ready();
    clock.advance(STALE_AFTER_MS + 1);
    const done = controller.handleVisible();
    await settle();
    expect(fake.calls.locate).toBe(2);
    fake.resolveNext(HARPUT);
    await done;
    expect(controller.getState().position).toEqual({ ...HARPUT, at: clock.now() });
  });

  it('izin varken konum yoksa istenir (ayarlardan izin verilip dönüldü)', async () => {
    const { fake, controller } = setup('denied');
    await controller.init();
    expect(controller.getState().status).toBe('denied');
    fake.setPermission('granted');
    const done = controller.handleVisible();
    await settle();
    expect(fake.calls.locate).toBe(1);
    fake.resolveNext(ELAZIG);
    await done;
    expect(controller.getState().status).toBe('ready');
  });

  it('izin geri alınmışsa durum güncellenir ve konum silinir', async () => {
    for (const permission of ['denied', 'prompt'] as const) {
      const { fake, controller } = await ready();
      fake.setPermission(permission);
      await controller.handleVisible();
      expect(controller.getState()).toMatchObject({ status: permission, position: null });
      expect(fake.calls.locate).toBe(1);
    }
  });

  it('izin hâlâ yoksa konum istenmez', async () => {
    const { fake, controller } = setup('prompt');
    await controller.init();
    await controller.handleVisible();
    expect(fake.calls.locate).toBe(0);
    expect(controller.getState().status).toBe('prompt');
  });

  it('konum servisi kapandıysa son konum kalır; konum yokken durum off olur', async () => {
    const withFix = await ready();
    withFix.fake.setPermission('off');
    await withFix.controller.handleVisible();
    expect(withFix.controller.getState().position).not.toBeNull();
    expect(withFix.fake.calls.locate).toBe(1);

    const withoutFix = setup('prompt');
    await withoutFix.controller.init();
    withoutFix.fake.setPermission('off');
    await withoutFix.controller.handleVisible();
    expect(withoutFix.controller.getState()).toMatchObject({ status: 'off', position: null });
  });

  it('konum isteği sürerken öne gelme yeni istek açmaz', async () => {
    const { fake, controller } = setup('granted');
    const a = controller.request();
    const b = controller.handleVisible();
    expect(fake.calls.locate).toBe(1);
    fake.resolveNext(ELAZIG);
    await Promise.all([a, b]);
    expect(fake.calls.check).toBe(0);
  });

  // Açılışta konum alınır, sonraki yenileme "konum servisi kapalı" diye biter: durum off, eldeki konum kalır.
  async function offWithFix() {
    const ctx = await ready();
    const done = ctx.controller.refresh();
    ctx.fake.rejectNext('off');
    await done;
    return ctx;
  }

  // Dönüşte yalnız durum düzelir: konum aynı nesnedir, yeni konum istenmez. İstek sayısı savından önce dönüş beklenmez;
  // konum yeniden istenirse test asılı kalmadan düşer.
  async function expectReadyWithoutRequest({ fake, controller }: Awaited<ReturnType<typeof ready>>) {
    const position = controller.getState().position;
    const requests = fake.calls.locate;
    const done = controller.handleVisible();
    await settle();
    expect(fake.calls.locate).toBe(requests);
    expect(controller.getState().status).toBe('ready');
    expect(controller.getState().errorKind).toBeNull();
    expect(controller.getState().position).toBe(position);
    await done;
  }

  it('konum servisi yeniden açıksa ve konum tazeyse yalnız durum ready olur; öbür alanlar aynı kalır', async () => {
    const { fake, controller, clock, seen } = await offWithFix();
    const takenAt = clock.now();
    clock.advance(45_000);
    controller.setRadius(50);
    controller.setKind('mekan');
    controller.setStatus('wished');
    const before = controller.getState();
    const requests = fake.calls.locate;
    const done = controller.handleVisible();
    await settle();
    expect(controller.getState()).toEqual({ ...before, status: 'ready', errorKind: null });
    expect(controller.getState().position).toBe(before.position);
    expect(controller.getState().position?.at).toBe(takenAt);
    expect(fake.calls.locate).toBe(requests);
    expect(seen.slice(-2)).toEqual(['off', 'ready']);
    await done;
  });

  it('durum off ve konum tazeyken dönüşte abonelere tek bildirim gider ve bu bildirim son durumdur', async () => {
    const { controller, clock } = await offWithFix();
    clock.advance(30_000);
    const before = controller.getState();
    const notified: LocationState[] = [];
    controller.subscribe(() => {
      notified.push(controller.getState());
    });
    const done = controller.handleVisible();
    await settle();
    expect(notified).toEqual([{ ...before, status: 'ready', errorKind: null }]);
    await done;
  });

  it('tam 60 saniyelik konum taze sayılır: durum off iken ready olur, konum istenmez', async () => {
    const ctx = await offWithFix();
    ctx.clock.advance(STALE_AFTER_MS);
    await expectReadyWithoutRequest(ctx);
  });

  it('konum kaba ama tazeyse durum off iken ready olur, konum istenmez', async () => {
    const ctx = setup('granted');
    const initialized = ctx.controller.init();
    await settle();
    ctx.fake.resolveNext({ ...ELAZIG, accuracy: COARSE_ACCURACY_M + 500 });
    await initialized;
    const refreshed = ctx.controller.refresh();
    ctx.fake.rejectNext('off');
    await refreshed;
    ctx.clock.advance(30_000);
    await expectReadyWithoutRequest(ctx);
  });

  it('saat geri alınıp konumun yaşı eksi görünse de durum off iken ready olur, konum istenmez', async () => {
    const ctx = await offWithFix();
    ctx.clock.advance(-(STALE_AFTER_MS + 1));
    await expectReadyWithoutRequest(ctx);
  });

  it('durum off iken konum 60 saniyeden eskiyse ready yazılmadan yeniden istenir', async () => {
    const { fake, controller, clock, seen } = await offWithFix();
    clock.advance(STALE_AFTER_MS + 1);
    const requests = fake.calls.locate;
    const done = controller.handleVisible();
    await settle();
    expect(fake.calls.locate).toBe(requests + 1);
    expect(seen.slice(-2)).toEqual(['off', 'locating']);
    fake.resolveNext(HARPUT);
    await done;
    expect(controller.getState().status).toBe('ready');
    expect(controller.getState().position).toEqual({ ...HARPUT, at: clock.now() });
  });

  it('durum off ve konum yokken izin varsa ready yazılmadan konum istenir', async () => {
    const { fake, controller, seen } = setup('off');
    await controller.init();
    fake.setPermission('granted');
    const done = controller.handleVisible();
    await settle();
    expect(fake.calls.locate).toBe(1);
    expect(seen.slice(-2)).toEqual(['off', 'locating']);
    fake.resolveNext(ELAZIG);
    await done;
    expect(controller.getState().status).toBe('ready');
  });

  it('konum servisi hâlâ kapalıysa durum hiç değişmez, konum istenmez', async () => {
    const { fake, controller, clock } = await offWithFix();
    clock.advance(30_000);
    fake.setPermission('off');
    const before = controller.getState();
    const requests = fake.calls.locate;
    const done = controller.handleVisible();
    await settle();
    expect(controller.getState()).toBe(before);
    expect(fake.calls.locate).toBe(requests);
    await done;
  });

  it.each([
    ['denied', 'denied'],
    ['prompt', 'prompt'],
    ['hata', 'prompt'],
  ] as const)('durum off iken yoklama %s verirse durum %s olur, konum silinir', async (answer, status) => {
    const { fake, controller, clock } = await offWithFix();
    clock.advance(30_000);
    if (answer === 'hata') {
      fake.failCheck();
    } else {
      fake.setPermission(answer);
    }
    const requests = fake.calls.locate;
    const done = controller.handleVisible();
    await settle();
    expect(controller.getState()).toMatchObject({ status, position: null, errorKind: null });
    expect(fake.calls.locate).toBe(requests);
    await done;
  });

  it.each(['timeout', 'unavailable'] as const)('yenileme %s ile bittiyse error durumu taze konumla dönüşte değişmez', async (kind) => {
    const { fake, controller, clock } = await ready();
    const refreshed = controller.refresh();
    fake.rejectNext(kind);
    await refreshed;
    clock.advance(30_000);
    const requests = fake.calls.locate;
    const done = controller.handleVisible();
    await settle();
    expect(controller.getState().status).toBe('error');
    expect(controller.getState().errorKind).toBe(kind);
    expect(fake.calls.locate).toBe(requests);
    await done;
  });

  it('durum error iken konum 60 saniyeden eskiyse dönüşte yeniden istenir', async () => {
    const { fake, controller, clock } = await ready();
    const refreshed = controller.refresh();
    fake.rejectNext('timeout');
    await refreshed;
    clock.advance(STALE_AFTER_MS + 1);
    const requests = fake.calls.locate;
    const done = controller.handleVisible();
    await settle();
    expect(fake.calls.locate).toBe(requests + 1);
    expect(controller.getState().status).toBe('locating');
    fake.resolveNext(HARPUT);
    await done;
    expect(controller.getState().status).toBe('ready');
    expect(controller.getState().position).toEqual({ ...HARPUT, at: clock.now() });
  });

  it('durum zaten ready iken taze konumla dönüşte durum nesnesi aynı kalır, konum istenmez', async () => {
    const { fake, controller, clock } = await ready();
    clock.advance(30_000);
    const before = controller.getState();
    const requests = fake.calls.locate;
    const done = controller.handleVisible();
    await settle();
    expect(controller.getState()).toBe(before);
    expect(fake.calls.locate).toBe(requests);
    await done;
  });

  it('yoklama beklenirken başlayan istek sürüyorsa durum locating kalır', async () => {
    const { fake, controller } = await offWithFix();
    fake.holdCheck();
    const done = controller.handleVisible();
    const refreshed = controller.refresh();
    expect(controller.getState().status).toBe('locating');
    const requests = fake.calls.locate;
    fake.resolveCheck('granted');
    await settle();
    expect(controller.getState().status).toBe('locating');
    expect(fake.calls.locate).toBe(requests);
    fake.resolveNext(HARPUT);
    await Promise.all([done, refreshed]);
    expect(controller.getState().status).toBe('ready');
  });

  it('yoklama beklenirken başlayan istek zaman aşımıyla bitmişse durum error kalır', async () => {
    const { fake, controller } = await offWithFix();
    fake.holdCheck();
    const done = controller.handleVisible();
    const refreshed = controller.refresh();
    fake.rejectNext('timeout');
    await refreshed;
    expect(controller.getState().status).toBe('error');
    const requests = fake.calls.locate;
    fake.resolveCheck('granted');
    await settle();
    expect(controller.getState().status).toBe('error');
    expect(controller.getState().errorKind).toBe('timeout');
    expect(fake.calls.locate).toBe(requests);
    await done;
  });

  it('yoklama beklenirken yarıçap ve süzgeç değişirse durum yine off\'tan ready olur ve seçilenler kalır', async () => {
    const { fake, controller } = await offWithFix();
    const position = controller.getState().position;
    const requests = fake.calls.locate;
    fake.holdCheck();
    const done = controller.handleVisible();
    controller.setRadius(50);
    controller.setKind('mekan');
    fake.resolveCheck('granted');
    await settle();
    expect(controller.getState()).toMatchObject({ status: 'ready', errorKind: null, radiusKm: 50 });
    expect(controller.getState().filters).toEqual({ kind: 'mekan', status: 'all' });
    expect(controller.getState().position).toBe(position);
    expect(fake.calls.locate).toBe(requests);
    await done;
  });

  it('yoklama beklenirken konum 60 saniyeyi aşarsa dönüş ready yazmadan konumu yeniden ister', async () => {
    const { fake, controller, clock, seen } = await offWithFix();
    fake.holdCheck();
    const done = controller.handleVisible();
    clock.advance(STALE_AFTER_MS + 1);
    const requests = fake.calls.locate;
    fake.resolveCheck('granted');
    await settle();
    expect(fake.calls.locate).toBe(requests + 1);
    expect(seen.slice(-2)).toEqual(['off', 'locating']);
    fake.resolveNext(HARPUT);
    await done;
    expect(controller.getState().status).toBe('ready');
  });

  it('yoklama beklenirken yeni konum alındıysa dönüş onu yeniden istemez', async () => {
    const { fake, controller, clock } = await ready();
    clock.advance(STALE_AFTER_MS + 1);
    fake.holdCheck();
    const done = controller.handleVisible();
    const refreshed = controller.refresh();
    fake.resolveNext(HARPUT);
    await refreshed;
    const requests = fake.calls.locate;
    fake.resolveCheck('granted');
    await settle();
    expect(fake.calls.locate).toBe(requests);
    expect(controller.getState().status).toBe('ready');
    expect(controller.getState().position).toEqual({ ...HARPUT, at: clock.now() });
    await done;
  });

  it('eskimiş konum için dönüşte yapılan istek yine off ile biterse durum off kalır', async () => {
    const { fake, controller, clock, seen } = await offWithFix();
    clock.advance(STALE_AFTER_MS + 1);
    const position = controller.getState().position;
    const done = controller.handleVisible();
    await settle();
    fake.rejectNext('off');
    await done;
    expect(controller.getState()).toMatchObject({ status: 'off', errorKind: 'off' });
    expect(controller.getState().position).toBe(position);
    expect(seen.slice(seen.lastIndexOf('locating'))).toEqual(['locating', 'off']);
  });

  it('konum yokken dönüşte yapılan istek yine off ile biterse durum off kalır', async () => {
    const { fake, controller, seen } = setup('off');
    await controller.init();
    fake.setPermission('granted');
    const done = controller.handleVisible();
    await settle();
    fake.rejectNext('off');
    await done;
    expect(controller.getState()).toMatchObject({ status: 'off', errorKind: 'off', position: null });
    expect(seen.slice(seen.lastIndexOf('locating'))).toEqual(['locating', 'off']);
  });

  it('dönüşün beklediği süren istek off ile biterse durum off kalır', async () => {
    const { fake, controller, seen } = await offWithFix();
    const position = controller.getState().position;
    const checks = fake.calls.check;
    const refreshed = controller.refresh();
    const done = controller.handleVisible();
    await settle();
    fake.rejectNext('off');
    await Promise.all([refreshed, done]);
    expect(fake.calls.check).toBe(checks);
    expect(controller.getState()).toMatchObject({ status: 'off', errorKind: 'off' });
    expect(controller.getState().position).toBe(position);
    expect(seen.slice(seen.lastIndexOf('locating'))).toEqual(['locating', 'off']);
  });
});

describe('yarıçap', () => {
  it('yalnızca tanımlı seçenekler kabul edilir, değişince bildirilir', () => {
    const { controller } = setup();
    let notified = 0;
    controller.subscribe(() => {
      notified += 1;
    });
    controller.setRadius(50);
    expect(controller.getState().radiusKm).toBe(50);
    expect(notified).toBe(1);
    controller.setRadius(50);
    expect(notified).toBe(1);
    // @ts-expect-error tanımsız seçenek
    controller.setRadius(7);
    expect(controller.getState().radiusKm).toBe(50);
  });

  it('konum değişince yarıçap korunur', async () => {
    const { fake, controller } = setup('granted');
    controller.setRadius(100);
    const done = controller.request();
    fake.resolveNext(ELAZIG);
    await done;
    expect(controller.getState().radiusKm).toBe(100);
  });
});

describe('süzgeç', () => {
  it('tür ve durum ayrı ayrı seçilir, yalnızca değişince bildirilir', () => {
    const { controller } = setup();
    let notified = 0;
    controller.subscribe(() => {
      notified += 1;
    });
    controller.setKind('mekan');
    expect(controller.getState().filters).toEqual({ kind: 'mekan', status: 'all' });
    controller.setStatus('unvisited');
    expect(controller.getState().filters).toEqual({ kind: 'mekan', status: 'unvisited' });
    expect(notified).toBe(2);
    controller.setKind('mekan');
    controller.setStatus('unvisited');
    expect(notified).toBe(2);
  });

  it('yarıçap ve konum değişince süzgeç korunur', async () => {
    const { fake, controller } = setup('granted');
    controller.setKind('yer');
    controller.setStatus('wished');
    controller.setRadius(100);
    const done = controller.request();
    fake.resolveNext(ELAZIG);
    await done;
    expect(controller.getState()).toMatchObject({ radiusKm: 100, filters: { kind: 'yer', status: 'wished' } });
  });

  it('sıfırlama iki grubu "Hepsi"ye getirir; yarıçap ve konum kalır', async () => {
    const { fake, controller } = setup('granted');
    const done = controller.request();
    fake.resolveNext(ELAZIG);
    await done;
    controller.setRadius(50);
    controller.setKind('yer');
    controller.setStatus('wished');
    const before = controller.getState();
    expect(isDefaultFilters(before.filters)).toBe(false);
    controller.resetFilters();
    expect(controller.getState()).toEqual({ ...before, filters: { kind: 'all', status: 'all' } });
    expect(isDefaultFilters(controller.getState().filters)).toBe(true);
  });

  it('yeni denetleyici (uygulamanın yeniden açılması) süzgeçsiz başlar', () => {
    const first = setup().controller;
    first.setKind('yer');
    first.setStatus('unvisited');
    expect(setup().controller.getState().filters).toEqual({ kind: 'all', status: 'all' });
  });
});

describe('süre sınırları', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  function hangingCheck() {
    const ctx = setup('prompt');
    ctx.fake.holdCheck();
    return ctx;
  }

  it('yoklama dönmezse 3 sn sonra prompt olur; konum istenmez', async () => {
    const { fake, controller } = hangingCheck();
    const done = controller.init();
    await vi.advanceTimersByTimeAsync(CHECK_TIMEOUT_MS - 1);
    expect(controller.getState().status).toBe('idle');
    await vi.advanceTimersByTimeAsync(1);
    await done;
    expect(controller.getState().status).toBe('prompt');
    expect(fake.calls.locate).toBe(0);
  });

  it('süre sınırından sonra gelen granted sessizce konum alır', async () => {
    const { fake, controller } = hangingCheck();
    void controller.init();
    await vi.advanceTimersByTimeAsync(CHECK_TIMEOUT_MS);
    expect(controller.getState().status).toBe('prompt');
    fake.resolveCheck('granted');
    await settle();
    expect(fake.calls.locate).toBe(1);
    expect(controller.getState().status).toBe('locating');
    fake.resolveNext(ELAZIG);
    await settle();
    expect(controller.getState().status).toBe('ready');
  });

  it('süre sınırından sonra gelen denied ve off duruma uygulanır', async () => {
    for (const permission of ['denied', 'off'] as const) {
      const { fake, controller } = hangingCheck();
      void controller.init();
      await vi.advanceTimersByTimeAsync(CHECK_TIMEOUT_MS);
      fake.resolveCheck(permission);
      await settle();
      expect(controller.getState().status).toBe(permission);
      expect(fake.calls.locate).toBe(0);
    }
  });

  it('kullanıcı bastıktan sonra geç gelen prompt ya da denied sonucu ezmez', async () => {
    for (const late of ['prompt', 'denied'] as const) {
      const { fake, controller } = hangingCheck();
      void controller.init();
      await vi.advanceTimersByTimeAsync(CHECK_TIMEOUT_MS);
      const done = controller.request();
      fake.resolveCheck(late);
      await settle();
      expect(controller.getState().status).toBe('locating');
      fake.resolveNext(ELAZIG);
      await done;
      expect(controller.getState().status).toBe('ready');
      expect(controller.getState().position?.lat).toBe(ELAZIG.lat);

      // Sonuç (ready) varken gelen geç yoklama da ezmez.
      const after = hangingCheck();
      void after.controller.init();
      await vi.advanceTimersByTimeAsync(CHECK_TIMEOUT_MS);
      const pressed = after.controller.request();
      after.fake.resolveNext(ELAZIG);
      await pressed;
      after.fake.resolveCheck(late);
      await settle();
      expect(after.controller.getState().status).toBe('ready');
    }
  });

  it('kullanıcı bastıktan sonra geç gelen granted süren isteğe katılır', async () => {
    const { fake, controller } = hangingCheck();
    void controller.init();
    await vi.advanceTimersByTimeAsync(CHECK_TIMEOUT_MS);
    const done = controller.request();
    fake.resolveCheck('granted');
    await settle();
    expect(fake.calls.locate).toBe(1);
    fake.resolveNext(ELAZIG);
    await done;
    expect(controller.getState().status).toBe('ready');
  });

  it('konum isteği 40 sn dönmezse timeout olur, konum korunur, yeni istek yapılabilir', async () => {
    const { fake, controller } = setup('granted');
    const first = controller.request();
    fake.resolveNext(ELAZIG);
    await first;
    const before = controller.getState().position;

    const hung = controller.refresh();
    await vi.advanceTimersByTimeAsync(LOCATE_TIMEOUT_MS - 1);
    expect(controller.getState().status).toBe('locating');
    await vi.advanceTimersByTimeAsync(1);
    await hung;
    expect(controller.getState()).toMatchObject({ status: 'error', errorKind: 'timeout' });
    expect(controller.getState().position).toBe(before);

    // Yeni istek yeni bir konum isteği başlatır.
    const next = controller.request();
    expect(fake.calls.locate).toBe(3);
    expect(controller.getState().status).toBe('locating');

    // Asılı kalan eski istek geç döner: yok sayılır.
    fake.resolveNext(HARPUT);
    await settle();
    expect(controller.getState().status).toBe('locating');
    expect(controller.getState().position).toBe(before);

    fake.resolveNext(ELAZIG);
    await next;
    expect(controller.getState().status).toBe('ready');
  });

  it('süre sınırından sonra geç gelen eski sonuç durumu değiştirmez', async () => {
    for (const late of ['fix', 'denied'] as const) {
      const { fake, controller } = setup('granted');
      const hung = controller.request();
      await vi.advanceTimersByTimeAsync(LOCATE_TIMEOUT_MS);
      await hung;
      const timedOut = controller.getState();
      expect(timedOut).toMatchObject({ status: 'error', errorKind: 'timeout', position: null });
      if (late === 'fix') {
        fake.resolveNext(HARPUT);
      } else {
        fake.rejectNext('denied');
      }
      await settle();
      expect(controller.getState()).toBe(timedOut);
    }
  });
});

describe('nokta yazmak için konum (requestFresh)', () => {
  const FIX: Fix = { lat: 38.5, lon: 39.25, accuracy: 12 };
  // Bellekte verilen yaşta bir konumla başlar.
  async function withPosition(ageMs: number, accuracy = FIX.accuracy) {
    const world = setup('granted');
    const first = world.controller.request();
    world.fake.resolveNext({ ...FIX, accuracy });
    await first;
    world.clock.advance(ageMs);
    return world;
  }

  it('60 saniyeden yeni konum yeniden istenmez, bellekteki verilir', async () => {
    const { fake, controller } = await withPosition(STALE_AFTER_MS - 1);
    await expect(controller.requestFresh()).resolves.toMatchObject(FIX);
    expect(fake.pendingCount()).toBe(0);
  });

  it('60 saniyelik ya da saati ileride görünen konum yeniden istenir; yeni alınan verilir', async () => {
    for (const age of [STALE_AFTER_MS, -1000]) {
      const { fake, controller } = await withPosition(age);
      const result = controller.requestFresh();
      expect(fake.pendingCount()).toBe(1);
      fake.resolveNext({ ...FIX, lat: 39 });
      await expect(result).resolves.toMatchObject({ lat: 39 });
    }
  });

  it('ekranın “kaba” dediği konum yeni olsa da yeniden istenir; eşiğin kendisi yeterlidir', async () => {
    const enough = await withPosition(1000, COARSE_ACCURACY_M);
    await expect(enough.controller.requestFresh()).resolves.toMatchObject({ accuracy: COARSE_ACCURACY_M });
    expect(enough.fake.pendingCount()).toBe(0);

    for (const accuracy of [COARSE_ACCURACY_M + 0.1, 2000]) {
      const { fake, controller } = await withPosition(1000, accuracy);
      const result = controller.requestFresh();
      expect(fake.pendingCount(), String(accuracy)).toBe(1);
      fake.resolveNext(FIX);
      await expect(result).resolves.toMatchObject(FIX);
    }
  });

  it('kaba konumdan sonraki istek başarısızsa null döner, kaba konum yeniden verilmez', async () => {
    const { fake, controller } = await withPosition(1000, 2000);
    const result = controller.requestFresh();
    fake.rejectNext('timeout');
    await expect(result).resolves.toBeNull();
  });

  it('istek hata verir, reddedilir ya da zaman aşarsa null döner; bellekteki eski konum verilmez', async () => {
    for (const kind of ['unavailable', 'off', 'denied', 'timeout'] as const) {
      const { fake, controller } = await withPosition(3_600_000);
      const result = controller.requestFresh();
      fake.rejectNext(kind);
      await expect(result, kind).resolves.toBeNull();
      expect(controller.getState().position === null, kind).toBe(kind === 'denied');
    }
  });

  it('süren istek varsa yenisi başlatılmaz, onun sonucu verilir', async () => {
    const { fake, controller } = setup('granted');
    void controller.request();
    const result = controller.requestFresh();
    expect(fake.pendingCount()).toBe(1);
    fake.resolveNext(FIX);
    await expect(result).resolves.toMatchObject(FIX);
  });
});
