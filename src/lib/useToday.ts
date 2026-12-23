// Yerel bugün. Her çizimde yeniden okunur; ekran açıkken gün değiştiyse uygulama öne gelince de yeniden çizdirir.
import { useSyncExternalStore } from 'react';
import { todayIso } from './journal/model';

const clock = () => new Date();

function subscribe(onChange: () => void): () => void {
  document.addEventListener('visibilitychange', onChange);
  return () => document.removeEventListener('visibilitychange', onChange);
}

// readNow: saat; yalnızca testler verir.
export function useToday(readNow: () => Date = clock): string {
  const today = () => todayIso(readNow());
  // Değer gün metnidir: aynı günde öne gelmek yeniden çizdirmez.
  return useSyncExternalStore(subscribe, today, today);
}
