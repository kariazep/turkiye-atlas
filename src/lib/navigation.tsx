// Kitaplıksız gezinme: hash adresleri, tarayıcı geçmişi, giriş başına kaydırma konumu ve ekran değişince odağın yeri.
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
import { focusMain } from './overlay';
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

// Çizimden sonra odağın gideceği yer. main: ana bölge (before: gezinme anındaki odaklı öğe). ifLost: yalnızca odak
// boşa düştüyse ana bölge. return: girişten çıkılan rotanın bağlantısı.
type PendingFocus = { kind: 'main'; before: Element | null } | { kind: 'ifLost' } | { kind: 'return'; key: string };

// Girişten ileri gidişle çıkılan rota; index: dokunulan bağlantının o rotaya giden bağlantılar arasındaki sırası.
interface Departure {
  route: Route;
  index: number;
}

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

function currentFocus(): Element | null {
  return typeof document === 'undefined' ? null : document.activeElement;
}

// Verilen rotaya giden bağlantılar: önce ana bölgedekiler, sonra dışındakiler (alt gezinme), belge sırasıyla.
function linksTo(route: Route): HTMLAnchorElement[] {
  if (typeof document === 'undefined') {
    return [];
  }
  const href = formatRoute(route);
  const main = document.querySelector('main');
  const links = Array.from(document.querySelectorAll('a')).filter((link) => link.getAttribute('href') === href);
  const isInMain = (link: Node) => main?.contains(link) === true;
  return [...links.filter(isInMain), ...links.filter((link) => !isInMain(link))];
}

// Kayıtlı sıradaki bağlantıya, o sırada yoksa ilkine odaklanır; bağlantı yoksa ya da odak alamıyorsa false.
function focusLink({ route, index }: Departure): boolean {
  const links = linksTo(route);
  const link = links[index] ?? links[0];
  link?.focus({ preventScroll: true });
  return link !== undefined && document.activeElement === link;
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
  // Giriş kimliği → o girişten ileri gidişle nereye çıkıldığı (yalnızca bellekte).
  const leftForRef = useRef(new Map<string, Departure>());
  const pendingFocusRef = useRef<PendingFocus | null>(null);
  const historyFailedRef = useRef(false);
  const movedRef = useRef(false);

  const commit = useCallback((next: Entry, pending: PendingScroll | null, focus: PendingFocus | null) => {
    pendingScrollRef.current = pending;
    pendingFocusRef.current = focus;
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
      // Geriye ya da adres yazılarak ayrılınan girişin kaydı bayattır. İleriye ayrılınca kalır: ileri girişi o girişten
      // son gidilen yerdir.
      if (!saved || saved.atlasDepth < current.depth) {
        leftForRef.current.delete(current.key);
      }
      let next: Entry;
      let pending: PendingScroll;
      let focus: PendingFocus;
      if (saved) {
        next = { key: saved.atlasKey, route, depth: saved.atlasDepth };
        pending = { kind: 'restore', key: saved.atlasKey };
        focus = { kind: 'return', key: saved.atlasKey };
      } else {
        // Tarayıcının kendisi yeni giriş ekledi (elle yazılan adres ya da işleyicisiz bağlantı).
        next = { key: newKey(), route, depth: current.depth + 1 };
        pending = { kind: 'top' };
        focus = { kind: 'main', before: currentFocus() };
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
      commit(next, pending, focus);
    };
    window.addEventListener('popstate', onHistoryChange);
    window.addEventListener('hashchange', onHistoryChange);
    return () => {
      window.removeEventListener('popstate', onHistoryChange);
      window.removeEventListener('hashchange', onHistoryChange);
    };
  }, [commit, saveScroll]);

  // Ekran çizildikten sonra: ileri gidişte başa, geri gidişte o girişin eski konumuna kaydır; sonra odağı yerleştir.
  useLayoutEffect(() => {
    // Çizilen ekran bu çizimin içinde yönlendirdiyse (ör. silinmiş kendi yerin) bekleyenler yeni girişindir: burada
    // tüketilirse odak sökülecek ana bölgeye gider. Sonraki çizimde işlenir.
    if (entry !== entryRef.current) {
      return;
    }
    const pending = pendingScrollRef.current;
    const focus = pendingFocusRef.current;
    pendingScrollRef.current = null;
    pendingFocusRef.current = null;
    if (pending !== null) {
      scrollToY(pending.kind === 'top' ? 0 : (scrollPositionsRef.current.get(pending.key) ?? 0));
    }
    if (focus === null || typeof document === 'undefined') {
      return;
    }
    if (focus.kind === 'ifLost') {
      if (!document.activeElement || document.activeElement === document.body) {
        focusMain();
      }
      return;
    }
    if (focus.kind === 'main') {
      // Ekran bu çizimde odağı kendisi aldıysa (ör. arama kutusunun autoFocus'u) dokunulmaz.
      const active = document.activeElement;
      if (!active || active === document.body || active === focus.before) {
        focusMain();
      }
      return;
    }
    const departure = leftForRef.current.get(focus.key);
    if (!departure || !focusLink(departure)) {
      focusMain();
    }
  }, [entry]);

  const navigate = useCallback(
    (route: Route, options: NavigateOptions = {}) => {
      const current = entryRef.current;
      const replace = options.replace === true;
      // Açık ekrana yeniden gidiş kopya giriş eklemez: eklese geri tuşu aynı ekranda kalır.
      if (!replace && sameRoute(route, current.route)) {
        if (options.keepScroll !== true) {
          scrollToY(0);
        }
        return;
      }
      saveScroll(current.key);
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
      const keep = options.keepScroll === true;
      const active = currentFocus();
      if (!replace) {
        if (keep) {
          // Kayıt yazılmayan yeni gidiş: girişin eski kaydı artık ileride olmayan bir ekranı gösterir.
          leftForRef.current.delete(current.key);
        } else {
          // Dokunulan bağlantı çizimden önce okunur. Odak bir bağlantıda değilse sıra -1'dir: dönüşte ilk bağlantı.
          const index = linksTo(route).findIndex((link) => link === active);
          leftForRef.current.set(current.key, { route, index });
        }
      }
      const focus: PendingFocus = replace ? { kind: 'ifLost' } : { kind: 'main', before: active };
      commit(next, keep ? null : { kind: 'top' }, keep ? null : focus);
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
        leftForRef.current.delete(current.key);
        stack.pop();
        const previous = stack[stack.length - 1];
        commit(previous, { kind: 'restore', key: previous.key }, { kind: 'return', key: previous.key });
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
