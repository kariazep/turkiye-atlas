export type ListColor = 'navy' | 'pine' | 'mustard' | 'purple' | 'teal' | 'brown';

// Sınıf adları açık yazılır: Tailwind, çalışırken kurulan adı pakete almaz.
const FILL: Readonly<Record<ListColor, string>> = {
  navy: 'bg-list-navy',
  pine: 'bg-list-pine',
  mustard: 'bg-list-mustard',
  purple: 'bg-list-purple',
  teal: 'bg-list-teal',
  brown: 'bg-list-brown',
};

// Listenin 18 piksellik renkli karesi; null: hazır liste, yalnızca çerçeve. Renk tek başına bilgi taşımaz ve ekran
// okuyucudan gizlidir: yanında her zaman listenin (renk seçiminde rengin) adı yazar.
export function ListSwatch({ color }: { color: ListColor | null }) {
  const look = color === null ? 'border border-ink-muted' : FILL[color];
  return <span aria-hidden="true" className={`inline-block size-4.5 shrink-0 rounded-bar ${look}`} />;
}
