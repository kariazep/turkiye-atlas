import { useEffect } from 'react';
import { useJournal } from '../lib/journal/react';
import { strings } from '../strings';
import { useMarkSheetStatus } from './markSheetContext';
import { undoRemainingMs, undoText } from './undoLogic';

// Son defter işlemini geri alan çubuk; alt gezinmenin hemen üstünde 6 saniye durur. İşaret sayfası açıkken görünmez.
// Kap her zaman çizilir: ekran okuyucu, sonradan gelen metni ancak önceden var olan durum bölgesinde okur.
// Ekran değişince bileşen yeniden kurulur; süre bir andan hesaplandığı için baştan başlamaz.
export function UndoBar() {
  const { undoable, undo, dismissUndo } = useJournal();
  const sheet = useMarkSheetStatus();

  useEffect(() => {
    const remaining = undoRemainingMs(undoable, sheet, Date.now());
    if (remaining === null) {
      return undefined;
    }
    const timer = setTimeout(dismissUndo, remaining);
    return () => clearTimeout(timer);
  }, [undoable, sheet, dismissUndo]);

  return (
    <div role="status">
      {undoable && !sheet.open ? (
        <div className="flex items-center justify-between gap-inline bg-ink py-2 pr-[calc(var(--spacing-margin)+env(safe-area-inset-right))] pl-[calc(var(--spacing-margin)+env(safe-area-inset-left))] font-sans text-body text-paper">
          <span>{undoText(undoable)}</span>
          <button
            type="button"
            onClick={undo}
            className="min-h-touch-min min-w-touch-min shrink-0 font-semibold underline"
          >
            {strings.undo.action}
          </button>
        </div>
      ) : null}
    </div>
  );
}
