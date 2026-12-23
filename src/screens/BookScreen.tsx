import { useMemo } from 'react';
import { JournalNotice } from '../components/JournalNotice';
import { Screen, ScreenHeader } from '../components/Screen';
import { atlasByPlate } from '../data/atlas/index.ts';
import { yearOf } from '../lib/journal/dates';
import type { Journal } from '../lib/journal/model';
import { useReadableJournal } from '../lib/journal/react';
import { yearSummary } from '../lib/journal/years';
import { printPage } from '../lib/print/print';
import { useAtlas } from '../lib/useAtlas';
import { useToday } from '../lib/useToday';
import { strings } from '../strings';
import { BookTitle } from './book/BookTitle';
import { PrintPanel } from './book/PrintPanel';
import { YearCover } from './book/YearCover';

interface BookScreenProps {
  year: number;
  today?: () => Date;
  // Testler için: yazdırma ekranını açan işlev.
  print?: typeof printPage;
}

// Yılın kitabı, baskı görünümüyle: şimdilik yalnızca kapağı. Kâğıda bu ekran basılır; düğmeler, bildirim ve gezinme
// baskıda gizlidir. Defter önceki kopyadan açıldıysa sayfa eksik olabilir: bildirim ekranda durur.
export function BookScreen({ year, today: readToday, print = printPage }: BookScreenProps) {
  const journal = useReadableJournal();
  const thisYear = yearOf(useToday(readToday));
  return (
    <Screen nav={null}>
      <ScreenHeader>
        <BookTitle title={String(year)} />
      </ScreenHeader>
      <JournalNotice />
      {journal ? <Book journal={journal} year={year} thisYear={year === thisYear} print={print} /> : null}
    </Screen>
  );
}

function Book({ journal, year, thisYear, print }: { journal: Journal; year: number; thisYear: boolean; print: typeof printPage }) {
  const source = useAtlas();
  const summary = useMemo(() => yearSummary(journal, year, source, atlasByPlate), [journal, year, source]);
  if (summary.records === 0) {
    const { emptyThisYear, emptyPastYear } = strings.yearSummary;
    return <p className="px-margin pb-margin font-sans text-body text-ink-muted">{thisYear ? emptyThisYear : emptyPastYear}</p>;
  }
  return (
    <>
      <PrintPanel jobName={strings.book.jobName(year)} print={print} />
      <YearCover summary={summary} />
    </>
  );
}
