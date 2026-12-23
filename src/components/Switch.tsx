import { useId } from 'react';

interface SwitchProps {
  label: string;
  // Şimdiki durumda ne olacağını söyleyen satır; çağıran, duruma göre değiştirir.
  description: string;
  // Satırın dışında duran, açıklamadan sonra okunacak metnin (uyarının) kimliği.
  describedBy?: string;
  checked: boolean;
  disabled?: boolean;
  onChange: (checked: boolean) => void;
}

// Açık/kapalı anahtarı: solda ad ve açıklama, sağda oluk. Bütün satır tek düğmedir. Durum renge kalmaz: açıkken oluk dolu
// ve topuz sağdadır, kapalıyken oluk yalnızca çerçevedir ve topuz soldadır.
export function Switch({ label, description, describedBy, checked, disabled, onChange }: SwitchProps) {
  const id = useId();
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-labelledby={`${id}-label`}
      aria-describedby={describedBy === undefined ? `${id}-description` : `${id}-description ${describedBy}`}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className="flex min-h-touch w-full items-center gap-inline px-margin py-3 text-left active:bg-paper-alt disabled:opacity-50"
    >
      <span className="flex min-w-0 flex-1 flex-col">
        <span id={`${id}-label`} className="font-sans text-body font-semibold text-ink wrap-anywhere">
          {label}
        </span>
        <span id={`${id}-description`} className="font-sans text-meta text-ink-muted wrap-anywhere">
          {description}
        </span>
      </span>
      <span
        aria-hidden="true"
        className={`flex h-7 w-12 shrink-0 items-center rounded-full border-2 p-0.5 ${
          checked ? 'justify-end border-accent bg-accent' : 'justify-start border-ink-muted'
        }`}
      >
        <span className={`size-5 rounded-full ${checked ? 'bg-on-accent' : 'bg-ink-muted'}`} />
      </span>
    </button>
  );
}
