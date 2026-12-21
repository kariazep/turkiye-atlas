// Defterin React bağlantısı: sağlayıcı ve useJournal kancası (useSyncExternalStore üzerine).
import { createContext, useContext, useEffect, useState, useSyncExternalStore, type ReactNode } from 'react';
import type { RecordType } from '../route';
import { createPlatformJournalStorage } from './capacitorStorage';
import {
  createJournalController,
  readyState,
  type JournalController,
  type JournalState,
  type ReplaceOutcome,
} from './controller';
import { EMPTY_JOURNAL, type Journal } from './model';
import { createJournalStorage, createMemoryAdapter } from './storage';

// Bellekte, kalıcı olmayan depo.
const memoryStorage = () => createJournalStorage(createMemoryAdapter());

export interface JournalApi extends JournalState {
  mark: (type: RecordType, id: string) => void;
  unmark: (type: RecordType, id: string) => void;
  setDate: (type: RecordType, id: string, date: string) => void;
  setNote: (type: RecordType, id: string, note: string) => void;
  flush: () => Promise<void>;
  retrySave: () => void;
  replaceJournal: (next: Journal) => Promise<ReplaceOutcome>;
}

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

export function useJournal(): JournalApi {
  const controller = useContext(JournalContext);
  const state = useSyncExternalStore(controller.subscribe, controller.getState, controller.getState);
  return {
    ...state,
    mark: controller.mark,
    unmark: controller.unmark,
    setDate: controller.setDate,
    setNote: controller.setNote,
    flush: controller.flush,
    retrySave: controller.retrySave,
    replaceJournal: controller.replaceJournal,
  };
}
