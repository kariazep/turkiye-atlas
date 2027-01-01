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

  describe('dönüş yoklaması telefonun konumunu kapalı bulunca', () => {
    type World = ReturnType<typeof setup>;

    const YEAR_MS = 365 * 24 * 60 * 60 * 1000;

    // Eldeki konumun yaşı ve doğruluğu; eksi yaş saatin geri alınmasıdır.
    const AGES = [
      { ageLabel: '30 saniyelik', age: 30_000 },
      { ageLabel: '60 saniyeyi 1 ms aşmış', age: STALE_AFTER_MS + 1 },
      { ageLabel: '1 yıllık', age: YEAR_MS },
      { ageLabel: 'saati 1 yıl geri alınmış', age: -YEAR_MS },
    ];
    const ACCURACIES = [
      { accuracyLabel: '12 metrelik', accuracy: ELAZIG.accuracy },
      { accuracyLabel: 'kaba (50 km)', accuracy: 50 * COARSE_ACCURACY_M },
    ];
    const POSITIONS = AGES.flatMap(({ ageLabel, age }) =>
      ACCURACIES.map(({ accuracyLabel, accuracy }) => ({ label: `${ageLabel}, ${accuracyLabel}`, age, accuracy })),
    );
    type PositionRow = (typeof POSITIONS)[number];

    // Bir konum isteğinin bitebileceği beş yol.
    type Outcome = 'fix' | LocationErrorKind;
    const OUTCOMES: { outcome: Outcome; ending: string }[] = [
      { outcome: 'fix', ending: 'konumla biter' },
      { outcome: 'timeout', ending: 'zaman aşımıyla biter' },
      { outcome: 'unavailable', ending: 'konum alınamadan biter' },
      { outcome: 'denied', ending: 'izin reddiyle biter' },
      { outcome: 'off', ending: 'konum kapalı diye biter' },
    ];

    function finishRequest(fake: World['fake'], outcome: Outcome) {
      if (outcome === 'fix') {
        fake.resolveNext(HARPUT);
      } else {
        fake.rejectNext(outcome);
      }
    }

    // İstek bittiğinde beklenen durum, hata türü ve konum.
    function resultOf(outcome: Outcome, previous: LocationState['position'], now: number) {
      if (outcome === 'fix') {
        return { status: 'ready', errorKind: null, position: { ...HARPUT, at: now } };
      }
      const status = outcome === 'denied' || outcome === 'off' ? outcome : 'error';
      return { status, errorKind: outcome, position: outcome === 'denied' ? null : previous };
    }

    // Bildirimleri sayar ve abonenin son gördüğü durumu saklar.
    function track(controller: World['controller']) {
      const log = { count: 0, last: controller.getState() };
      controller.subscribe(() => {
        log.count += 1;
        log.last = controller.getState();
      });
      return log;
    }

    // Yarıçap ve süzgecin üçünü de varsayılan dışına çeker.
    function chooseNonDefaults(controller: World['controller']) {
      controller.setRadius(50);
      controller.setKind('mekan');
      controller.setStatus('wished');
      expectChoicesKept(controller);
    }

    function expectChoicesKept(controller: World['controller']) {
      expect(controller.getState().radiusKm).toBe(50);
      expect(controller.getState().filters.kind).toBe('mekan');
      expect(controller.getState().filters.status).toBe('wished');
    }

    // Durumun kendisini, içeriğini, konum nesnesini ve bildirim sayısını o anki hâliyle alır.
    function snapshot(controller: World['controller'], log: ReturnType<typeof track>) {
      const state = controller.getState();
      return { state, copy: structuredClone(state), position: state.position, count: log.count };
    }

    function expectNothingWritten(
      controller: World['controller'],
      log: ReturnType<typeof track>,
      before: ReturnType<typeof snapshot>,
    ) {
      expect(controller.getState()).toBe(before.state);
      expect(controller.getState()).toEqual(before.copy);
      expect(controller.getState().position).toBe(before.position);
      expect(log.count).toBe(before.count);
    }

    // Beklenen değer canlı nesneden kurulmaz: yerinde değiştirilen durum onu da değiştirirdi.
    function copyOfState(controller: World['controller']) {
      return structuredClone(controller.getState());
    }

    function expectFix(world: World, fix: Fix, age: number) {
      const { position } = world.controller.getState();
      expect(position).toMatchObject(fix);
      expect(world.clock.now() - (position?.at ?? Number.NaN)).toBe(age);
    }

    // Çizelgedeki doğrulukla konum alınmış denetleyici.
    async function holdingFix(accuracy: number) {
      const world = setup('granted');
      const done = world.controller.init();
      await settle();
      world.fake.resolveNext({ ...ELAZIG, accuracy });
      await done;
      return world;
    }

    // Konum alınmış, sonraki yenileme verilen hatayla düşmüş.
    async function afterFailedRefresh(accuracy: number, kind: LocationErrorKind) {
      const world = await holdingFix(accuracy);
      const refreshed = world.controller.refresh();
      await settle();
      world.fake.rejectNext(kind);
      await refreshed;
      return world;
    }

    // Saati çizelgedeki yaşa getirip döner; dönüşte hiçbir şey yazılmamalıdır.
    async function expectReturnToWriteNothing(
      world: World,
      row: PositionRow,
      status: LocationState['status'],
      errorKind: LocationErrorKind | null,
      locateCalls: number,
    ) {
      const { fake, clock, controller } = world;
      const log = track(controller);
      clock.advance(row.age);
      fake.setPermission('off');
      chooseNonDefaults(controller);
      expect(controller.getState()).toMatchObject({ status, errorKind });
      expectFix(world, { ...ELAZIG, accuracy: row.accuracy }, row.age);
      expect(fake.calls.locate).toBe(locateCalls);
      const checks = fake.calls.check;
      const before = snapshot(controller, log);

      const done = controller.handleVisible();
      await settle();
      expectNothingWritten(controller, log, before);
      expect(controller.getState()).toMatchObject({ status, errorKind });
      expect(fake.calls.locate).toBe(locateCalls);
      expect(fake.calls.check).toBe(checks + 1);
      await done;
    }

    it.each(POSITIONS)('elde konum varken durum ready kalır, hiçbir şey yazılmaz: $label konum', async (row) => {
      const world = await holdingFix(row.accuracy);
      await expectReturnToWriteNothing(world, row, 'ready', null, 1);
    });

    it.each((['timeout', 'unavailable'] as const).flatMap((kind) => POSITIONS.map((row) => ({ ...row, kind }))))(
      'yenileme $kind ile düşmüşken durum error kalır, hiçbir şey yazılmaz: $label konum',
      async (row) => {
        const world = await afterFailedRefresh(row.accuracy, row.kind);
        await expectReturnToWriteNothing(world, row, 'error', row.kind, 2);
      },
    );

    it.each(POSITIONS)('yenileme off ile düşmüşken durum off kalır, hiçbir şey yazılmaz: $label konum', async (row) => {
      const world = await afterFailedRefresh(row.accuracy, 'off');
      await expectReturnToWriteNothing(world, row, 'off', 'off', 2);
    });

    it.each(OUTCOMES)(
      'konum yokken yoklama beklenirken başlayan istek locating kalır ve sonra $ending',
      async ({ outcome }) => {
        const { fake, clock, controller } = setup('prompt');
        const log = track(controller);
        await controller.init();
        expect(controller.getState()).toMatchObject({ status: 'prompt', errorKind: null, position: null });
        const checks = fake.calls.check;
        fake.holdCheck();
        const done = controller.handleVisible();
        const requested = controller.request();
        await settle();
        chooseNonDefaults(controller);
        expect(controller.getState()).toMatchObject({ status: 'locating', errorKind: null, position: null });
        const before = snapshot(controller, log);

        fake.resolveCheck('off');
        await settle();
        expectNothingWritten(controller, log, before);
        expect(controller.getState().status).toBe('locating');
        expect(fake.calls.locate).toBe(1);
        expect(fake.calls.check).toBe(checks + 1);

        // Süren istek bırakılmamıştır: yeni basış onu bekler.
        const again = controller.request();
        expect(fake.calls.locate).toBe(1);

        finishRequest(fake, outcome);
        await Promise.all([requested, again, done]);
        expect(controller.getState()).toMatchObject(resultOf(outcome, null, clock.now()));
        expectChoicesKept(controller);
        expect(log.last).toBe(controller.getState());
      },
    );

    it.each([
      ...POSITIONS.map((row) => ({ ...row, outcome: 'fix' as Outcome, ending: 'konumla biter' })),
      ...OUTCOMES.filter(({ outcome }) => outcome !== 'fix').map((end) => ({
        ...end,
        label: '1 yıllık, 12 metrelik',
        age: YEAR_MS,
        accuracy: ELAZIG.accuracy,
      })),
    ])(
      'elde konum varken yoklama beklenirken başlayan yenileme locating kalır: $label konum, yenileme $ending',
      async ({ age, accuracy, outcome }) => {
        const world = await holdingFix(accuracy);
        const { fake, clock, controller } = world;
        const log = track(controller);
        clock.advance(age);
        const checks = fake.calls.check;
        fake.holdCheck();
        const done = controller.handleVisible();
        const refreshed = controller.refresh();
        await settle();
        chooseNonDefaults(controller);
        expect(controller.getState()).toMatchObject({ status: 'locating', errorKind: null });
        expectFix(world, { ...ELAZIG, accuracy }, age);
        const before = snapshot(controller, log);

        fake.resolveCheck('off');
        await settle();
        expectNothingWritten(controller, log, before);
        expect(controller.getState().status).toBe('locating');
        expect(controller.getState().position).not.toBeNull();
        expect(fake.calls.locate).toBe(2);
        expect(fake.calls.check).toBe(checks + 1);

        const again = controller.request();
        expect(fake.calls.locate).toBe(2);

        finishRequest(fake, outcome);
        await Promise.all([refreshed, again, done]);
        expect(controller.getState()).toMatchObject(resultOf(outcome, before.copy.position, clock.now()));
        expectChoicesKept(controller);
        expect(log.last).toBe(controller.getState());
      },
    );

    // Konum yokken error durumuna açılış isteğinin hatasıyla gelinir.
    async function failedAtStart(kind: LocationErrorKind) {
      const world = setup('granted');
      const done = world.controller.init();
      await settle();
      world.fake.rejectNext(kind);
      await done;
      return world;
    }

    // Konum yokken yapılan istek hatayla biter.
    async function failedRequest(kind: LocationErrorKind) {
      const world = setup('prompt');
      await world.controller.init();
      const requested = world.controller.request();
      await settle();
      world.fake.rejectNext(kind);
      await requested;
      return world;
    }

    it.each<{
      label: string;
      status: LocationState['status'];
      errorKind: LocationErrorKind | null;
      arrange: () => Promise<World>;
    }>([
      { label: 'error (timeout)', status: 'error', errorKind: 'timeout', arrange: () => failedAtStart('timeout') },
      {
        label: 'error (unavailable)',
        status: 'error',
        errorKind: 'unavailable',
        arrange: () => failedAtStart('unavailable'),
      },
      {
        label: 'denied (istek reddedilmiş)',
        status: 'denied',
        errorKind: 'denied',
        arrange: () => failedRequest('denied'),
      },
      {
        label: 'denied (açılış yoklaması)',
        status: 'denied',
        errorKind: null,
        arrange: async () => {
          const world = setup('denied');
          await world.controller.init();
          return world;
        },
      },
      {
        label: 'prompt',
        status: 'prompt',
        errorKind: null,
        arrange: async () => {
          const world = setup('prompt');
          await world.controller.init();
          return world;
        },
      },
    ])(
      'konum yokken $label durumundan off olur; yalnız durum ve hata türü yazılır',
      async ({ status, errorKind, arrange }) => {
        const { fake, controller } = await arrange();
        const log = track(controller);
        const locateCalls = fake.calls.locate;
        const checks = fake.calls.check;
        fake.holdCheck();
        const done = controller.handleVisible();
        chooseNonDefaults(controller);
        expect(controller.getState()).toMatchObject({ status, errorKind, position: null });
        const before = copyOfState(controller);
        const count = log.count;

        fake.resolveCheck('off');
        await settle();
        expect(controller.getState()).toEqual({ ...before, status: 'off', errorKind: null });
        expect(log.count).toBeGreaterThan(count);
        expect(log.last).toBe(controller.getState());
        expect(log.last.status).toBe('off');
        expect(fake.calls.locate).toBe(locateCalls);
        expect(fake.calls.check).toBe(checks + 1);
        await done;
      },
    );

    // Hiç yoklanmamış denetleyicide dönüş; seçim istenirse dönüşten önce yapılır.
    async function returnBeforeInit(choose: boolean) {
      const world = setup('off');
      const log = track(world.controller);
      if (choose) {
        chooseNonDefaults(world.controller);
      }
      const before = copyOfState(world.controller);
      const count = log.count;
      const done = world.controller.handleVisible();
      await settle();
      return { ...world, log, before, count, done };
    }

    it.each([
      {
        label: 'hiç yoklanmamış denetleyici',
        status: 'idle',
        checkCalls: 1,
        arrange: () => returnBeforeInit(false),
      },
      {
        label: 'yoklama beklenirken prompt olmuş',
        status: 'prompt',
        checkCalls: 2,
        arrange: async () => {
          const world = setup('prompt');
          const log = track(world.controller);
          world.fake.holdCheck();
          const initialized = world.controller.init();
          const done = world.controller.handleVisible();
          await settle();
          expect(world.controller.getState().status).toBe('idle');
          world.fake.resolveCheck('prompt');
          await initialized;
          const before = copyOfState(world.controller);
          const count = log.count;
          world.fake.resolveCheck('off');
          await settle();
          return { ...world, log, before, count, done };
        },
      },
      {
        label: 'hiç yoklanmamış denetleyici, seçimli',
        status: 'idle',
        checkCalls: 1,
        arrange: () => returnBeforeInit(true),
      },
    ])('idle ile başlayan dönüş off yazar ve bildirir: $label', async ({ status, checkCalls, arrange }) => {
      const { fake, controller, log, before, count, done } = await arrange();
      expect(before).toMatchObject({ status, errorKind: null, position: null });
      expect(controller.getState()).toEqual({ ...before, status: 'off', errorKind: null });
      expect(log.count).toBeGreaterThan(count);
      expect(log.last).toBe(controller.getState());
      expect(log.last.status).toBe('off');
      expect(fake.calls.locate).toBe(0);
      expect(fake.calls.check).toBe(checkCalls);
      await done;
    });

    it.each<{ label: string; errorKind: LocationErrorKind | null; arrange: () => Promise<World> }>([
      {
        label: 'konumsuz istek off ile bitmiş',
        errorKind: 'off',
        arrange: () => failedRequest('off'),
      },
      {
        label: 'açılış yoklaması off demiş',
        errorKind: null,
        arrange: async () => {
          const world = setup('off');
          await world.controller.init();
          return world;
        },
      },
    ])('durum zaten off iken dönüşte off kalır, konum istenmez: $label', async ({ errorKind, arrange }) => {
      const { fake, controller } = await arrange();
      expect(controller.getState()).toMatchObject({ status: 'off', errorKind, position: null });
      const locateCalls = fake.calls.locate;
      const checks = fake.calls.check;
      fake.holdCheck();
      const done = controller.handleVisible();
      chooseNonDefaults(controller);

      fake.resolveCheck('off');
      await settle();
      expect(controller.getState().status).toBe('off');
      expect(controller.getState().position).toBeNull();
      expectChoicesKept(controller);
      expect(fake.calls.locate).toBe(locateCalls);
      expect(fake.calls.check).toBe(checks + 1);
      await done;
    });

    // Yoklama beklenirken istek başlayıp biter; dönen söz henüz yanıtlanmamış dönüştür.
    async function fixArrivesDuringCheck() {
      const world = setup('prompt');
      await world.controller.init();
      const checks = world.fake.calls.check;
      world.fake.holdCheck();
      const done = world.controller.handleVisible();
      const requested = world.controller.request();
      await settle();
      world.fake.resolveNext(ELAZIG);
      await requested;
      return { ...world, checks, done };
    }

    // Bir yıllık konum varken yoklama beklenirken yenileme başlayıp biter.
    async function refreshEndsDuringCheck(outcome: Outcome) {
      const world = await ready();
      world.clock.advance(YEAR_MS);
      const checks = world.fake.calls.check;
      world.fake.holdCheck();
      const done = world.controller.handleVisible();
      const refreshed = world.controller.refresh();
      await settle();
      finishRequest(world.fake, outcome);
      await refreshed;
      return { ...world, checks, done };
    }

    it.each<{
      label: string;
      status: LocationState['status'];
      errorKind: LocationErrorKind | null;
      fix: Fix;
      age: number;
      locateCalls: number;
      arrange: () => Promise<World & { checks: number; done: Promise<void> }>;
    }>([
      {
        label: 'ilk konum alınır',
        status: 'ready',
        errorKind: null,
        fix: ELAZIG,
        age: 0,
        locateCalls: 1,
        arrange: fixArrivesDuringCheck,
      },
      {
        label: 'yenileme yeni konum getirir',
        status: 'ready',
        errorKind: null,
        fix: HARPUT,
        age: 0,
        locateCalls: 2,
        arrange: () => refreshEndsDuringCheck('fix'),
      },
      {
        label: 'yenileme zaman aşımıyla biter',
        status: 'error',
        errorKind: 'timeout',
        fix: ELAZIG,
        age: YEAR_MS,
        locateCalls: 2,
        arrange: () => refreshEndsDuringCheck('timeout'),
      },
      {
        label: 'yenileme konum alamadan biter',
        status: 'error',
        errorKind: 'unavailable',
        fix: ELAZIG,
        age: YEAR_MS,
        locateCalls: 2,
        arrange: () => refreshEndsDuringCheck('unavailable'),
      },
      {
        label: 'yenileme konum kapalı diye biter',
        status: 'off',
        errorKind: 'off',
        fix: ELAZIG,
        age: YEAR_MS,
        locateCalls: 2,
        arrange: () => refreshEndsDuringCheck('off'),
      },
    ])(
      'yoklama beklenirken istek bitmişse off yanıtı hiçbir şey yazmaz: $label',
      async ({ status, errorKind, fix, age, locateCalls, arrange }) => {
        const world = await arrange();
        const { fake, controller, checks, done } = world;
        const log = track(controller);
        chooseNonDefaults(controller);
        expect(controller.getState()).toMatchObject({ status, errorKind });
        expectFix(world, fix, age);
        const before = snapshot(controller, log);

        fake.resolveCheck('off');
        await settle();
        expectNothingWritten(controller, log, before);
        expect(fake.calls.locate).toBe(locateCalls);
        expect(fake.calls.check).toBe(checks + 1);
        await done;
      },
    );

    it('yoklama beklenirken izin reddiyle silinen konum off yanıtıyla geri gelmez', async () => {
      const { fake, controller } = await ready();
      fake.holdCheck();
      const done = controller.handleVisible();
      const refreshed = controller.refresh();
      await settle();
      fake.rejectNext('denied');
      await refreshed;
      expect(controller.getState()).toMatchObject({ status: 'denied', errorKind: 'denied', position: null });
      chooseNonDefaults(controller);

      fake.resolveCheck('off');
      await settle();
      expect(['off', 'denied']).toContain(controller.getState().status);
      expect(controller.getState().position).toBeNull();
      expectChoicesKept(controller);
      expect(fake.calls.locate).toBe(2);
      expect(fake.calls.check).toBe(2);
      await done;
    });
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
