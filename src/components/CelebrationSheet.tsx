// Kutlama: ilin damgası tamamlanınca, işaret sayfası kapandıktan sonra ekranın altından açılan <dialog>. İşaret
// sayfasıyla aynı yöntemle açılıp kapanır (overlay.ts); MarkSheetProvider çizer ve ne zaman açılacağına o karar verir.
import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { provinces } from '../data/provinces';
import { useNavigation } from '../lib/navigation';
import { closeDialog, openDialog, registerOverlay, rescueFocus } from '../lib/overlay';
import { sameRoute } from '../lib/route';
import { strings } from '../strings';
import type { Celebration } from './celebrationLogic';
import { Stamp } from './Stamp';
import { useTapGuard } from './useTapGuard';

const BUTTON_BASE =
  'flex min-h-touch w-full items-center justify-center rounded-full px-margin py-2 font-sans text-body font-semibold';

interface CelebrationSheetProps {
  celebration: Celebration;
  now: () => number;
  // Kapatma istendi; "close" olayı ve onClosed bundan hemen sonra gelir.
  onClosing: () => void;
  onClosed: () => void;
}

export function CelebrationSheet({ celebration, now, onClosing, onClosed }: CelebrationSheetProps) {
  const { plate, date, places, foods, stamps } = celebration;
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleRef = useRef<HTMLHeadingElement>(null);
  // İşaret sayfası kapanınca odağın döndüğü öğe.
  const openerRef = useRef<Element | null>(null);
  const isArmed = useTapGuard(true, now, true);
  const titleId = useId();
  const { route, navigate } = useNavigation();
  const [openedRoute] = useState(route);

  const finish = useCallback(() => {
    rescueFocus(openerRef.current);
    onClosed();
  }, [onClosed]);

  const close = useCallback(() => {
    if (dialogRef.current) {
      onClosing();
      closeDialog(dialogRef.current, finish);
    }
  }, [finish, onClosing]);

  // Bir kez açılır. Odak açıldıktan sonra başlığa verilir: showModal() ilk düğmeyi seçer.
  useLayoutEffect(() => {
    const dialog = dialogRef.current;
    if (dialog) {
      if (!dialog.open) {
        openerRef.current = document.activeElement;
      }
      openDialog(dialog);
      titleRef.current?.focus();
    }
  }, []);

  useLayoutEffect(() => registerOverlay(close), [close]);

  // Kutlama ekranların üstünde çizilir: arkadaki ekran değişince kendisi kapanır.
  useEffect(() => {
    if (!sameRoute(route, openedRoute)) {
      close();
    }
  }, [route, openedRoute, close]);

  return (
    // Dolgu içteki kaptadır: dialog öğesinin kendisine düşen tıklama yalnızca sayfanın dışından gelir.
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      onClose={finish}
      onClick={(event) => {
        if (event.target === event.currentTarget && isArmed()) {
          close();
        }
      }}
      className="mt-auto max-h-[85vh] w-full max-w-full flex-col overflow-hidden border-t border-divider bg-paper-alt text-ink wrap-break-word open:flex supports-[height:1dvh]:max-h-[85dvh]"
    >
      {/* Üst dolgu, damga basılırken büyüyen kenarın kesilmeyeceği kadardır. */}
      <div className="flex min-h-0 flex-col items-center overflow-y-auto overscroll-contain pt-8 pr-[calc(var(--spacing-margin)+env(safe-area-inset-right))] pb-[calc(var(--spacing-margin)+env(safe-area-inset-bottom))] pl-[calc(var(--spacing-margin)+env(safe-area-inset-left))]">
        <Stamp plate={plate} size="large" date={date} className="animate-stamp-press" />
        <h2
          ref={titleRef}
          id={titleId}
          tabIndex={-1}
          className="mt-5 text-center font-serif text-heading font-semibold text-ink outline-none"
        >
          {strings.celebration.title(provinces[plate - 1].name)}
        </h2>
        <p className="mt-2 text-center font-sans text-body text-ink">{strings.celebration.body(places, foods, stamps)}</p>
        <div className="mt-5 flex w-full flex-col gap-2">
          <button
            type="button"
            onClick={() => {
              if (isArmed()) {
                // Önce kapanır, sonra gidilir: geri al çubuğu gidilen ekranda görünür.
                close();
                navigate({ name: 'passportProvince', plate });
              }
            }}
            className={`${BUTTON_BASE} bg-accent text-on-accent`}
          >
            {strings.celebration.openPassport}
          </button>
          <button
            type="button"
            onClick={() => {
              if (isArmed()) {
                close();
              }
            }}
            className={`${BUTTON_BASE} border border-accent bg-transparent text-accent active:bg-paper`}
          >
            {strings.celebration.close}
          </button>
        </div>
      </div>
    </dialog>
  );
}
