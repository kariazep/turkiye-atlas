// Çizim dışındaki son hata (olay işleyicisi, zamanlayıcı, karşılanmayan söz). Yalnızca bellekte tutulur: diske ya da
// tarayıcı depolamasına yazılmaz, hiçbir yere gönderilmez. Yalnızca kurtarma ekranının hata ayrıntısında görünür.
import { summarizeError, type ErrorSummary } from './errorReport';

let last: ErrorSummary | null = null;

export function lastBackgroundError(): ErrorSummary | null {
  return last;
}

// Dönen işlev dinleyicileri kaldırır ve tutulan hatayı siler.
export function watchBackgroundErrors(target: Pick<EventTarget, 'addEventListener' | 'removeEventListener'>): () => void {
  const onError = (event: Event) => {
    const { error, message } = event as Event & { error?: unknown; message?: unknown };
    // Tarayıcı hata nesnesini vermeyebilir; o zaman yalnızca iletisi vardır.
    last = summarizeError(error ?? message);
  };
  const onRejection = (event: Event) => {
    last = summarizeError((event as Event & { reason?: unknown }).reason);
  };
  target.addEventListener('error', onError);
  target.addEventListener('unhandledrejection', onRejection);
  return () => {
    target.removeEventListener('error', onError);
    target.removeEventListener('unhandledrejection', onRejection);
    last = null;
  };
}
