import { useId } from 'react';

interface PickerProps {
  label: string;
  value: string;
  options: readonly { value: string; text: string }[];
  // Listeyi daraltan seçim vurgu renginde görünür.
  active?: boolean;
  onChange: (value: string) => void;
}

// Görünen etiketli, telefonun kendi açılır listesi. Etiket üsttedir: iki liste dar ekranda da yan yana sığabilsin.
export function Picker({ label, value, options, active = false, onChange }: PickerProps) {
  const id = useId();
  return (
    <div className="flex min-w-0 max-w-full flex-col items-start gap-1">
      <label htmlFor={id} className="font-sans text-meta text-ink-muted">
        {label}
      </label>
      <select
        id={id}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        className={`min-h-touch-min max-w-full rounded-full border bg-paper px-3.5 font-sans text-body font-medium ${
          active ? 'border-accent text-accent' : 'border-ink text-ink'
        }`}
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
