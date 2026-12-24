import type { RefObject } from 'react';
import { LabelLine } from '../../components/Screen';
import { atlasByPlate } from '../../data/atlas/index.ts';
import { countOfMonth, randomUnvisited, recordsOfMonth } from '../../lib/discover';
import { todayIso } from '../../lib/journal/model';
import { useJournal } from '../../lib/journal/react';
import { useNavigation } from '../../lib/navigation';
import { monthOf } from '../../lib/searchFilters';
import { useSearch } from '../../lib/searchState';
import { useAtlas } from '../../lib/useAtlas';
import { strings } from '../../strings';
import { ResultRow } from './SearchResults';

const MONTH_ROWS = 3;

// "Bu ay": mevsimi gelen ilk üç kayıt, kapalı olanların dışında; hepsi "Bu ay" süzgecindedir. Kayıt yoksa çizilmez.
export function ThisMonth({ filtersButtonRef }: { filtersButtonRef: RefObject<HTMLButtonElement | null> }) {
  const { setPractical } = useSearch();
  const { journal } = useJournal();
  const source = useAtlas();
  const month = monthOf(todayIso(new Date()));
  const records = recordsOfMonth(month, atlasByPlate, journal.closed);
  if (records.length === 0) {
    return null;
  }
  // Düğme Ara'yı süzgeçle açar; sayı, orada etiketiyle duran kapalı kayıtları da kapsar.
  const total = countOfMonth(month, source);
  return (
    <section className="pt-6">
      <div className="px-margin pb-2">
        <LabelLine>{strings.discover.monthLabel(month)}</LabelLine>
      </div>
      <ul aria-label={strings.search.thisMonth} className="border-y border-divider">
        {records.slice(0, MONTH_ROWS).map((record) => (
          <ResultRow
            key={`${record.type}:${record.record.id}`}
            hit={record}
            match={null}
            origin={null}
          />
        ))}
      </ul>
      {total > MONTH_ROWS ? (
        <div className="px-margin">
          <button
            type="button"
            onClick={() => {
              // Bölüm kaybolur; odak boşa düşmesin.
              setPractical('thisMonth', true);
              filtersButtonRef.current?.focus();
            }}
            className="min-h-touch font-sans text-body font-semibold text-accent"
          >
            {strings.discover.showAll(total)}
          </button>
        </div>
      ) : null}
    </section>
  );
}

// "Şansıma": gidilmemiş rastgele bir kaydı açar. Sayı dokununca üretilir (random testte sabitlenir).
export function Lucky({ random = Math.random }: { random?: () => number }) {
  const { status, journal } = useJournal();
  const { navigate } = useNavigation();
  if (randomUnvisited(journal, 0, atlasByPlate) === undefined) {
    return null;
  }
  const openRandom = () => {
    const chosen = randomUnvisited(journal, random(), atlasByPlate);
    if (chosen) {
      navigate({ name: 'record', plate: chosen.plate, type: chosen.type, id: chosen.record.id });
    }
  };
  return (
    <section className="px-margin pt-6">
      <button
        type="button"
        disabled={status === 'loading'}
        onClick={openRandom}
        className="flex min-h-touch w-full items-center justify-center rounded-full border border-ink px-margin font-sans text-body font-semibold text-ink active:bg-paper-alt disabled:opacity-50"
      >
        {strings.discover.lucky}
      </button>
      <p className="mt-2 font-sans text-meta text-ink-muted">{strings.discover.luckyHint}</p>
    </section>
  );
}
