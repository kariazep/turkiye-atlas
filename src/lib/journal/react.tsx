// Defterin React bağlantısı: sağlayıcı ve useJournal kancası (useSyncExternalStore üzerine).
import { createContext, useCallback, useContext, useEffect, useState, useSyncExternalStore, type ReactNode } from 'react';
import { createPlatformJournalStorage } from './capacitorStorage';
import {
  createJournalController,
  readyState,
  type JournalController,
  type JournalState,
} from './controller';
import { EMPTY_JOURNAL, type Journal } from './model';
import { createJournalStorage, createMemoryAdapter } from './storage';

// Bellekte, kalıcı olmayan depo.
const memoryStorage = () => createJournalStorage(createMemoryAdapter());

// Durum ve denetleyicinin işlemleri; yaşam döngüsü (load, subscribe, dispose) sağlayıcıda kalır.
export type JournalApi = JournalState & Omit<JournalController, 'getState' | 'subscribe' | 'load' | 'dispose'>;

// Sağlayıcı yokken (ör. tek ekranın sunucu tarafı çizimi) kullanılan, hiçbir şey kaydetmeyen boş defter.
const inertController = createJournalController({
  storage: memoryStorage(),
  initialState: readyState(EMPTY_JOURNAL),
});

const JournalContext = createContext<JournalController>(inertController);

interface JournalProviderProps {
  children: ReactNode;
  // Testler için hazır denetleyici.
  controller?: JournalController;
  // Testler ve sunucu tarafı çizim için: hazır durumda bu defterle başlar, hiçbir şey kalıcı olmaz.
  initialJournal?: Journal;
  // Testler için tam başlangıç durumu (ör. kaydetme hatası).
  initialState?: JournalState;
}

export function JournalProvider({ children, controller, initialJournal, initialState }: JournalProviderProps) {
  // Denetleyici uygulama açılışında bir kez kurulur.
  const [value] = useState<JournalController>(() => {
    if (controller) {
      return controller;
    }
    if (initialState || initialJournal) {
      return createJournalController({
        storage: memoryStorage(),
        initialState: initialState ?? readyState(initialJournal ?? EMPTY_JOURNAL),
      });
    }
    return createJournalController({ storage: createPlatformJournalStorage() });
  });

  // Açılışta yükle; load() bir kez çalışır, StrictMode'un çift etkisi zararsızdır.
  useEffect(() => {
    void value.load();
  }, [value]);

  // Uygulama arka plana geçerken ya da sayfa kapanırken bekleyen not hemen yazılır.
  useEffect(() => {
    const flushNow = () => {
      void value.flush();
    };
    const onVisibilityChange = () => {
      if (document.visibilityState === 'hidden') {
        flushNow();
      }
    };
    document.addEventListener('visibilitychange', onVisibilityChange);
    window.addEventListener('pagehide', flushNow);
    return () => {
      document.removeEventListener('visibilitychange', onVisibilityChange);
      window.removeEventListener('pagehide', flushNow);
    };
  }, [value]);

  return <JournalContext.Provider value={value}>{children}</JournalContext.Provider>;
}

// Sayılarını defterden hesaplayan ekranlar için: defter yüklenirken ve dosyası okunamadıysa null. O durumda boş görünen
// defterden yanlış sayı çıkmasın; ekran yalnızca başlığını ve JournalNotice'i çizer.
export function useReadableJournal(): Journal | null {
  const { status, notice, journal } = useJournal();
  return status === 'ready' && notice !== 'load-failed' ? journal : null;
}

// Defteri değiştiren düğmeler çizilsin mi: yüklenirken, dosyası okunamadıysa ve geçiş kopyası yazılamadığı için kaydetme
// kapalıysa false.
export function useEditableJournal(): boolean {
  const { status, notice } = useJournal();
  return status === 'ready' && notice !== 'load-failed' && notice !== 'migration-blocked';
}

// Defteri yalnızca gerektiğinde okuyan işlev: çağıran, defter değişince yeniden çizilmez.
export function useJournalReader(): () => Journal {
  const { getState } = useContext(JournalContext);
  return useCallback(() => getState().journal, [getState]);
}

export function useJournal(): JournalApi {
  const controller = useContext(JournalContext);
  const state = useSyncExternalStore(controller.subscribe, controller.getState, controller.getState);
  return {
    ...state,
    setWish: controller.setWish,
    addVisit: controller.addVisit,
    updateVisit: controller.updateVisit,
    removeVisit: controller.removeVisit,
    setAgain: controller.setAgain,
    setVisitVenue: controller.setVisitVenue,
    setGoal: controller.setGoal,
    setStampThreshold: controller.setStampThreshold,
    createTrip: controller.createTrip,
    updateTrip: controller.updateTrip,
    deleteTrip: controller.deleteTrip,
    setTripRoute: controller.setTripRoute,
    createList: controller.createList,
    updateList: controller.updateList,
    deleteList: controller.deleteList,
    setListItem: controller.setListItem,
    createOwn: controller.createOwn,
    updateOwn: controller.updateOwn,
    deleteOwn: controller.deleteOwn,
    createOwnMany: controller.createOwnMany,
    deleteOwnMany: controller.deleteOwnMany,
    setRanking: controller.setRanking,
    deleteRanking: controller.deleteRanking,
    setClosed: controller.setClosed,
    undo: controller.undo,
    dismissUndo: controller.dismissUndo,
    flush: controller.flush,
    retryLoad: controller.retryLoad,
    retrySave: controller.retrySave,
    replaceJournal: controller.replaceJournal,
    listCopies: controller.listCopies,
    readCopy: controller.readCopy,
    removeCopy: controller.removeCopy,
  };
}
