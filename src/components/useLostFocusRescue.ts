import { useLayoutEffect, useRef } from 'react';
import type { Journal } from '../lib/journal/model';
import { focusMain } from '../lib/overlay';

// "Geri al"a dokununca çubuk, bazen satır da kaybolur; odak boşa düştüyse ekranın ana bölgesine verilir.
// shown: çağıran bölüm çizili mi. Bölüm o değişiklikle belirdiyse ya da kalktıysa da kurtarılır.
export function useLostFocusRescue(journal: Journal, shown = true) {
  const previous = useRef({ journal, shown });
  useLayoutEffect(() => {
    const before = previous.current;
    previous.current = { journal, shown };
    if (before.journal !== journal && (before.shown || shown) && document.activeElement === document.body) {
      focusMain();
    }
  }, [journal, shown]);
}
