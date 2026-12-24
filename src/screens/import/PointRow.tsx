import { memo, type Ref } from 'react';
import { CheckMark } from '../../components/CheckMark';
import type { ImportPoint } from '../../lib/import/points';
import { pointMeta } from './pointMeta';

interface PointRowProps {
  point: ImportPoint;
  // Listedeki sırası.
  index: number;
  checked: boolean;
  // Defterde yer kalmadığı için seçilemiyorsa nedenini yazan satırın kimliği.
  stoppedBy: string | undefined;
  onToggle: (index: number) => void;
  buttonRef: Ref<HTMLButtonElement> | undefined;
}

const BOX = 'flex size-6 shrink-0 items-center justify-center rounded-bar border-2';

// Dosyadaki noktanın satırı: bütün satır tek seçim kutusudur. Eklenemeyen noktanın kutusu kesiklidir ve dokunuşa yanıt
// vermez. memo: bir satırın seçimi değişince ötekiler yeniden çizilmez.
export const PointRow = memo(function PointRow({ point, index, checked, stoppedBy, onToggle, buttonRef }: PointRowProps) {
  const addable = point.province !== null;
  const id = `nokta-${index}`;
  const look = checked ? 'border-accent bg-accent text-on-accent' : `border-ink-muted ${addable ? '' : 'border-dashed'}`;
  return (
    <li className="border-b border-divider">
      <button
        ref={buttonRef}
        type="button"
        role="checkbox"
        aria-checked={checked}
        aria-labelledby={`${id}-ad`}
        aria-describedby={[`${id}-bilgi`, stoppedBy].filter(Boolean).join(' ')}
        aria-disabled={stoppedBy !== undefined || undefined}
        disabled={!addable}
        onClick={() => onToggle(index)}
        className="flex min-h-touch w-full items-start gap-inline px-margin py-3 text-left active:bg-paper-alt disabled:active:bg-transparent"
      >
        {/* Kutu adın bir satırı kadar yüksek alanda durur; ad alt satıra geçse de ilk satırın ortasında kalır. */}
        <span aria-hidden="true" className="flex h-(--text-item--line-height) shrink-0 items-center">
          <span className={`${BOX} ${look} ${stoppedBy === undefined ? '' : 'opacity-50'}`.trim()}>
            {checked ? <CheckMark size={16} className="shrink-0" /> : null}
          </span>
        </span>
        <span className="flex min-w-0 flex-1 flex-col">
          <span id={`${id}-ad`} className={`font-serif text-item font-semibold wrap-anywhere ${addable ? 'text-ink' : 'text-ink-muted'}`}>
            {point.name}
          </span>
          <span id={`${id}-bilgi`} className="font-sans text-meta text-ink-muted wrap-anywhere">
            {pointMeta(point)}
          </span>
        </span>
      </button>
    </li>
  );
});
