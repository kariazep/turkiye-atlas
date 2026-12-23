// Ortak form sayfası: gezi, liste ve kendi yer. Ekranın altından açılan <dialog>; BottomSheet'ten farkı "Kaydet"tir:
// yazılanlar ancak ona dokununca deftere girer, bu yüzden sorulmadan da silinmez. Dışına dokunmak sayfayı kapatmaz;
// "Vazgeç", geri tuşu ve tarayıcının kendi kapatması aynı yola girer (leave); silme onayı açıkken geri tuşu ve
// tarayıcının kapatması önce yalnızca onu kapatır.
import { useCallback, useId, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { closeDialog, openDialog, registerOverlay, rescueFocus } from '../lib/overlay';
import { strings } from '../strings';
import { ConfirmDelete, type ConfirmDeleteHandle } from './ConfirmDelete';
import { SHEET_BODY, SHEET_BUTTON, SHEET_DIALOG, SHEET_FOOTER, SHEET_TITLE, TEXT_BUTTON } from './sheetClasses';
import { useTapGuard } from './useTapGuard';

const text = strings.formSheet;
const now = () => Date.now();

export type FormResult = 'saved' | 'cancelled' | 'deleted';

interface FormSheetProps {
  title: string;
  children: ReactNode;
  // Formda, açıldığından bu yana değişen bir şey var mı.
  isDirty: boolean;
  // false iken "Kaydet" etkin değildir; nedenini form kendi içinde yazar.
  canSave: boolean;
  // "Kaydet"e dokunulduğu an, bir kez çağrılır; sayfa ardından kapanır.
  onSave: () => void;
  // Verilirse formun sonunda iki adımlı silme bölümü çizilir. Silmeyi çağıran, onClosed('deleted') gelince yapar:
  // silinen şeyin ekranı sayfa kapanmadan sökülürse kapanış hiç gelmezdi.
  deletion?: { label: string; warning: string };
  // Kapatma istendi; "close" olayı ve onClosed bundan sonra gelir.
  onClosing: () => void;
  // Sayfa kapandıktan sonra gelir: içinde başka sayfa açılabilir ya da ekran değiştirilebilir.
  onClosed: (result: FormResult) => void;
}

export function FormSheet({ title, children, isDirty, canSave, onSave, deletion, onClosing, onClosed }: FormSheetProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleRef = useRef<HTMLHeadingElement>(null);
  const questionRef = useRef<HTMLParagraphElement>(null);
  const cancelRef = useRef<HTMLButtonElement>(null);
  const deletionRef = useRef<ConfirmDeleteHandle>(null);
  const openerRef = useRef<Element | null>(null);
  // Sayfanın neyle kapandığı; doluysa kapanış başlamıştır.
  const resultRef = useRef<FormResult | null>(null);
  // Yazılanların silinmesi soruluyor.
  const [asking, setAsking] = useState(false);
  // Alt satırın düğmeleri değişince süre yeniden başlar: "Vazgeç"e çift dokunuş yazılanları silmesin.
  const isArmed = useTapGuard(asking, now, true);
  const titleId = useId();

  const finish = useCallback(() => {
    rescueFocus(openerRef.current);
    onClosed(resultRef.current ?? 'cancelled');
  }, [onClosed]);

  const close = useCallback(
    (result: FormResult) => {
      if (dialogRef.current && resultRef.current === null) {
        resultRef.current = result;
        onClosing();
        closeDialog(dialogRef.current, finish);
      }
    },
    [finish, onClosing],
  );

  const leave = useCallback(() => {
    if (resultRef.current !== null) {
      return;
    }
    if (asking) {
      setAsking(false);
    } else if (isDirty) {
      setAsking(true);
    } else {
      close('cancelled');
    }
  }, [asking, isDirty, close]);

  const onBack = useCallback(() => {
    if (asking || resultRef.current !== null || !deletionRef.current?.cancel()) {
      leave();
    }
  }, [asking, leave]);

  // Bir kez açılır. Odak açıldıktan sonra başlığa verilir: showModal() ilk alanı seçer, klavye açılırdı.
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

  useLayoutEffect(() => registerOverlay(onBack), [onBack]);

  // Dokunulan düğme kaybolur: soru çıkınca odak soruya, forma dönünce "Vazgeç"e gelir (yazı alanına değil; klavye
  // kendiliğinden açılmasın).
  const wasAsking = useRef(false);
  useLayoutEffect(() => {
    if (asking) {
      questionRef.current?.focus();
    } else if (wasAsking.current) {
      cancelRef.current?.focus();
    }
    wasAsking.current = asking;
  }, [asking]);

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      onCancel={(event) => {
        // Engellenemeyen istekte (art arda ikincisi) tarayıcı sayfayı yine de kapatır; onu onClose karşılar.
        if (event.cancelable) {
          event.preventDefault();
          onBack();
        }
      }}
      onClose={() => {
        // Tarayıcı kapattı ama yazılan var: sayfa geri açılır ve aynı yola girer.
        if (dialogRef.current && resultRef.current === null && isDirty) {
          openDialog(dialogRef.current);
          leave();
        } else {
          finish();
        }
      }}
      // Çift dokunuşun ikincisi yeni gelen düğmeye düşmesin.
      onClickCapture={(event) => {
        if (event.detail !== 0 && !isArmed()) {
          event.stopPropagation();
        }
      }}
      className={SHEET_DIALOG}
    >
      <div inert={asking} className={SHEET_BODY}>
        <h2 ref={titleRef} id={titleId} tabIndex={-1} className={SHEET_TITLE}>
          {title}
        </h2>
        {children}
        {deletion ? (
          <ConfirmDelete ref={deletionRef} label={deletion.label} warning={deletion.warning} onDelete={() => close('deleted')} />
        ) : null}
      </div>
      <div className={SHEET_FOOTER}>
        {asking ? (
          <>
            <p ref={questionRef} tabIndex={-1} className="w-full font-sans text-body text-ink outline-none">
              {text.discardQuestion}
            </p>
            <button type="button" onClick={() => close('cancelled')} className={`${TEXT_BUTTON} font-semibold text-accent`}>
              {text.discard}
            </button>
            <button type="button" onClick={leave} className={SHEET_BUTTON}>
              {text.backToForm}
            </button>
          </>
        ) : (
          <>
            <button ref={cancelRef} type="button" onClick={leave} className={`${TEXT_BUTTON} font-medium text-ink-muted`}>
              {text.cancel}
            </button>
            <button
              type="button"
              disabled={!canSave}
              onClick={() => {
                if (resultRef.current === null) {
                  onSave();
                  close('saved');
                }
              }}
              className={`${SHEET_BUTTON} disabled:opacity-50`}
            >
              {text.save}
            </button>
          </>
        )}
      </div>
    </dialog>
  );
}
