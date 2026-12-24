// Kitaplıksız gezinme: hash adresleri, tarayıcı geçmişi ve giriş başına kaydırma konumu.
// Kaynak gerçek React durumudur; geçmiş (History API) kısıtlıysa gezinme bellekte sürer.
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type MouseEvent,
  type ReactNode,
  type Ref,
} from 'react';
import { NEARBY_ROUTE, formatRoute, parentRoute, parseRoute, sameRoute, type Route } from './route';

export interface NavigateOptions {
  // Geçerli girişi değiştirir; yeni giriş eklemez.
  replace?: boolean;
  // Kaydırma konumuna dokunmaz (ör. bölüm sekmesi kendi kaydırmasını yapar).
  keepScroll?: boolean;
}

export interface Navigation {
  route: Route;
  navigate: (route: Route, options?: NavigateOptions) => void;
  // Görünür geri düğmesi: önceki uygulama içi giriş varsa geri gider, yoksa mantıksal üst ekrana geçer. parent: üst
  // ekranı adresinden bilinmeyen ekran (kendi yerini düzenleme) onu kendisi verir.
  back: (parent?: Route) => void;
  // Silinen şeyin ekranından çıkış: önceki giriş verilen ekransa geri gider, değilse geçerli girişin yerine onu koyar.
  // Böylece silinen adres geçmişte kalmaz ve aynı ekran art arda iki kez bulunmaz.
  backTo: (route: Route) => void;
  // Geçerli ekrana geri ya da ileri ile mi gelindi; yeni gidişte, replace'te ve ilk açılışta false.
  restored: boolean;
  // Çizimi beklemeden, o anki ekran ve açılıştan beri gezinilip gezinilmediği (widget'a dokunuş). Kimliği değişmez.
  peek: () => { route: Route; moved: boolean };
  // Sağlayıcı yokken (ör. sunucu tarafı test çizimi) false; bağlantılar o zaman tarayıcının kendi davranışına bırakılır.
  active: boolean;
}

const noop = () => {};

const inactiveNavigation: Navigation = {
  route: NEARBY_ROUTE,
  navigate: noop,
  back: noop,
  backTo: noop,
  restored: false,
  peek: () => ({ route: NEARBY_ROUTE, moved: false }),
  active: false,
};

const NavigationContext = createContext<Navigation>(inactiveNavigation);

export function useNavigation(): Navigation {
  return useContext(NavigationContext);
}

// Bir geçmiş girişi: kimlik (kaydırma konumu için), rota ve uygulama içi derinlik (0 = ilk giriş).
interface Entry {
  key: string;
  route: Route;
  depth: number;
}

// history.state içine yazılan biçim.
interface HistoryEntryState {
  atlasKey: string;
  atlasDepth: number;
}

type PendingScroll = { kind: 'top' } | { kind: 'restore'; key: string };

const hasWindow = () => typeof window !== 'undefined';

// Oturum içinde benzersiz giriş kimliği; yeniden yüklemede eski kimliklerle karışmasın diye önek taşır.
const sessionPrefix = Math.random().toString(36).slice(2, 8);
let keyCounter = 0;
function newKey(): string {
  keyCounter += 1;
  return `${sessionPrefix}-${keyCounter}`;
}

function readEntryState(value: unknown): HistoryEntryState | undefined {
  if (value === null || typeof value !== 'object') {
    return undefined;
  }
  const state = value as Partial<HistoryEntryState>;
  if (typeof state.atlasKey !== 'string' || typeof state.atlasDepth !== 'number') {
    return undefined;
  }
  return { atlasKey: state.atlasKey, atlasDepth: state.atlasDepth };
}

function toEntryState(entry: Entry): HistoryEntryState {
  return { atlasKey: entry.key, atlasDepth: entry.depth };
}

function currentHistoryState(): unknown {
  try {
    return window.history.state;
  } catch {
    return undefined;
  }
}

function currentHash(): string {
  try {
    return window.location.hash;
  } catch {
    return '';
  }
}

function currentScrollY(): number {
  return hasWindow() ? window.scrollY : 0;
}

function scrollToY(y: number): void {
  if (!hasWindow()) {
    return;
  }
  try {
    window.scrollTo(0, y);
  } catch {
    // Kaydırma yapılamazsa ekran yine doğru çizilir.
  }
}

function readInitialEntry(): Entry {
  if (!hasWindow()) {
    return { key: 'initial', route: NEARBY_ROUTE, depth: 0 };
  }
  const route = parseRoute(currentHash());
  const saved = readEntryState(currentHistoryState());
  if (saved) {
    return { key: saved.atlasKey, route, depth: saved.atlasDepth };
  }
  return { key: newKey(), route, depth: 0 };
}

export function NavigationProvider({ children }: { children: ReactNode }) {
  const [entry, setEntry] = useState<Entry>(readInitialEntry);
  const [restored, setRestored] = useState(false);

  // Olay işleyicilerinin her zaman güncel girişi görmesi için.
  const entryRef = useRef(entry);
  // Geçmiş kısıtlıysa kullanılan bellek yığını; en üstteki giriş geçerli ekrandır.
  const stackRef = useRef<Entry[]>([entry]);
  // Giriş kimliği → son kaydırma konumu (yalnızca bellekte).
  const scrollPositionsRef = useRef(new Map<string, number>());
  const pendingScrollRef = useRef<PendingScroll | null>(null);
  const historyFailedRef = useRef(false);
  const movedRef = useRef(false);

  const commit = useCallback((next: Entry, pending: PendingScroll | null) => {
    pendingScrollRef.current = pending;
    entryRef.current = next;
    movedRef.current = true;
    // İkisi aynı çizimde değişir.
    setEntry(next);
    setRestored(pending?.kind === 'restore');
  }, []);

  const saveScroll = useCallback((key: string) => {
    scrollPositionsRef.current.set(key, currentScrollY());
  }, []);

  // Açılışta: kaydırmayı kendimiz yönetiriz ve ilk girişi geçmişe işaretleriz.
  useEffect(() => {
    const first = entryRef.current;
    try {
      window.history.scrollRestoration = 'manual';
      window.history.replaceState(toEntryState(first), '', formatRoute(first.route));
    } catch {
      historyFailedRef.current = true;
    }
  }, []);

  // Geri/ileri ve elle değiştirilen hash.
  useEffect(() => {
    const onHistoryChange = () => {
      const current = entryRef.current;
      const route = parseRoute(currentHash());
      const saved = readEntryState(currentHistoryState());
      // popstate ardından gelen hashchange aynı girişi bir kez daha bildirir.
      if (saved && saved.atlasKey === current.key && sameRoute(route, current.route)) {
        return;
      }
      saveScroll(current.key);
      let next: Entry;
      let pending: PendingScroll;
      if (saved) {
        next = { key: saved.atlasKey, route, depth: saved.atlasDepth };
        pending = { kind: 'restore', key: saved.atlasKey };
      } else {
        // Tarayıcının kendisi yeni giriş ekledi (elle yazılan adres ya da işleyicisiz bağlantı).
        next = { key: newKey(), route, depth: current.depth + 1 };
        pending = { kind: 'top' };
        try {
          window.history.replaceState(toEntryState(next), '');
        } catch {
          historyFailedRef.current = true;
        }
      }
      const stack = stackRef.current;
      const index = stack.findIndex((item) => item.key === next.key);
      if (index >= 0) {
        stack.length = index + 1;
        stack[index] = next;
      } else {
        stack.push(next);
      }
      commit(next, pending);
    };
    window.addEventListener('popstate', onHistoryChange);
    window.addEventListener('hashchange', onHistoryChange);
    return () => {
      window.removeEventListener('popstate', onHistoryChange);
      window.removeEventListener('hashchange', onHistoryChange);
    };
  }, [commit, saveScroll]);

  // Ekran çizildikten sonra: ileri gidişte başa, geri gidişte o girişin eski konumuna kaydır.
  useLayoutEffect(() => {
    const pending = pendingScrollRef.current;
    pendingScrollRef.current = null;
    if (pending === null) {
      return;
    }
    scrollToY(pending.kind === 'top' ? 0 : (scrollPositionsRef.current.get(pending.key) ?? 0));
  }, [entry]);

  const navigate = useCallback(
    (route: Route, options: NavigateOptions = {}) => {
      const current = entryRef.current;
      saveScroll(current.key);
      const replace = options.replace === true;
      const next: Entry = replace
        ? { key: current.key, route, depth: current.depth }
        : { key: newKey(), route, depth: current.depth + 1 };
      if (!historyFailedRef.current) {
        try {
          if (replace) {
            window.history.replaceState(toEntryState(next), '', formatRoute(route));
          } else {
            window.history.pushState(toEntryState(next), '', formatRoute(route));
          }
        } catch {
          historyFailedRef.current = true;
        }
      }
      const stack = stackRef.current;
      if (replace && stack.length > 0) {
        stack[stack.length - 1] = next;
      } else {
        stack.push(next);
      }
      commit(next, options.keepScroll === true ? null : { kind: 'top' });
    },
    [commit, saveScroll],
  );

  const back = useCallback((parent?: Route) => {
    const current = entryRef.current;
    if (current.depth > 0) {
      if (!historyFailedRef.current) {
        try {
          window.history.back();
          return;
        } catch {
          historyFailedRef.current = true;
        }
      }
      // Geçmiş kullanılamıyorsa bellek yığınından bir önceki ekrana dön.
      const stack = stackRef.current;
      if (stack.length > 1) {
        saveScroll(current.key);
        stack.pop();
        const previous = stack[stack.length - 1];
        commit(previous, { kind: 'restore', key: previous.key });
        return;
      }
    }
    // Doğrudan derin bağlantıyla açıldı: mantıksal üst ekrana geç (giriş eklemeden).
    navigate(parent ?? parentRoute(current.route), { replace: true });
  }, [commit, navigate, saveScroll]);

  const backTo = useCallback(
    (route: Route) => {
      const stack = stackRef.current;
      const previous = stack.at(-2);
      // Derinlik de tutmalı: sayfa yeniden yüklendikten sonra yığının sırası geçmişinkinden farklı olabilir.
      if (previous && previous.depth === entryRef.current.depth - 1 && sameRoute(previous.route, route)) {
        back();
      } else {
        navigate(route, { replace: true });
      }
    },
    [back, navigate],
  );

  const peek = useCallback(() => ({ route: entryRef.current.route, moved: movedRef.current }), []);

  const value = useMemo<Navigation>(
    () => ({ route: entry.route, navigate, back, backTo, restored, peek, active: true }),
    [entry.route, navigate, back, backTo, restored, peek],
  );

  return <NavigationContext.Provider value={value}>{children}</NavigationContext.Provider>;
}

interface LinkProps {
  to: Route;
  replace?: boolean;
  className?: string;
  children: ReactNode;
  'aria-label'?: string;
  ariaCurrent?: 'page' | 'true';
  // Dokunuşu ekran kendisi karşılayabilir: true dönerse gezinilmez. onOpen'dan önce çağrılır.
  onActivate?: () => boolean;
  // Bağlantı uygulama içinde açılırken, ekran değişmeden hemen önce.
  onOpen?: () => void;
  ref?: Ref<HTMLAnchorElement>;
}

// Uygulama içi bağlantı: gerçek <a href="#/...">; tıklamada geçmişi kendimiz yönetiriz.
export function Link({ to, replace, className, children, 'aria-label': ariaLabel, ariaCurrent, onActivate, onOpen, ref }: LinkProps) {
  const { navigate, active } = useNavigation();
  const onClick = (event: MouseEvent<HTMLAnchorElement>) => {
    if (
      !active ||
      event.defaultPrevented ||
      event.button !== 0 ||
      event.metaKey ||
      event.ctrlKey ||
      event.shiftKey ||
      event.altKey
    ) {
      return;
    }
    event.preventDefault();
    if (onActivate?.()) {
      return;
    }
    onOpen?.();
    navigate(to, { replace });
  };
  return (
    <a
      ref={ref}
      href={formatRoute(to)}
      onClick={onClick}
      className={className}
      aria-label={ariaLabel}
      aria-current={ariaCurrent}
    >
      {children}
    </a>
  );
}
