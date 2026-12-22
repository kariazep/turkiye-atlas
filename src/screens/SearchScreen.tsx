import { useId, useRef, type ReactNode } from 'react';
import { RecordRow } from '../components/RecordRow';
import { LabelLine, Screen, ScreenHeader } from '../components/Screen';
import { provinces, type Province } from '../data/provinces';
import { useJournal } from '../lib/journal/react';
import { DEFAULT_SECTION, sectionForType, type Route } from '../lib/route';
import {
  KIND_FILTERS,
  STATUS_FILTERS,
  isDefaultFilters,
  provinceFilterOptions,
  queryWords,
  searchProvinces,
  searchRecords,
  type KindFilter,
  type RecordHit,
  type SearchFilters,
} from '../lib/search';
import { useSearch, type SearchApi } from '../lib/searchState';
import { strings } from '../strings';

// İstek süzgeci veri katmanında hazır; çipi F11-06'da gelir.
const SHOWN_STATUSES = STATUS_FILTERS.filter((status) => status !== 'wished');

const CHIP_BASE = 'flex min-h-touch-min items-center rounded-full border px-3.5 font-sans text-body font-medium';
const CHIP_SELECTED = `${CHIP_BASE} border-accent bg-accent text-on-accent`;
const CHIP_IDLE = `${CHIP_BASE} border-ink text-ink active:bg-paper-alt`;
const BODY_MUTED = 'font-sans text-body text-ink-muted';

function provinceName(plate: number): string {
  return provinces.find((province) => province.plate === plate)?.name ?? String(plate);
}

function kindLabel(kind: KindFilter): string {
  return kind === 'all' ? strings.search.allKinds : strings.sections[sectionForType(kind)];
}

function recordRoute(hit: RecordHit): Route {
  return { name: 'record', plate: hit.plate, type: hit.type, id: hit.record.id };
}

// "Ara": kayıtları ve illeri adıyla bulur, il, tür ve durum süzgeciyle daraltır. Yalnızca telefondaki veride
// çalışır. Arama metni ve süzgeçler uygulama açıkken bellekte kalır (bir sonuca gidip dönünce kaybolmaz);
// diske, tarayıcı deposuna ya da adrese yazılmaz. Arama bir sekme değildir; alt gezinmede hiçbir öğe etkin değil.
export function SearchScreen() {
  const search = useSearch();
  return (
    <Screen nav={null}>
      <ScreenHeader search={false}>
        <h1 className="font-serif text-title font-semibold text-ink">{strings.search.title}</h1>
      </ScreenHeader>
      <SearchBox search={search} />
      <Filters search={search} />
      <Results search={search} />
    </Screen>
  );
}

function SearchBox({ search }: { search: SearchApi }) {
  const inputId = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const clear = () => {
    search.setQuery('');
    inputRef.current?.focus();
  };
  return (
    <div className="px-margin pb-4">
      <label htmlFor={inputId} className="sr-only">
        {strings.search.inputLabel}
      </label>
      <div className="relative">
        <input
          ref={inputRef}
          id={inputId}
          type="search"
          lang="tr"
          inputMode="search"
          enterKeyHint="search"
          autoCapitalize="none"
          autoCorrect="off"
          autoComplete="off"
          spellCheck={false}
          // Açılınca odaklanır; bir sonuçtan geri dönülürken (metin doluyken) klavye sonuçların üstüne açılmasın.
          autoFocus={search.query === ''}
          value={search.query}
          onChange={(event) => search.setQuery(event.target.value)}
          placeholder={strings.search.placeholder}
          className="min-h-touch w-full rounded-full border border-ink bg-transparent pr-touch pl-4 font-sans text-body text-ink placeholder:text-ink-muted [&::-webkit-search-cancel-button]:appearance-none"
        />
        {search.query !== '' ? (
          <button
            type="button"
            aria-label={strings.search.clear}
            onClick={clear}
            className="absolute inset-y-0 right-0 flex size-touch items-center justify-center rounded-full text-ink active:bg-paper-alt"
          >
            <svg
              aria-hidden="true"
              width="20"
              height="20"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d="M6 6l12 12M18 6L6 18" />
            </svg>
          </button>
        ) : null}
      </div>
    </div>
  );
}

// Üç süzgeç: il (yerel açılır liste; il sayısı arttıkça da sığar), tür ve durum (etiket görünümünde düğmeler).
// Seçimler geçmişe giriş eklemez; yalnızca bellekte durur.
function Filters({ search }: { search: SearchApi }) {
  const selectId = useId();
  const { filters } = search;
  const options = provinceFilterOptions();
  const onProvince = (value: string) => {
    const plate = Number(value);
    search.setProvince(value === 'all' || !Number.isInteger(plate) ? 'all' : plate);
  };
  return (
    <section aria-label={strings.search.filtersLabel} className="flex flex-col gap-3 px-margin pb-5">
      <div>
        <label htmlFor={selectId} className="sr-only">
          {strings.search.provinceLabel}
        </label>
        <select
          id={selectId}
          value={String(filters.province)}
          onChange={(event) => onProvince(event.target.value)}
          className={`min-h-touch-min max-w-full rounded-full border bg-paper px-3.5 font-sans text-body font-medium ${
            filters.province === 'all' ? 'border-ink text-ink' : 'border-accent text-accent'
          }`}
        >
          <option value="all">{strings.search.allProvinces}</option>
          {options.map((province) => (
            <option key={province.plate} value={String(province.plate)}>
              {province.name}
            </option>
          ))}
        </select>
      </div>
      <ChipGroup label={strings.search.kindLabel}>
        {KIND_FILTERS.map((kind) => (
          <Chip key={kind} selected={filters.kind === kind} onClick={() => search.setKind(kind)}>
            {kindLabel(kind)}
          </Chip>
        ))}
      </ChipGroup>
      <ChipGroup label={strings.search.statusLabel}>
        {SHOWN_STATUSES.map((status) => (
          <Chip key={status} selected={filters.status === status} onClick={() => search.setStatus(status)}>
            {strings.search.statuses[status]}
          </Chip>
        ))}
      </ChipGroup>
    </section>
  );
}

function ChipGroup({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div role="group" aria-label={label} className="flex flex-wrap gap-2">
      {children}
    </div>
  );
}

function Chip({ selected, onClick, children }: { selected: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button type="button" aria-pressed={selected} onClick={onClick} className={selected ? CHIP_SELECTED : CHIP_IDLE}>
      {children}
    </button>
  );
}

function Results({ search }: { search: SearchApi }) {
  const { journal } = useJournal();
  const { query, filters } = search;
  // Hiç sorgu ve süzgeç yokken liste yerine kısa yönlendirme.
  if (queryWords(query).length === 0 && isDefaultFilters(filters)) {
    return <p className={`px-margin pt-1 ${BODY_MUTED}`}>{strings.search.hint}</p>;
  }
  const provinceHits = searchProvinces(query, filters);
  const recordHits = searchRecords(query, filters, journal);
  const total = provinceHits.length + recordHits.length;
  return (
    <>
      <div aria-live="polite" className="px-margin pb-2">
        <LabelLine>{strings.search.countLabel(total)}</LabelLine>
      </div>
      {total === 0 ? <NoResults filters={filters} onReset={search.resetFilters} /> : null}
      {provinceHits.length > 0 ? (
        <>
          <GroupLabel>{strings.search.provincesGroup}</GroupLabel>
          <ProvinceList items={provinceHits} />
        </>
      ) : null}
      {recordHits.length > 0 ? (
        <>
          {/* Grup etiketi yalnızca iki grup birlikteyken gerekir. */}
          {provinceHits.length > 0 ? <GroupLabel>{strings.search.recordsGroup}</GroupLabel> : null}
          <RecordList items={recordHits} />
        </>
      ) : null}
    </>
  );
}

function GroupLabel({ children }: { children: ReactNode }) {
  return (
    <div className="px-margin pt-4 pb-2">
      <LabelLine>{children}</LabelLine>
    </div>
  );
}

function ProvinceList({ items }: { items: Province[] }) {
  return (
    <ul aria-label={strings.search.provincesListLabel} className="border-t border-divider">
      {items.map((province) => (
        <RecordRow
          key={province.plate}
          to={{ name: 'province', plate: province.plate, section: DEFAULT_SECTION }}
          name={province.name}
          meta={province.region}
        />
      ))}
    </ul>
  );
}

function RecordList({ items }: { items: RecordHit[] }) {
  return (
    <ul aria-label={strings.search.recordsListLabel} className="border-t border-divider">
      {items.map((hit) => (
        <RecordRow
          key={`${hit.type}:${hit.record.id}`}
          to={recordRoute(hit)}
          name={hit.record.name}
          meta={strings.search.rowMeta(strings.sections[sectionForType(hit.type)], provinceName(hit.plate))}
          markable
        />
      ))}
    </ul>
  );
}

function NoResults({ filters, onReset }: { filters: SearchFilters; onReset: () => void }) {
  const filtered = !isDefaultFilters(filters);
  return (
    <section className="border-t border-divider px-margin pt-5">
      <h2 className="font-serif text-item font-semibold text-ink">{strings.search.emptyTitle}</h2>
      <p className={`mt-2 ${BODY_MUTED}`}>{filtered ? strings.search.emptyBodyWithFilters : strings.search.emptyBody}</p>
      {filtered ? (
        <button
          type="button"
          onClick={onReset}
          className="mt-2 inline-flex min-h-touch items-center font-sans text-body font-semibold text-accent"
        >
          {strings.search.resetFilters}
        </button>
      ) : null}
    </section>
  );
}
