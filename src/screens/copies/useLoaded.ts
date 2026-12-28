// Eşzamansız bir okumanın ekrandaki durumu (Eski kopyalar listesi ve Ayarlar'daki sayısı).
import { useCallback, useEffect, useState } from 'react';

export type Loaded<T> = { status: 'loading' } | { status: 'error' } | { status: 'ready'; value: T };

// load kararlı bir işlev olmalıdır; enabled false iken okunmaz. İkinci dönüş yeniden okur: eski sonuç yenisi gelene
// kadar ekranda kalır, hata ise hemen "yükleniyor"a döner.
export function useLoaded<T>(load: () => Promise<T>, enabled: boolean): [Loaded<T>, () => void] {
  const [state, setState] = useState<Loaded<T>>({ status: 'loading' });
  const [round, setRound] = useState(0);

  useEffect(() => {
    if (!enabled) {
      return;
    }
    let stale = false;
    load().then(
      (value) => {
        if (!stale) {
          setState({ status: 'ready', value });
        }
      },
      () => {
        if (!stale) {
          setState({ status: 'error' });
        }
      },
    );
    return () => {
      stale = true;
    };
  }, [load, enabled, round]);

  const reload = useCallback(() => {
    setState((current) => (current.status === 'error' ? { status: 'loading' } : current));
    setRound((current) => current + 1);
  }, []);

  return [state, reload];
}
