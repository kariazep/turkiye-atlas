// Kapanış koruması: sayfayı (işaret sayfası, tanıtım) kapatan çift dokunuşun ikincisi, arkadan çıkan alt gezinmeye ya
// da listeye düşmesin. Kapanıştan sonra kısa süre dokunma ve fare tıklaması, ekrandaki hiçbir öğeye ulaşmadan yok
// sayılır. Klavyeyle üretilen tıklamanın (Enter, Space) detail'i 0'dır, o geçer; geri tuşu tıklama değildir.
import { createContext, useCallback, useContext, useEffect, useMemo, useRef } from 'react';
import { isSheetArmed } from './markSheetLogic';

interface CloseGuard {
  // Kapanış anında çağrılır; süre her çağrıda yeniden başlar.
  start: () => void;
  // Sayfa yeniden açılınca çağrılır: süren koruma biter.
  cancel: () => void;
}

// Sayfa kapanınca sökülen bileşende değil, sağlayıcısında kullanılır. Dönen nesne now değişmedikçe aynı kalır.
export function useCloseGuard(now: () => number): CloseGuard {
  // Son kapanış anı; koruma yokken null.
  const closingAt = useRef<number | null>(null);

  useEffect(() => {
    const swallow = (event: MouseEvent) => {
      if (event.detail !== 0 && closingAt.current !== null && !isSheetArmed(closingAt.current, now())) {
        event.preventDefault();
        event.stopPropagation();
      }
    };
    document.addEventListener('click', swallow, true);
    return () => document.removeEventListener('click', swallow, true);
  }, [now]);

  const start = useCallback(() => {
    closingAt.current = now();
  }, [now]);
  const cancel = useCallback(() => {
    closingAt.current = null;
  }, []);
  return useMemo(() => ({ start, cancel }), [start, cancel]);
}

// Uygulama düzeyindeki koruma (MarkSheetProvider): sayfanın kapanışı ekranı da değiştiriyorsa ekranın kendi koruması
// onunla sökülürdü (gezi kaydedilince ya da silinince). Sağlayıcı yokken korumaz.
export const AppCloseGuardContext = createContext<() => void>(() => {});

export function useAppCloseGuard(): () => void {
  return useContext(AppCloseGuardContext);
}
