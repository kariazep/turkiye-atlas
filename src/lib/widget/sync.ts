// Ana ekrandaki widget'ın özetinin ne zaman yazılacağı: açılış, öne gelme, uygulama açıkken gün değişimi, defterin ve
// tema seçiminin değişmesi. Yazma işi, aynı içeriği yeniden yazmayan özet yazıcısındadır. Widget yoksa her anda yalnızca
// eklentiye sayı sorulur. Hiçbir hata yukarı çıkmaz: widget eski hâliyle kalır, sonraki anda yeniden denenir.
import { todayIso, type Journal } from '../journal/model';
import type { ThemeChoice } from '../prefs/prefs';
import { clearUnusedSummary, loadWidgetWriter } from './loadWriter';
import { platformWidgetApi } from './plugin';
import type { WidgetApi, WidgetRequest, WidgetWriter } from './types';

// Defterdeki son değişiklikten sonra beklenen süre (milisaniye): art arda işaretler tek yazımdır.
export const CHANGE_DELAY_MS = 1000;

export interface WidgetSyncDeps {
  status: WidgetApi['status'];
  loadWriter: () => Promise<WidgetWriter>;
  // Widget'ı kalmamış özetin klasörünü siler.
  clearUnused: () => Promise<void>;
  // Verilen işi açılışın işi bitince çalıştırır; dönen işlev vazgeçer.
  whenIdle: (run: () => void) => () => void;
}

export interface WidgetSync {
  // Her değişiklikte çağrılır. journal: okunabilen defter; yüklenirken ve okunamadığında null. theme: ayarlar okunana
  // kadar null.
  update: (journal: Journal | null, theme: ThemeChoice | null) => void;
  // Uygulama öne geldi ya da gizlendi.
  setVisible: (visible: boolean) => void;
  dispose: () => void;
}

// Açılışın işi bu süre içinde bitmezse beklenmez (milisaniye).
const IDLE_WAIT_MS = 5000;

// Yalnızca telefonda; başka yerde null.
export function platformWidgetSyncDeps(): WidgetSyncDeps | null {
  const api = platformWidgetApi();
  return api && {
    status: api.status,
    loadWriter: loadWidgetWriter,
    clearUnused: clearUnusedSummary,
    whenIdle: (run) => {
      // Tarayıcısı çok eski telefonda bu işlevler yoktur; açılışın yazımı sonraki ana kalır.
      const handle = globalThis.requestIdleCallback?.(run, { timeout: IDLE_WAIT_MS });
      return () => globalThis.cancelIdleCallback?.(handle);
    },
  };
}

// Telefonun saatine göre sonraki günün başına kalan süre.
export function msToNextDay(now: Date): number {
  return new Date(now).setHours(24, 0, 0, 0) - now.getTime();
}

export function createWidgetSync({ status, loadWriter, clearUnused, whenIdle }: WidgetSyncDeps): WidgetSync {
  let journal: Journal | null = null;
  let theme: ThemeChoice | null = null;
  // Sıradaki yazımdan vazgeçirir; bekleyen yoksa null.
  let cancelPending: (() => void) | null = null;
  let dayTimer: ReturnType<typeof setTimeout> | undefined;
  // Açılış yazımı sıraya girdi; ondan önceki anlar onu bekler.
  let opened = false;
  // Kullanılmayan klasör yalnızca açılıştaki denemede silinir: "Ana ekrana ekle" özeti widget'tan önce yazar.
  let mayClear = true;
  let running = false;
  let again = false;

  const request = (): WidgetRequest | null => journal && theme && { journal, theme, today: todayIso(new Date()) };

  async function attempt(): Promise<void> {
    if (request() === null) {
      return;
    }
    const isOpening = mayClear;
    mayClear = false;
    const { count } = await status();
    if (count === 0) {
      if (isOpening) {
        await clearUnused();
      }
      return;
    }
    const writer = await loadWriter();
    // Beklerken değişmiş olabilir.
    const latest = request();
    if (latest) {
      await writer.write(latest);
    }
  }

  // Bekleyeni de alarak hemen yazar; yazım sürüyorsa bitince bir kez daha.
  async function run(): Promise<void> {
    cancelPending?.();
    cancelPending = null;
    if (!opened) {
      return;
    }
    if (running) {
      again = true;
      return;
    }
    running = true;
    do {
      again = false;
      try {
        await attempt();
      } catch {
        // Sonraki anda yeniden denenir.
      }
    } while (again);
    running = false;
  }

  function runLater(schedule: (run: () => void) => () => void) {
    cancelPending?.();
    cancelPending = schedule(() => void run());
  }

  function afterChange(then: () => void): () => void {
    const timer = setTimeout(then, CHANGE_DELAY_MS);
    return () => clearTimeout(timer);
  }

  function watchDay() {
    dayTimer = setTimeout(() => {
      void run();
      watchDay();
    }, msToNextDay(new Date()));
  }

  return {
    update(nextJournal, nextTheme) {
      const journalChanged = nextJournal !== journal;
      const themeChanged = nextTheme !== theme;
      journal = nextJournal;
      theme = nextTheme;
      if (journal === null || theme === null) {
        return;
      }
      if (!opened) {
        opened = true;
        runLater(whenIdle);
      } else if (themeChanged) {
        void run();
      } else if (journalChanged) {
        runLater(afterChange);
      }
    },

    setVisible(visible) {
      clearTimeout(dayTimer);
      if (visible) {
        watchDay();
      }
      // Gizlenirken yalnızca bekleyen değişiklik yazılır: Android arka plandaki uygulamayı kapatabilir.
      if (visible || cancelPending) {
        void run();
      }
    },

    dispose() {
      cancelPending?.();
      clearTimeout(dayTimer);
      // Süren yazım biter, yenisi başlamaz.
      journal = null;
    },
  };
}
