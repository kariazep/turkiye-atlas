import { useLayoutEffect, useRef } from 'react';
import type { Journal } from '../lib/journal/model';
import { focusMain } from '../lib/overlay';

// "Geri al"a dokununca çubuk, bazen satır da kaybolur; odak boşa düştüyse ekranın ana bölgesine verilir.
export function useLostFocusRescue(journal: Journal) {
  const previous = useRef(journal);
  useLayoutEffect(() => {
    if (previous.current !== journal) {
      previous.current = journal;
      if (document.activeElement === document.body) {
        focusMain();
      }
    }
  }, [journal]);
}
