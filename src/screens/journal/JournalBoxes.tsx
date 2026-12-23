import { useMemo } from 'react';
import { atlasByPlate } from '../../data/atlas/index.ts';
import type { AtlasSource } from '../../data/atlas/types';
import { yearOf } from '../../lib/journal/dates';
import { ownLists } from '../../lib/journal/lists';
import type { Journal } from '../../lib/journal/model';
import { stampSummary } from '../../lib/journal/stamps';
import { journalStats } from '../../lib/journal/stats';
import { tripTimeline } from '../../lib/journal/trips';
import { yearSummaries, yearSummary } from '../../lib/journal/years';
import { Link } from '../../lib/navigation';
import { appearanceOf, quizBestOf, type TextSize } from '../../lib/prefs/prefs';
import { usePrefs } from '../../lib/prefs/react';
import { LISTS_ROUTE, PASSPORT_ROUTE, QUIZ_ROUTE, STATS_ROUTE, TRIPS_ROUTE, type Route } from '../../lib/route';
import { useAtlas } from '../../lib/useAtlas';
import { strings } from '../../strings';

const text = strings.journal.boxes;

// En büyük yazıda "81 yeni il" gibi değerler üçte bir genişliğe sığmaz.
const COLUMNS: Readonly<Record<TextSize, string>> = {
  normal: 'grid-cols-3',
  large: 'grid-cols-3',
  largest: 'grid-cols-2',
};

function statsValue(journal: Journal, source: AtlasSource): string {
  const years = yearSummaries(journal, source, atlasByPlate).length;
  if (years > 0) {
    return text.years(years);
  }
  const { records } = journalStats(journal, source, atlasByPlate);
  return records > 0 ? strings.stats.recordCount(records) : text.noRecords;
}

const countOrEmpty = (count: number, textOf: (count: number) => string): string => (count > 0 ? textOf(count) : text.noRecords);

// Pasaport, İstatistik, bu yılın özeti, Geziler, Listelerim ve Yarışma'ya giden kutular; boş defterde de çizilir.
export function JournalBoxes({ journal, today }: { journal: Journal; today: string }) {
  const { prefs } = usePrefs();
  const source = useAtlas();
  const year = yearOf(today);
  const quizBest = quizBestOf(prefs);
  const boxes = useMemo(
    (): { to: Route; title: string; value: string }[] => [
      { to: PASSPORT_ROUTE, title: strings.passport.title, value: text.stamps(stampSummary(journal, atlasByPlate).stamped) },
      { to: STATS_ROUTE, title: strings.stats.title, value: statsValue(journal, source) },
      { to: { name: 'year', year }, title: String(year), value: text.newProvinces(yearSummary(journal, year, source, atlasByPlate).newProvinces.length) },
      { to: TRIPS_ROUTE, title: strings.trips.title, value: countOrEmpty(tripTimeline(journal, today, source).trips, text.trips) },
      { to: LISTS_ROUTE, title: strings.lists.title, value: countOrEmpty(ownLists(journal).length, text.lists) },
      { to: QUIZ_ROUTE, title: strings.quiz.title, value: strings.quiz.boxValue(quizBest) },
    ],
    [journal, source, year, today, quizBest],
  );
  return (
    <div className={`grid gap-1.5 px-margin pb-5 ${COLUMNS[appearanceOf(prefs).textSize]}`}>
      {boxes.map(({ to, title, value }) => (
        <Link
          key={to.name}
          to={to}
          aria-label={text.spoken(title, value)}
          className="flex min-h-touch flex-col items-center justify-center border border-divider px-1 py-2 text-center active:bg-paper-alt"
        >
          <span className="font-sans text-body font-semibold text-accent">{title}</span>
          <span className="font-sans text-meta text-ink-muted">{value}</span>
        </Link>
      ))}
    </div>
  );
}
