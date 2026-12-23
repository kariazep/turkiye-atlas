import type { RefObject } from 'react';
import { CHIP_WRAP, chipClass } from '../../components/Chip';
import type { SelectedFilter } from '../../components/filterText';
import { Picker } from '../../components/Picker';
import type { SearchSort } from '../../lib/searchCore';
import type { AtlasFilters } from '../../lib/searchFilters';
import { strings } from '../../strings';

const { sortOptions } = strings;
const SORT_NAMES: Readonly<Record<SearchSort, string>> = {
  relevance: sortOptions.byRelevance,
  name: sortOptions.byName,
  distance: sortOptions.byDistance,
  province: sortOptions.byProvince,
  priority: sortOptions.byPriority,
};

interface SearchToolsProps {
  selected: readonly SelectedFilter[];
  sort: SearchSort;
  sorts: readonly SearchSort[];
  // Süzgeçler sayfası kapanınca ve bir süzgeç kaldırılınca odak bu düğmededir.
  filtersButtonRef: RefObject<HTMLButtonElement | null>;
  onOpenFilters: () => void;
  onSort: (sort: SearchSort) => void;
  onClear: (key: keyof AtlasFilters) => void;
}

// Araç satırı ("Süzgeçler" düğmesi, "Sırala" listesi) ve altında seçili süzgeçler.
export function SearchTools({ selected, sort, sorts, filtersButtonRef, onOpenFilters, onSort, onClear }: SearchToolsProps) {
  return (
    <div className="flex flex-col gap-3 px-margin pb-5">
      <div className="flex flex-wrap items-end justify-between gap-x-inline gap-y-3">
        <button
          ref={filtersButtonRef}
          type="button"
          aria-haspopup="dialog"
          onClick={onOpenFilters}
          className={chipClass(false)}
        >
          {selected.length === 0 ? strings.search.filtersLabel : strings.search.filtersWithCount(selected.length)}
        </button>
        <Picker
          label={strings.sortLabel}
          value={sort}
          onChange={(value) => onSort(value as SearchSort)}
          options={sorts.map((option) => ({ value: option, text: SORT_NAMES[option] }))}
        />
      </div>
      {selected.length > 0 ? (
        <div className="flex flex-wrap gap-2">
          {selected.map(({ key, name }) => (
            <button
              key={key}
              type="button"
              aria-label={key === 'list' ? strings.search.removeListFilter(name) : strings.search.removeFilter(name)}
              onClick={() => {
                // Çip kaybolur; odak boşa düşmesin.
                onClear(key);
                filtersButtonRef.current?.focus();
              }}
              className={`${chipClass(true)} ${CHIP_WRAP} gap-2`}
            >
              {name}
              <svg
                aria-hidden="true"
                width="14"
                height="14"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.5"
                strokeLinecap="round"
                className="shrink-0"
              >
                <path d="M6 6l12 12M18 6L6 18" />
              </svg>
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}
