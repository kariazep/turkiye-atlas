import { useId, type Ref } from 'react';
import { FIELD_LABEL, LINE_INPUT, NOTE_INPUT } from './fieldClasses';

interface FormFieldProps {
  // Büyük harfli üst etiket.
  label: string;
  // note: çok satırlı metin.
  type?: 'text' | 'date' | 'note';
  // Tarih yokken boş metin.
  value: string;
  onChange: (value: string) => void;
  maxLength?: number;
  placeholder?: string;
  // Tarih alanının sınırları (YYYY-AA-GG).
  min?: string;
  max?: string;
  invalid?: boolean;
  // Alanın geçersizlik nedenini ya da açıklamasını yazan öğenin kimliği.
  describedBy?: string;
  // Metin ya da tarih alanının kendisi (odak vermek için).
  inputRef?: Ref<HTMLInputElement>;
}

// Formun bir alanı: etiket ve altında metin, tarih ya da not. Değeri çağıran tutar.
export function FormField({ label, type = 'text', value, onChange, invalid, describedBy, inputRef, ...limits }: FormFieldProps) {
  const id = useId();
  const field = {
    ...limits,
    id,
    value,
    'aria-invalid': invalid || undefined,
    'aria-describedby': describedBy,
  };
  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={id} className={FIELD_LABEL}>
        {label}
      </label>
      {type === 'note' ? (
        <textarea {...field} rows={3} onChange={(event) => onChange(event.target.value)} className={NOTE_INPUT} />
      ) : (
        <input
          {...field}
          ref={inputRef}
          type={type}
          autoComplete={type === 'text' ? 'off' : undefined}
          onChange={(event) => onChange(event.target.value)}
          className={LINE_INPUT}
        />
      )}
    </div>
  );
}
