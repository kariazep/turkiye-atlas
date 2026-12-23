import { useId } from 'react';
import { FIELD_LABEL, LINE_INPUT } from './fieldClasses';

interface PickerProps {
  label: string;
  value: string;
  options: readonly { value: string; text: string }[];
  // chip: süzgeçlerin yuvarlak çerçevesi; form: formun öteki alanları gibi (büyük harfli etiket, altı çizgili alan).
  appearance?: 'chip' | 'form';
  // Listeyi daraltan seçim vurgu renginde görünür (yalnızca chip).
  active?: boolean;
  disabled?: boolean;
  invalid?: boolean;
  // Seçimin geçersizlik nedenini yazan öğenin kimliği.
  describedBy?: string;
  onChange: (value: string) => void;
}

// Görünen etiketli, telefonun kendi açılır listesi. Etiket üsttedir: iki liste dar ekranda da yan yana sığabilsin.
export function Picker({ label, value, options, appearance = 'chip', active = false, disabled, invalid, describedBy, onChange }: PickerProps) {
  const id = useId();
  const isForm = appearance === 'form';
  const look = isForm
    ? LINE_INPUT
    : `min-h-touch-min max-w-full rounded-full border bg-paper px-3.5 font-sans text-body font-medium ${
        active ? 'border-accent text-accent' : 'border-ink text-ink'
      }`;
  return (
    <div className={isForm ? 'flex flex-col gap-1' : 'flex min-w-0 max-w-full flex-col items-start gap-1'}>
      <label htmlFor={id} className={isForm ? FIELD_LABEL : 'font-sans text-meta text-ink-muted'}>
        {label}
      </label>
      <select
        id={id}
        value={value}
        disabled={disabled}
        aria-invalid={invalid || undefined}
        aria-describedby={describedBy}
        onChange={(event) => onChange(event.target.value)}
        className={disabled ? `${look} disabled:opacity-50` : look}
      >
        {options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.text}
          </option>
        ))}
      </select>
    </div>
  );
}
