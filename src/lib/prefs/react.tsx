// Cihaz ayarlarının React bağlantısı: sağlayıcı ve usePrefs kancası (defterin sağlayıcısıyla aynı düzen).
import { Capacitor } from '@capacitor/core';
import { createContext, useContext, useEffect, useState, useSyncExternalStore, type ReactNode } from 'react';
import { createCapacitorAdapter } from '../journal/capacitorStorage';
import { createMemoryAdapter, type FileAdapter } from '../journal/storage';
import { createPrefsController, type PrefsController } from './controller';
import type { Prefs } from './prefs';

// Telefonda defterle aynı özel klasör, başka her yerde bellek.
function platformAdapter(): FileAdapter {
  const native = typeof window !== 'undefined' && Capacitor.isNativePlatform();
  return native ? createCapacitorAdapter() : createMemoryAdapter();
}

// Sağlayıcı yokken (ör. tek ekranın sunucu tarafı çizimi): ayarlar okunmamış sayılır, hiçbir şey kalıcı olmaz.
const inertController = createPrefsController(createMemoryAdapter());

// Uygulamanın denetleyicisi; main.tsx açılışta bir kez kurar.
export function createPlatformPrefsController(): PrefsController {
  return createPrefsController(platformAdapter());
}

const PrefsContext = createContext<PrefsController>(inertController);

interface PrefsProviderProps {
  children: ReactNode;
  // Testler ve sunucu tarafı çizim için: bu ayarlarla başlar, hiçbir şey kalıcı olmaz.
  initialPrefs?: Prefs;
  // Dışarıda kurulmuş denetleyici (main.tsx, testler); verilirse initialPrefs kullanılmaz.
  controller?: PrefsController;
}

export function PrefsProvider({ children, initialPrefs, controller }: PrefsProviderProps) {
  // Denetleyici uygulama açılışında bir kez kurulur.
  const [value] = useState<PrefsController>(
    () => controller ?? (initialPrefs ? createPrefsController(createMemoryAdapter(), initialPrefs) : createPlatformPrefsController()),
  );

  // Açılışta oku; load() bir kez çalışır, StrictMode'un çift etkisi zararsızdır.
  useEffect(() => {
    void value.load();
  }, [value]);

  return <PrefsContext.Provider value={value}>{children}</PrefsContext.Provider>;
}

export interface PrefsApi {
  // Dosya okunana (ya da ilk seçim yapılana) kadar null.
  prefs: Prefs | null;
  recordBackup: PrefsController['recordBackup'];
  setAppearance: PrefsController['setAppearance'];
  markIntroSeen: PrefsController['markIntroSeen'];
  addRecentSearch: PrefsController['addRecentSearch'];
  clearRecentSearches: PrefsController['clearRecentSearches'];
  editRoute: PrefsController['editRoute'];
  recordQuizScore: PrefsController['recordQuizScore'];
}

export function usePrefs(): PrefsApi {
  const controller = useContext(PrefsContext);
  const prefs = useSyncExternalStore(controller.subscribe, controller.getState, controller.getState);
  const { recordBackup, setAppearance, markIntroSeen, addRecentSearch, clearRecentSearches, editRoute, recordQuizScore } = controller;
  return { prefs, recordBackup, setAppearance, markIntroSeen, addRecentSearch, clearRecentSearches, editRoute, recordQuizScore };
}
