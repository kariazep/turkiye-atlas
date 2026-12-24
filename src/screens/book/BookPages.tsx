import type { Book, BookDay, BookRow, BookSection } from '../../lib/book/book';
import { strings } from '../../strings';

// Kitabın kapaktan sonraki sayfaları: bölümler, günler, satırlar ve künye. Bütünüyle çizilir, “daha göster” yoktur:
// çizilmeyen satır basılmazdı. Kâğıtta kapağın arkasından yeni sayfayla başlar; bölümler sayfa açmaz.
export function BookPages({ sections, colophon }: Pick<Book, 'sections' | 'colophon'>) {
  return (
    <div className="px-margin pt-6 pb-margin print:break-before-page print:pt-0 print:pb-0">
      {sections.map((section) => (
        <Section key={section.key} section={section} />
      ))}
      <p className="mt-10 border-t border-divider pt-4 font-sans text-meta text-ink-muted break-inside-avoid">{colophon}</p>
    </div>
  );
}

// Başlık altındaki ilk satırdan ayrılmaz (break-after): sayfa sonunda tek başına kalmaz.
const KEEP_WITH_NEXT = 'break-inside-avoid break-after-avoid';

function Section({ section: { heading, note, days } }: { section: BookSection }) {
  return (
    <section className="not-first:mt-8">
      {heading === undefined ? null : <SectionHeading {...heading} />}
      {note === undefined ? null : (
        <p className={`mt-2 font-sans text-body whitespace-pre-line text-ink wrap-anywhere first:mt-0 ${KEEP_WITH_NEXT}`}>{note}</p>
      )}
      {days.map((day) => (
        <Day key={day.key} day={day} Heading={heading === undefined ? 'h2' : 'h3'} />
      ))}
    </section>
  );
}

// Üst etiket ve ad; adı olmayan bölümde (“TARİHİ BİLİNMEYEN”) başlık etiketin kendisidir.
function SectionHeading({ kicker, title }: NonNullable<BookSection['heading']>) {
  const Kicker = title === undefined ? 'h2' : 'p';
  return (
    <div className={KEEP_WITH_NEXT}>
      <Kicker className="font-sans text-label font-semibold tracking-label text-ink-muted">{kicker}</Kicker>
      {title === undefined ? null : (
        <h2 className="mt-1 font-serif text-heading font-semibold text-ink wrap-anywhere print:text-print-section">{title}</h2>
      )}
    </div>
  );
}

function Day({ day: { title, companions, rows }, Heading }: { day: BookDay; Heading: 'h2' | 'h3' }) {
  return (
    <div className="not-first:mt-5">
      <div className={KEEP_WITH_NEXT}>
        <Heading className="border-b border-divider pb-1 font-serif text-item font-semibold text-ink print:text-print-day">{title}</Heading>
        {companions === undefined ? null : <p className="mt-1.5 font-sans text-meta text-ink-muted wrap-anywhere">{companions}</p>}
      </div>
      <ul className="pt-1">
        {rows.map((row) => (
          <Row key={row.key} row={row} />
        ))}
      </ul>
    </div>
  );
}

function Row({ row: { name, meta, rating, narrative, notes } }: { row: BookRow }) {
  return (
    <li className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-4 py-1.5 wrap-anywhere break-inside-avoid">
      <div>
        <p className="font-sans text-meta text-ink-muted">
          <span className="font-serif text-item font-semibold text-ink">{name}</span>{' '}
          {/* Sığmazsa bütünüyle alt satıra iner. */}
          <span className="inline-block">{meta}</span>
        </p>
        {narrative === undefined ? null : <p className="mt-1 font-sans text-meta text-ink">{narrative}</p>}
        {notes.map((note, index) => (
          <p key={index} className="mt-1 border-l-2 border-accent pl-3 font-sans text-body whitespace-pre-line text-ink">
            {note}
          </p>
        ))}
      </div>
      {rating === undefined ? null : <p className="font-sans text-body font-semibold text-accent">{strings.mark.ratingValue(rating)}</p>}
    </li>
  );
}
