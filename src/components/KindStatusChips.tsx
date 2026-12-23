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
}

function kindLabel(kind: NearbyFilters['kind']): string {
  return kind === 'all' ? strings.search.allKinds : strings.sections[sectionForType(kind)];
}

// Yakınımda'nın ve Yol üstü'nün tür ve durum süzgeci; seçim çağıran ekranındır.
export function KindStatusChips({ filters, kinds, statuses, onKind, onStatus }: KindStatusChipsProps) {
  return (
    <div className="flex flex-col gap-3 px-margin pb-4">
      <ChipGroup label={strings.search.kindLabel}>
        {kinds.map((kind) => (
          <Chip key={kind} selected={kind === filters.kind} onClick={() => onKind(kind)}>
            {kindLabel(kind)}
          </Chip>
        ))}
      </ChipGroup>
      <ChipGroup label={strings.search.statusLabel}>
        {statuses.map((status) => (
          <Chip key={status} selected={status === filters.status} onClick={() => onStatus(status)}>
            {strings.nearby.statuses[status]}
          </Chip>
        ))}
      </ChipGroup>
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
