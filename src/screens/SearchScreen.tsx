import { useCallback, useDeferredValue, useId, useMemo, useRef, useState, type RefObject } from 'react';
import { FilterSheet } from '../components/FilterSheet';
import { selectedFilters } from '../components/filterText';
import { LabelLine, Screen, ScreenHeader } from '../components/Screen';
import { useCloseGuard } from '../components/useCloseGuard';
import { listOptions } from '../lib/journal/lists';
import { todayIso } from '../lib/journal/model';
import { useJournal } from '../lib/journal/react';
import { useLocation } from '../lib/location/react';
import { useNavigation } from '../lib/navigation';
import { usePrefs } from '../lib/prefs/react';
import { queryWords } from '../lib/search';
import { availableSorts, effectiveSort, searchAtlas, searchProvinceNames, sortResults } from '../lib/searchCore';
import {
  dropHiddenFilters,
  filterScope,
  isDefaultAtlasFilters,
  monthOf,
  type AtlasFilters,
} from '../lib/searchFilters';
import { useSearch, type SearchApi } from '../lib/searchState';
import { useAtlas } from '../lib/useAtlas';
import { strings } from '../strings';
import { SearchIdle } from './search/SearchIdle';
import { SearchResults } from './search/SearchResults';
import { SearchTools } from './search/SearchTools';

const now = () => Date.now();

// Henüz ne sorgu ne süzgeç var.
const isIdle = (query: string, filters: AtlasFilters) =>
  queryWords(query).length === 0 && isDefaultAtlasFilters(filters);

// "Ara": kayıtları adında, ilçesinde, metninde ve kaynak adında, illeri adında arar; Süzgeçler sayfasındaki
// seçimlerle daraltır. Yalnızca telefondaki veride çalışır ve konum istemez, bellekteki konumu okur. Durumu uygulama
// açıkken bellektedir (searchState.tsx); tarayıcı deposuna ya da adrese yazılmaz. Diske yalnızca bir sonuç açılınca ya
// da klavyenin arama tuşuna basılınca o anki sorgu yazılır (son aramalar, ayarlar.json); yazarken hiçbir şey yazılmaz.
// Arama bir sekme değildir; alt gezinmede hiçbir öğe etkin değil.
export function SearchScreen() {
  const search = useSearch();
  const { clearFilter, resetFilters } = search;
  const { restored } = useNavigation();
  const { journal } = useJournal();
  const { position } = useLocation();
  const { addRecentSearch } = usePrefs();
  const inputRef = useRef<HTMLInputElement>(null);
  const filtersButtonRef = useRef<HTMLButtonElement>(null);
  const [sheetOpen, setSheetOpen] = useState(false);
  const { start: onSheetClosing } = useCloseGuard(now);
  const onSheetClosed = useCallback(() => setSheetOpen(false), []);

  const source = useAtlas();
  const month = monthOf(todayIso(new Date()));
  const chosenProvince = search.filters.province;
  const scope = useMemo(() => filterScope(chosenProvince, month, source), [chosenProvince, month, source]);
  const lists = useMemo(() => listOptions(journal, chosenProvince, source), [journal, chosenProvince, source]);
  // Ay değişince ya da listesi silinince görünmez olan süzgeç daraltmasın.
  const filters = useMemo(() => dropHiddenFilters(search.filters, scope, lists), [search.filters, scope, lists]);
  const sortContext = {
    hasLocation: position !== null,
    province: filters.province,
    hasPriority: scope.hasPriority,
  };
  const sort = effectiveSort(search.sort, sortContext);

  // Kutu yalnızca boş Ara'ya yeni girilince odaklanır; geri dönüşte ve öteki açılışlarda klavye içeriğin üstüne açılmasın.
  const [autoFocus] = useState(() => !restored && isIdle(search.query, filters));

  // Sonuçlar ertelenir: yazarken kutu takılmaz.
  const shownQuery = useDeferredValue(search.query);
  const shownFilters = useDeferredValue(filters);
  const shownSort = useDeferredValue(sort);
  const shownLimit = useDeferredValue(search.rowLimit);
  // Kaydedilen, dokunulan sonucu getiren sorgudur. Yazarken değişen sorguya bağlansaydı eski liste yeniden çizilirdi.
  const onOpenResult = useCallback(() => {
    void addRecentSearch(shownQuery);
  }, [addRecentSearch, shownQuery]);
  const idle = isIdle(shownQuery, shownFilters);
  const needed = !idle || sheetOpen;
  const provinceHits = useMemo(
    () => (needed ? searchProvinceNames(shownQuery, shownFilters) : []),
    [needed, shownQuery, shownFilters],
  );
  const recordHits = useMemo(
    () => (needed ? searchAtlas(shownQuery, shownFilters, journal, month, source) : []),
    [needed, shownQuery, shownFilters, journal, month, source],
  );
  const origin = shownSort === 'distance' ? position : null;
  const sortedHits = useMemo(() => sortResults(recordHits, shownSort, origin), [recordHits, shownSort, origin]);
  const total = provinceHits.length + sortedHits.length;

  // Dokunulan düğme kaybolur; odak, sonuç olmasa da ekranda olan arama kutusuna alınır.
  const onResetFilters = useCallback(() => {
    resetFilters();
    inputRef.current?.focus();
  }, [resetFilters]);

  return (
    <>
      <Screen nav={null}>
        <ScreenHeader search={false}>
          <h1 className="font-serif text-title font-semibold text-ink">{strings.search.title}</h1>
        </ScreenHeader>
        <SearchBox search={search} inputRef={inputRef} autoFocus={autoFocus} onSearchKey={addRecentSearch} />
        <SearchTools
          selected={selectedFilters(filters, lists[filters.kind])}
          sort={sort}
          sorts={availableSorts(sortContext)}
          filtersButtonRef={filtersButtonRef}
          onOpenFilters={() => setSheetOpen(true)}
          onSort={search.setSort}
          onClear={clearFilter}
        />
        {/* Bölge ekranla birlikte gelir ve yazmadan önce boştur: ilk sayı da değişiklik olarak okunur. */}
        <div aria-live="polite">
          {idle ? null : (
            <div className="px-margin pb-2">
              <LabelLine>{strings.search.countLabel(total)}</LabelLine>
            </div>
          )}
        </div>
        {idle ? (
          <SearchIdle inputRef={inputRef} filtersButtonRef={filtersButtonRef} />
        ) : (
          <SearchResults
            provinces={provinceHits}
            records={sortedHits}
            rowLimit={shownLimit}
            grouped={shownSort === 'relevance' && queryWords(shownQuery).length > 0}
            origin={origin}
            filtered={!isDefaultAtlasFilters(shownFilters)}
            onShowMore={search.showMoreRows}
            onResetFilters={onResetFilters}
            onOpenResult={onOpenResult}
            query={shownQuery}
            province={shownFilters.province}
          />
        )}
      </Screen>
      {sheetOpen ? (
        <FilterSheet
          filters={filters}
          scope={scope}
          lists={lists[filters.kind]}
          total={total}
          actions={search}
          onClosing={onSheetClosing}
          onClosed={onSheetClosed}
        />
      ) : null}
    </>
  );
}

interface SearchBoxProps {
  search: SearchApi;
  inputRef: RefObject<HTMLInputElement | null>;
  autoFocus: boolean;
  // Klavyenin arama tuşuna basılınca, kutudaki sorguyla.
  onSearchKey: (query: string) => void;
}

function SearchBox({ search, inputRef, autoFocus, onSearchKey }: SearchBoxProps) {
  const inputId = useId();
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
          autoFocus={autoFocus}
          value={search.query}
          onChange={(event) => search.setQuery(event.target.value)}
          // Telefon klavyesinin arama tuşu Enter olarak gelir; kutu bir formda olmadığı için sayfa yenilenmez.
          onKeyDown={(event) => {
            if (event.key === 'Enter') {
              onSearchKey(search.query);
            }
          }}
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
