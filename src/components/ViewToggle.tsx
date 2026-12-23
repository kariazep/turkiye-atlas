import type { ReactElement, RefObject } from 'react';
import type { ViewMode } from '../lib/mapViewState';
import { strings } from '../strings';

interface ToggleOption<T extends string> {
  value: T;
  text: string;
}

const LIST_OR_MAP: readonly ToggleOption<ViewMode>[] = [
  { value: 'list', text: strings.viewToggle.list },
  { value: 'map', text: strings.viewToggle.map },
];

interface ViewToggleProps<T extends string> {
  value: T;
  // Yöntem biçiminde yazılır: aşağıdaki iki imza ancak böyle tek gövdeyi paylaşır.
  onChange(value: T): void;
  options: readonly ToggleOption<T>[];
  // Seçili düğmeye bağlanır: haritadaki bir düğme kaybolunca odak buraya gelir.
  ref?: RefObject<HTMLButtonElement | null>;
}

// Kayıtların görünümü: tek çerçevede düğmeler, renkleri çipinkiler. Yazı büyürse düğmeler de büyür. Seçenek
// verilmezse "Liste" ve "Harita"dır.
export function ViewToggle(props: Omit<ViewToggleProps<ViewMode>, 'options'>): ReactElement;
export function ViewToggle<T extends string>(props: ViewToggleProps<T>): ReactElement;
export function ViewToggle({
  value,
  onChange,
  options = LIST_OR_MAP,
  ref,
}: Omit<ViewToggleProps<string>, 'options'> & { options?: readonly ToggleOption<string>[] }) {
  return (
    <div role="group" aria-label={strings.viewToggle.label} className="flex max-w-full rounded-full border border-ink">
      {options.map((option) => {
        const selected = option.value === value;
        return (
          <button
            key={option.value}
            ref={selected ? ref : undefined}
            type="button"
            aria-pressed={selected}
            onClick={() => onChange(option.value)}
            className={`min-h-touch-min rounded-full px-3.5 font-sans text-body font-medium ${
              selected ? 'bg-accent text-on-accent' : 'text-ink active:bg-paper-alt'
            }`}
          >
            {option.text}
          </button>
        );
      })}
    </div>
  );
}
