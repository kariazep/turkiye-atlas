import type { ReactNode } from 'react';

// Çipin durduğu zemin; basılınca öteki kâğıt tonu görünür.
type ChipSurface = 'paper' | 'paper-alt';

const CHIP_BASE = 'flex min-h-touch-min items-center rounded-full border px-3.5 font-sans text-body font-medium';
const CHIP_SELECTED = 'border-accent bg-accent text-on-accent';
const CHIP_IDLE: Readonly<Record<ChipSurface, string>> = {
  paper: 'border-ink text-ink active:bg-paper-alt',
  'paper-alt': 'border-ink text-ink active:bg-paper',
};

// Çipin görünümü. Kapalı: mürekkep çerçeve ve yazı. Açık: vurgu zemin, vurgu üstü yazı.
export function chipClass(selected: boolean, surface: ChipSurface = 'paper'): string {
  return `${CHIP_BASE} ${selected ? CHIP_SELECTED : CHIP_IDLE[surface]}`;
}

// Uzun yazı kesilmez, çipin içinde alt satıra geçer; dikey boşluk iki satırlı yazıyı çerçeveden ayırır.
export const CHIP_WRAP = 'max-w-full py-1.5 text-left wrap-anywhere';

interface ChipProps {
  // Verilmezse çip seçilen bir şey değil, dokunulan bir öneridir (aria-pressed yazılmaz).
  selected?: boolean;
  onClick: () => void;
  // Pasif çip soluk çizilir ve dokunuşa yanıt vermez.
  disabled?: boolean;
  surface?: ChipSurface;
  // Yazının solundaki simge; çipin yazı rengini alır. Anlamı yazıda geçtiği için gizli olmalıdır.
  icon?: ReactNode;
  // Yalnızca yerleşim (genişlik, hizalama, satır kırma).
  className?: string;
  children: ReactNode;
}

const WITH_ICON = 'gap-2 [&>svg]:text-current';

// Dokunulan seçim: yarıçap, süzgeç, bölüm seçici ve formdaki seçenekler.
export function Chip({ selected, onClick, disabled, surface, icon, className, children }: ChipProps) {
  const look = [chipClass(selected === true, surface), icon && WITH_ICON, disabled && 'disabled:opacity-50', className]
    .filter(Boolean)
    .join(' ');
  return (
    <button type="button" aria-pressed={selected} disabled={disabled} onClick={onClick} className={look}>
      {icon ? (
        <>
          {icon}
          {children}
        </>
      ) : (
        children
      )}
    </button>
  );
}

export function ChipGroup({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div role="group" aria-label={label} className="flex flex-wrap gap-2">
      {children}
    </div>
  );
}
