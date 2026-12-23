// Ekranın altından açılan <dialog>: Süzgeçler ve Durak seç sayfaları. İşaret sayfasıyla aynı yöntemle açılıp kapanır
// (overlay.ts). Seçimler dokunulduğu an uygulanır, sayfa yalnızca seçtirir; "Vazgeç" yoktur.
import { useCallback, useId, useLayoutEffect, useRef, type ReactNode, type RefObject } from 'react';
import { closeDialog, openDialog, registerOverlay, rescueFocus } from '../lib/overlay';
import { useTapGuard } from './useTapGuard';

const GUTTERS =
  'pr-[calc(var(--spacing-margin)+env(safe-area-inset-right))] pl-[calc(var(--spacing-margin)+env(safe-area-inset-left))]';

const now = () => Date.now();

interface BottomSheetProps {
  title: string;
  children: ReactNode;
  // Alttaki, kaymayan satırda kapatma düğmesinin yazısı; footerStart: solundaki öğe, yoksa düğme satırı kaplar.
  closeText: string;
  footerStart?: ReactNode;
  // Kapatma istendi; "close" olayı ve onClosed bundan sonra gelir.
  onClosing: () => void;
  onClosed: () => void;
  // İçerik değişince odağı ya da kaydırmayı düzelten sayfa için: başlık ve kayan bölüm.
  titleRef?: RefObject<HTMLHeadingElement | null>;
  bodyRef?: RefObject<HTMLDivElement | null>;
}

export function BottomSheet({ title, children, closeText, footerStart, onClosing, onClosed, titleRef, bodyRef }: BottomSheetProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const ownTitleRef = useRef<HTMLHeadingElement>(null);
  const headingRef = titleRef ?? ownTitleRef;
  const openerRef = useRef<Element | null>(null);
  const isArmed = useTapGuard(true, now, true);
  const titleId = useId();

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

  // Bir kez açılır. Odak açıldıktan sonra başlığa verilir: showModal() ilk alanı seçer.
  useLayoutEffect(() => {
    const dialog = dialogRef.current;
    if (dialog) {
      if (!dialog.open) {
        openerRef.current = document.activeElement;
      }
      openDialog(dialog);
      headingRef.current?.focus();
    }
  }, [headingRef]);

  useLayoutEffect(() => registerOverlay(close), [close]);

  return (
    // Dolgu içteki kaplardadır: dialog öğesinin kendisine düşen tıklama yalnızca sayfanın dışından gelir.
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      onClose={finish}
      // Açan düğmeye çift dokunuşun ikincisi, altına gelen düğmeye ya da arka plana düşmesin.
      onClickCapture={(event) => {
        if (event.detail !== 0 && !isArmed()) {
          event.stopPropagation();
        }
      }}
      onClick={(event) => {
        if (event.target === event.currentTarget) {
          close();
        }
      }}
      className="mt-auto max-h-[85vh] w-full max-w-full flex-col overflow-hidden border-t border-divider bg-paper-alt text-ink wrap-break-word open:flex supports-[height:1dvh]:max-h-[85dvh]"
    >
      <div ref={bodyRef} className={`flex min-h-0 flex-col gap-5 overflow-y-auto overscroll-contain pt-5 pb-5 ${GUTTERS}`}>
        <h2 ref={headingRef} id={titleId} tabIndex={-1} className="font-serif text-item font-semibold text-ink outline-none">
          {title}
        </h2>
        {children}
      </div>
      <div
        className={`flex shrink-0 flex-wrap items-center justify-between gap-x-inline gap-y-1 border-t border-divider pt-3 pb-[calc(var(--spacing-inline)+env(safe-area-inset-bottom))] ${GUTTERS}`}
      >
        {footerStart}
        <button
          type="button"
          onClick={close}
          className={`flex min-h-touch items-center justify-center rounded-full bg-accent px-margin py-2 font-sans text-body font-semibold text-on-accent${footerStart ? '' : ' w-full'}`}
        >
          {closeText}
        </button>
      </div>
    </dialog>
  );
}
