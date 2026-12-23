import { useMemo, useState } from 'react';
import { JournalNotice } from '../components/JournalNotice';
import { Screen, ScreenHeader } from '../components/Screen';
import { atlasByPlate } from '../data/atlas/index.ts';
import { DEFAULT_BOOK_OPTIONS, bookContent, type BookRequest } from '../lib/book/book';
import { bookJobName } from '../lib/book/jobName';
import { yearOf } from '../lib/journal/dates';
import { getTrip, type Journal } from '../lib/journal/model';
import { useReadableJournal } from '../lib/journal/react';
import { printPage } from '../lib/print/print';
import type { BookRoute } from '../lib/route';
import { useAtlas } from '../lib/useAtlas';
import { useToday } from '../lib/useToday';
import { strings } from '../strings';
import { BookCover } from './book/BookCover';
import { BookHeading } from './book/BookHeading';
import { BookPages } from './book/BookPages';
import { PrintPanel } from './book/PrintPanel';

interface BookScreenProps {
  route: BookRoute;
  today?: () => Date;
  // Testler için: yazdırma ekranını açan işlev.
  print?: typeof printPage;
}

// Kaydı olmayan yılın ya da gezinin, bilinmeyen gezinin açıklaması.
function emptyText(route: BookRoute, journal: Journal, today: string): string {
  if (route.name === 'bookTrip') {
    return getTrip(journal, route.id) ? strings.trips.noVisits : strings.trips.notFound;
  }
  return route.year === yearOf(today) ? strings.yearSummary.emptyThisYear : strings.yearSummary.emptyPastYear;
}

// Yılın ya da gezinin kitabı, baskı görünümüyle: kapak, günler ve künye. Kâğıda bu ekran basılır; anahtarlar, düğme,
// bildirim ve gezinme baskıda gizlidir. Defter önceki kopyadan açıldıysa kitap eksik olabilir: bildirim ekranda durur.
export function BookScreen({ route, today: readToday, print = printPage }: BookScreenProps) {
  const journal = useReadableJournal();
  const today = useToday(readToday);
  return (
    <Screen nav={null}>
      <ScreenHeader>
        <BookHeading route={route} />
      </ScreenHeader>
      <JournalNotice />
      {journal ? <Book route={route} journal={journal} today={today} print={print} /> : null}
    </Screen>
  );
}

function Book({ route, journal, today, print }: { route: BookRoute; journal: Journal; today: string; print: typeof printPage }) {
  const source = useAtlas();
  // Anahtarların durumu saklanmaz: her açılışta baştaki hâliyle gelir. Kapalı anahtarın bilgisi kitaba hiç girmez.
  const [options, setOptions] = useState(DEFAULT_BOOK_OPTIONS);
  const book = useMemo(() => {
    const request: BookRequest = route.name === 'bookYear' ? { kind: 'year', year: route.year } : { kind: 'trip', id: route.id };
    return bookContent(request, journal, source, atlasByPlate, options);
  }, [route, journal, source, options]);
  if (!book) {
    return <p className="px-margin pb-margin font-sans text-body text-ink-muted">{emptyText(route, journal, today)}</p>;
  }
  return (
    <>
      <PrintPanel
        book={book}
        options={options}
        onOptions={(patch) => setOptions((current) => ({ ...current, ...patch }))}
        jobName={bookJobName(book.cover)}
        print={print}
      />
      <BookCover cover={book.cover} />
      <BookPages sections={book.sections} colophon={book.colophon} />
    </>
  );
}
