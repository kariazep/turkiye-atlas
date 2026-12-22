// Çift dokunuş koruması: görünen düğmeler değişince ikinci dokunuş yeni gelen düğmeye düşebilir (markSheetLogic.ts,
// isSheetArmed).
import { useState } from 'react';
import { isSheetArmed } from './markSheetLogic';

// Dönen işlev: o anki dokunuş geçerli mi. Süre, state her değiştiğinde yeniden başlar; guardFirst ise ilk çizimde de.
export function useTapGuard(state: string | boolean, now: () => number, guardFirst: boolean): () => boolean {
  const [shown, setShown] = useState(() => ({ state, at: guardFirst ? now() : null }));
  if (shown.state !== state) {
    setShown({ state, at: now() });
  }
  return () => shown.at === null || isSheetArmed(shown.at, now());
}
