import type { RefObject } from 'react';
import type { ViewMode } from '../lib/mapViewState';
import { strings } from '../strings';

const MODES: readonly ViewMode[] = ['list', 'map'];

interface ViewToggleProps {
  value: ViewMode;
  onChange: (mode: ViewMode) => void;
  // Seçili düğmeye bağlanır: haritadaki bir düğme kaybolunca odak buraya gelir.
  ref?: RefObject<HTMLButtonElement | null>;
}

// Kayıtların görünümü: tek çerçevede iki düğme, renkleri çipinkiler. Yazı büyürse düğmeler de büyür.
export function ViewToggle({ value, onChange, ref }: ViewToggleProps) {
  return (
    <div role="group" aria-label={strings.viewToggle.label} className="flex max-w-full rounded-full border border-ink">
      {MODES.map((mode) => {
        const selected = mode === value;
        return (
          <button
            key={mode}
            ref={selected ? ref : undefined}
            type="button"
            aria-pressed={selected}
            onClick={() => onChange(mode)}
            className={`min-h-touch-min rounded-full px-3.5 font-sans text-body font-medium ${
              selected ? 'bg-accent text-on-accent' : 'text-ink active:bg-paper-alt'
            }`}
          >
            {strings.viewToggle[mode]}
          </button>
        );
      })}
    </div>
  );
}
