import { useId, useImperativeHandle, useState, type Ref } from 'react';
import { strings } from '../strings';
import { TEXT_BUTTON } from './sheetClasses';
import { useTapGuard } from './useTapGuard';

const now = () => Date.now();

// Geri tuşu için: onay açıksa “Vazgeç” gibi kapatır ve true döndürür.
export interface ConfirmDeleteHandle {
  cancel: () => boolean;
}

interface ConfirmDeleteProps {
  // Silme düğmesinin ve onayının yazısı: "Geziyi sil".
  label: string;
  // Neyin silindiği, neyin durduğu.
  warning: string;
  onDelete: () => void;
  ref?: Ref<ConfirmDeleteHandle>;
}

// İki adımlı silme: düğmeye dokununca yerine açıklama, onay ve "Vazgeç" gelir. Onay ilk düğmenin yerine düşebilir;
// çift dokunuş onu atlamasın diye düğmeler kısa süre bekler.
export function ConfirmDelete({ label, warning, onDelete, ref }: ConfirmDeleteProps) {
  const [step, setStep] = useState<'idle' | 'confirming' | 'cancelled'>('idle');
  const isArmed = useTapGuard(step, now, false);
  const warningId = useId();
  useImperativeHandle(
    ref,
    () => ({
      cancel: () => {
        if (step !== 'confirming') {
          return false;
        }
        setStep('cancelled');
        return true;
      },
    }),
    [step],
  );
  if (step !== 'confirming') {
    return (
      <button
        type="button"
        // Vazgeçilince dokunulan düğme kaybolur; odak buraya döner.
        autoFocus={step === 'cancelled'}
        onClick={() => {
          if (isArmed()) {
            setStep('confirming');
          }
        }}
        className={`${TEXT_BUTTON} self-start text-left font-semibold text-ink-muted`}
      >
        {label}
      </button>
    );
  }
  return (
    <div className="flex flex-col gap-1">
      <p id={warningId} className="font-sans text-body text-ink">
        {warning}
      </p>
      <div className="flex flex-wrap gap-6">
        <button
          type="button"
          onClick={() => {
            if (isArmed()) {
              onDelete();
            }
          }}
          className={`${TEXT_BUTTON} text-left font-semibold text-accent`}
        >
          {label}
        </button>
        {/* Odak buraya gelir: silme düğmesi kayboldu. Açıklama düğmenin adıyla birlikte okunur. */}
        <button
          type="button"
          autoFocus
          aria-describedby={warningId}
          onClick={() => {
            if (isArmed()) {
              setStep('cancelled');
            }
          }}
          className={`${TEXT_BUTTON} font-medium text-ink-muted`}
        >
          {strings.formSheet.cancel}
        </button>
      </div>
    </div>
  );
}
