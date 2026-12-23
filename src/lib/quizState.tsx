// Yarışmanın durumu (kapsam seçimi ve yarım tur): yalnızca bellekte, uygulama açıkken.
// Başka ekrana gidip dönünce tur sürsün diye ekranın dışında tutulur; diske, tarayıcı deposuna ya da adrese yazılmaz.
import { createContext, useContext, useState, useSyncExternalStore, type ReactNode } from 'react';
import type { QuizGame } from './quizGame';

// Doğru yanıtların illeri: bütün Türkiye ya da gidilen iller. Çip sırasıyla.
export const QUIZ_SCOPES = ['all', 'visited'] as const;
export type QuizScope = (typeof QUIZ_SCOPES)[number];

export interface QuizState {
  readonly scope: QuizScope;
  // null: giriş. Biten tur, yenisi başlayana ya da ekran yeniden açılana kadar durur.
  readonly game: QuizGame | null;
}

export interface QuizStore {
  getState: () => QuizState;
  subscribe: (listener: () => void) => () => void;
  setScope: (scope: QuizScope) => void;
  // İşlem o anki tura uygulanır, çizildiği andakine değil: art arda iki dokunuşun ikincisi ilkinin sonucunu görür.
  // Turun son hâlini döndürür.
  editGame: (edit: (game: QuizGame | null) => QuizGame | null) => QuizGame | null;
}

export function createQuizStore(initial: Partial<QuizState> = {}): QuizStore {
  let state: QuizState = { scope: 'all', game: null, ...initial };
  const listeners = new Set<() => void>();
  const update = (next: QuizState) => {
    if (next.scope === state.scope && next.game === state.game) {
      return;
    }
    state = next;
    for (const listener of [...listeners]) {
      listener();
    }
  };
  return {
    getState: () => state,
    subscribe: (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    setScope: (scope) => update({ ...state, scope }),
    editGame: (edit) => {
      update({ ...state, game: edit(state.game) });
      return state.game;
    },
  };
}

// Sağlayıcı yokken (ör. tek ekranın sunucu tarafı çizimi) kullanılan, hiçbir yere bağlı olmayan depo.
const fallbackStore = createQuizStore();

const QuizContext = createContext<QuizStore>(fallbackStore);

interface QuizProviderProps {
  children: ReactNode;
  // Testler için hazır depo.
  store?: QuizStore;
}

export function QuizProvider({ children, store }: QuizProviderProps) {
  // Depo uygulama açılışında bir kez kurulur; ekranlar değişse de yaşar.
  const [value] = useState<QuizStore>(() => store ?? createQuizStore());
  return <QuizContext.Provider value={value}>{children}</QuizContext.Provider>;
}

export type QuizApi = QuizState & Pick<QuizStore, 'setScope' | 'editGame'>;

export function useQuiz(): QuizApi {
  const store = useContext(QuizContext);
  const state = useSyncExternalStore(store.subscribe, store.getState, store.getState);
  return { ...state, setScope: store.setScope, editGame: store.editGame };
}
