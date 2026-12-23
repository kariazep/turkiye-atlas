import { useMemo } from 'react';
import { atlasByPlate } from '../../data/atlas/index.ts';
import type { AtlasSource } from '../../data/atlas/types';
import { yearOf } from '../../lib/journal/dates';
import type { Journal } from '../../lib/journal/model';
import { stampSummary } from '../../lib/journal/stamps';
import { journalStats } from '../../lib/journal/stats';
import { yearSummaries, yearSummary } from '../../lib/journal/years';
import { Link } from '../../lib/navigation';
import { appearanceOf, type TextSize } from '../../lib/prefs/prefs';
import { usePrefs } from '../../lib/prefs/react';
import { PASSPORT_ROUTE, STATS_ROUTE, type Route } from '../../lib/route';
import { useAtlas } from '../../lib/useAtlas';
import { strings } from '../../strings';

const text = strings.journal.boxes;

// En büyük yazıda "81 yeni il" gibi değerler üçte bir genişliğe sığmaz, kutular alt alta gelir.
const COLUMNS: Readonly<Record<TextSize, string>> = {
  normal: 'grid-cols-3',
  large: 'grid-cols-3',
  largest: 'grid-cols-1',
};

function statsValue(journal: Journal, source: AtlasSource): string {
  const years = yearSummaries(journal, source, atlasByPlate).length;
  if (years > 0) {
    return text.years(years);
  }
  const { records } = journalStats(journal, source, atlasByPlate);
  return records > 0 ? strings.stats.recordCount(records) : text.noRecords;
}

// Pasaport, İstatistik ve bu yılın özetine giden üç kutu; boş defterde de çizilir.
export function JournalBoxes({ journal, today }: { journal: Journal; today: string }) {
  const { prefs } = usePrefs();
  const source = useAtlas();
  const year = yearOf(today);
  const boxes = useMemo(
    (): { to: Route; title: string; value: string }[] => [
      { to: PASSPORT_ROUTE, title: strings.passport.title, value: text.stamps(stampSummary(journal, atlasByPlate).stamped) },
      { to: STATS_ROUTE, title: strings.stats.title, value: statsValue(journal, source) },
      { to: { name: 'year', year }, title: String(year), value: text.newProvinces(yearSummary(journal, year, source, atlasByPlate).newProvinces.length) },
    ],
    [journal, source, year],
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
