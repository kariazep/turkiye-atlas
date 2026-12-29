import { useLayoutEffect, useRef } from 'react';
import type { NearbyFilters } from '../data/atlas/nearby';
import { sectionForType } from '../lib/route';
import { strings } from '../strings';
import { Chip, ChipGroup } from './Chip';

interface KindStatusChipsProps {
  filters: NearbyFilters;
  // Seçenekler, ekrandaki sırayla.
  kinds: readonly NearbyFilters['kind'][];
  statuses: readonly NearbyFilters['status'][];
  onKind: (kind: NearbyFilters['kind']) => void;
  onStatus: (status: NearbyFilters['status']) => void;
  // İki grup tek satırda, yana kaydırılan bir sırada ve aralarında ayraçla durur.
  singleRow?: boolean;
}

function kindLabel(kind: NearbyFilters['kind']): string {
  return kind === 'all' ? strings.search.allKinds : strings.sections[sectionForType(kind)];
}

// Yakınımda'nın ve Yol üstü'nün tür ve durum süzgeci; seçim çağıran ekranındır.
export function KindStatusChips({ filters, kinds, statuses, onKind, onStatus, singleRow = false }: KindStatusChipsProps) {
  const rowRef = useRef<HTMLDivElement>(null);
  // Tek satırda seçili durum çipi ekran dışında kalmasın: süzgecin nedeni görünür. Yalnız kabın yatay kaydırması
  // değişir (sayfa oynamaz), animasyonsuz ve yalnız gerektiği kadar.
  useLayoutEffect(() => {
    const row = rowRef.current;
    if (!row || filters.status === 'all') {
      return;
    }
    // Durum grubu sıradaki son gruptur; çipleri statuses sırasındadır.
    const chip = row.lastChild?.childNodes[statuses.indexOf(filters.status)] as HTMLElement | undefined;
    if (!chip) {
      return;
    }
    // İlk grubun yeri kabın kenar boşluğudur.
    const edge = (row.firstChild as HTMLElement).offsetLeft;
    const atStart = chip.offsetLeft - edge;
    const atEnd = chip.offsetLeft + chip.offsetWidth + edge - row.clientWidth;
    row.scrollLeft = Math.min(Math.max(row.scrollLeft, atEnd), atStart);
  }, [filters.status, statuses, singleRow]);
  const groups = (
    <>
      <ChipGroup label={strings.search.kindLabel}>
        {kinds.map((kind) => (
          <Chip key={kind} selected={kind === filters.kind} onClick={() => onKind(kind)}>
            {kindLabel(kind)}
          </Chip>
        ))}
      </ChipGroup>
      {singleRow ? <span aria-hidden="true" className="w-px self-stretch bg-divider" /> : null}
      <ChipGroup label={strings.search.statusLabel}>
        {statuses.map((status) => (
          <Chip key={status} selected={status === filters.status} onClick={() => onStatus(status)}>
            {strings.nearby.statuses[status]}
          </Chip>
        ))}
      </ChipGroup>
    </>
  );
  if (!singleRow) {
    return <div className="flex flex-col gap-3 px-margin pb-4">{groups}</div>;
  }
  // Gruplar küçülmez, bu yüzden çipler alt satıra geçmez. Dikey dolgu, kaydırılan kabın odak çerçevesini kesmesini
  // önler; eksi kenar boşluğu yüksekliği değiştirmemesini sağlar.
  return (
    <div className="pb-4">
      <div ref={rowRef} className="relative -my-1 flex gap-3 overflow-x-auto scroll-px-margin px-margin py-1 *:shrink-0">{groups}</div>
    </div>
  );
}

// Çipler bütün kayıtları eleyince listenin yerine.
export function EmptyFiltered({ onReset }: { onReset: () => void }) {
  return (
    <section className="border-t border-divider px-margin pt-5">
      <h2 className="font-serif text-item font-semibold text-ink">{strings.nearby.emptyFiltered}</h2>
      <button
        type="button"
        onClick={onReset}
        className="mt-2 inline-flex min-h-touch items-center font-sans text-body font-semibold text-accent"
      >
        {strings.search.resetFilters}
      </button>
    </section>
  );
}
