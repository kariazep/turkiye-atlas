// Ekranın altından açılan <dialog>: Süzgeçler ve Durak seç sayfaları. İşaret sayfasıyla aynı yöntemle açılıp kapanır
// (overlay.ts). Seçimler dokunulduğu an uygulanır, sayfa yalnızca seçtirir; "Vazgeç" yoktur.
import { useCallback, useId, useLayoutEffect, useRef, type ReactNode, type RefObject } from 'react';
import { closeDialog, openDialog, registerOverlay, rescueFocus } from '../lib/overlay';
import { SHEET_BODY, SHEET_BUTTON, SHEET_DIALOG, SHEET_FOOTER, SHEET_TITLE } from './sheetClasses';
import { useTapGuard } from './useTapGuard';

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
      className={SHEET_DIALOG}
    >
      <div ref={bodyRef} className={SHEET_BODY}>
        <h2 ref={headingRef} id={titleId} tabIndex={-1} className={SHEET_TITLE}>
          {title}
        </h2>
        {children}
      </div>
      <div className={SHEET_FOOTER}>
        {footerStart}
        <button type="button" onClick={close} className={`${SHEET_BUTTON}${footerStart ? '' : ' w-full'}`}>
          {closeText}
        </button>
      </div>
    </dialog>
  );
}
