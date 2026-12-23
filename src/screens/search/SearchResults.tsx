import { memo, useCallback, useRef, type ReactNode, type Ref } from 'react';
import { AddOwnLink } from '../../components/AddOwnLink';
import { EmptyArt } from '../../components/EmptyArt';
import { RecordIcon } from '../../components/RecordIcon';
import { RecordRow } from '../../components/RecordRow';
import { LabelLine } from '../../components/Screen';
import { provinces as allProvinces, type Province } from '../../data/provinces';
import { distanceKm, type Coordinates } from '../../lib/distance';
import { MAX_OWN_NAME_LENGTH, visitCount } from '../../lib/journal/model';
import { useJournal } from '../../lib/journal/react';
import { DEFAULT_SECTION, sectionForType } from '../../lib/route';
import type { ProvinceFilter, RecordHit } from '../../lib/search';
import type { MatchTier, RecordMatch, SearchResult } from '../../lib/searchCore';
import { ROW_STEP } from '../../lib/searchState';
import { toUpperTr } from '../../lib/turkish';
import { strings } from '../../strings';
import { statusTags, withDistanceMeta, withOwnMeta, withVisitsMeta } from '../recordText';

const PROVINCE_NAMES = new Map(allProvinces.map(({ plate, name }) => [plate, name]));
const TIERS: readonly MatchTier[] = [1, 2, 3, 4];

interface SearchResultsProps {
  provinces: readonly Province[];
  // Sıralanmış kayıt sonuçlarının tamamı; en çok rowLimit kadarı çizilir.
  records: readonly SearchResult[];
  rowLimit: number;
  // Kayıtlar eşleşme basamağına göre başlıklı mı.
  grouped: boolean;
  // Yalnızca "Yakından uzağa"da: satırdaki uzaklık buradan ölçülür.
  origin: Coordinates | null;
  // Etkin süzgeç var mı.
  filtered: boolean;
  onShowMore: () => void;
  onResetFilters: () => void;
  // Bir sonuç açılırken, ekran değişmeden hemen önce.
  onOpenResult: () => void;
  // "Kendi yerin olarak ekle" ile forma taşınanlar: bu sonuçları getiren sorgu ve il süzgeci.
  query: string;
  province: ProvinceFilter;
}

// Sonuç listesi. memo: yazarken ertelenen çizim sürerken eski liste yeniden çizilmez.
export const SearchResults = memo(function SearchResults({
  provinces,
  records,
  rowLimit,
  grouped,
  origin,
  filtered,
  onShowMore,
  onResetFilters,
  onOpenResult,
  query,
  province,
}: SearchResultsProps) {
  // "Daha göster"den sonra eklenen ilk satır çizilince odağı alır (dokunulan düğme kaybolabilir).
  const focusAdded = useRef(false);
  const addedRowRef = useCallback((link: HTMLAnchorElement | null) => {
    if (link && focusAdded.current) {
      focusAdded.current = false;
      link.focus();
    }
  }, []);

  const shown = records.slice(0, rowLimit);
  const remaining = records.length - shown.length;
  const list = (label: string, items: readonly SearchResult[], start: number) => (
    <ul aria-label={label} className="border-t border-divider">
      {items.map(({ hit, match }, index) => (
        <ResultRow
          key={`${hit.type}:${hit.record.id}`}
          hit={hit}
          match={match}
          origin={origin}
          onOpen={onOpenResult}
          // Her 60'lık parçanın ilk satırı.
          linkRef={start + index > 0 && (start + index) % ROW_STEP === 0 ? addedRowRef : undefined}
        />
      ))}
    </ul>
  );

  return (
    <>
      {provinces.length + records.length === 0 ? <NoResults filtered={filtered} onReset={onResetFilters} /> : null}
      {provinces.length > 0 ? (
        <>
          <GroupLabel>{strings.search.provincesGroup}</GroupLabel>
          <ul aria-label={strings.search.provincesListLabel} className="border-t border-divider">
            {provinces.map((province) => (
              <RecordRow
                key={province.plate}
                to={{ name: 'province', plate: province.plate, section: DEFAULT_SECTION }}
                name={province.name}
                meta={province.region}
                onOpen={onOpenResult}
              />
            ))}
          </ul>
        </>
      ) : null}
      {grouped ? (
        // Kayıtlar basamak sırasındadır: her grup ardışık bir parçadır.
        TIERS.map((tier) => {
          const items = shown.filter(({ match }) => match?.tier === tier);
          const label = strings.search.tierLists[tier];
          return items.length === 0 ? null : (
            <div key={tier}>
              <GroupLabel>{toUpperTr(label)}</GroupLabel>
              {list(label, items, shown.indexOf(items[0]))}
            </div>
          );
        })
      ) : shown.length > 0 ? (
        <>
          {/* Tek listede başlık yalnızca il sonuçlarıyla birlikteyken gerekir. */}
          {provinces.length > 0 ? <GroupLabel>{strings.search.recordsGroup}</GroupLabel> : null}
          {list(strings.search.recordsListLabel, shown, 0)}
        </>
      ) : null}
      {remaining > 0 ? (
        <div className="border-t border-divider px-margin">
          <button
            type="button"
            onClick={() => {
              focusAdded.current = true;
              onShowMore();
            }}
            className="min-h-touch font-sans text-body font-semibold text-accent"
          >
            {strings.search.showMore(Math.min(remaining, ROW_STEP))}
          </button>
        </div>
      ) : null}
      <AddOwnLink
        text={strings.ownPlace.addFromSearch}
        prefill={{ name: query.trim().slice(0, MAX_OWN_NAME_LENGTH), ...(province !== 'all' && { province }) }}
      />
    </>
  );
});

function GroupLabel({ children }: { children: ReactNode }) {
  return (
    <div className="px-margin pt-4 pb-2">
      <LabelLine>{children}</LabelLine>
    </div>
  );
}

interface ResultRowProps {
  hit: RecordHit;
  match: RecordMatch | null;
  origin: Coordinates | null;
  onOpen?: () => void;
  linkRef?: Ref<HTMLAnchorElement>;
}

// Ara satırı; yazmadan önceki "Bu ay" listesi de bunu çizer.
export function ResultRow({ hit, match, origin, onOpen, linkRef }: ResultRowProps) {
  const { journal } = useJournal();
  const { type, plate, record } = hit;
  const meta = strings.search.rowMeta(strings.sections[sectionForType(type)], PROVINCE_NAMES.get(plate) ?? String(plate));
  return (
    <RecordRow
      to={{ name: 'record', plate, type, id: record.id }}
      name={record.name}
      icon={<RecordIcon found={hit} />}
      meta={withOwnMeta(record, withVisitsMeta(visitCount(journal, type, record.id), withDistanceMeta(distanceFrom(origin, hit), meta)))}
      tags={statusTags(hit)}
      extra={matchLine(match)}
      markable
      onOpen={onOpen}
      linkRef={linkRef}
    />
  );
}

// Koordinatı olmayan kayıtta (lezzet, kimi mekân) uzaklık yoktur.
function distanceFrom(origin: Coordinates | null, { type, record }: RecordHit): number | null {
  if (origin === null || type === 'lezzet' || record.lat === null || record.lon === null) {
    return null;
  }
  return distanceKm(origin, { lat: record.lat, lon: record.lon });
}

// Kaydın adı dışında nerede bulunduğu; adında geçende ve boş sorguda yoktur.
function matchLine(match: RecordMatch | null): string | undefined {
  switch (match?.tier) {
    case 2:
      return strings.search.districtLine(match.district);
    case 3:
      return strings.search.textLine(match.excerpt);
    case 4:
      return strings.search.sourceLine(match.source);
    default:
      return undefined;
  }
}

function NoResults({ filtered, onReset }: { filtered: boolean; onReset: () => void }) {
  return (
    <section className="border-t border-divider px-margin pt-5">
      <EmptyArt name="search" />
      <h2 className="mt-3 font-serif text-item font-semibold text-ink">{strings.search.emptyTitle}</h2>
      <p className="mt-2 font-sans text-body text-ink-muted">
        {filtered ? strings.search.emptyBodyWithFilters : strings.search.emptyBody}
      </p>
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
