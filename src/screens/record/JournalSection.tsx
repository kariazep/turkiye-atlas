import { useId, useRef } from 'react';
import { Chip } from '../../components/Chip';
import { VisitedCircle } from '../../components/Mark';
import { useMarkSheet } from '../../components/markSheetContext';
import { RatingDots } from '../../components/Rating';
import { useTapGuard } from '../../components/useTapGuard';
import { locateRecord } from '../../data/atlas/lookup';
import { venueTastings } from '../../lib/journal/derived';
import { MAX_VISITS, getEntry, isVisited, sortedVisits, type Visit } from '../../lib/journal/model';
import { useJournal } from '../../lib/journal/react';
import { Link } from '../../lib/navigation';
import type { RecordType } from '../../lib/route';
import { formatDateTr } from '../../lib/turkish';
import { useAtlas } from '../../lib/useAtlas';
import { visitDateText } from '../../lib/visitDate';
import { strings } from '../../strings';

const LABEL = 'font-sans text-label font-semibold tracking-label text-ink-muted';
const BUTTON_BASE =
  'flex min-h-touch w-full items-center justify-center rounded-full px-margin py-2 font-sans text-body font-semibold disabled:opacity-50';
const PRIMARY_BUTTON = `${BUTTON_BASE} bg-accent text-on-accent`;
const OUTLINE_BUTTON = `${BUTTON_BASE} border border-accent bg-transparent text-accent active:bg-paper-alt`;

interface RecordProps {
  type: RecordType;
  id: string;
}

interface JournalSectionProps extends RecordProps {
  // Testler için saat (ms).
  now?: () => number;
}

interface GuardedProps extends RecordProps {
  // Düğmeye dokunuş geçerli mi (çift dokunuş koruması).
  isArmed: () => boolean;
}

// Kaydın Defter bölümü: işaretsizken ve istekliyken iki düğme, gidilmişse ziyaretler ve "tekrar" sorusu; mekânda
// ayrıca orada yenen lezzetler. Tarih, puan ve metinler işaret sayfasında girilir; burada yalnızca gösterilir.
export function JournalSection({ type, id, now = Date.now }: JournalSectionProps) {
  const { journal } = useJournal();
  const visited = isVisited(journal, type, id);
  const headingRef = useRef<HTMLHeadingElement>(null);
  // Durum değişince düğmeler yer değiştirir ("Gittim", az önce dokunulan istek düğmesinin yerine kayar).
  const entry = getEntry(journal, type, id);
  const isArmed = useTapGuard(`${entry?.wish ?? ''}:${entry?.visits?.length ?? 0}`, now, false);
  return (
    <section className="flex flex-col gap-4 border-t border-divider pt-5">
      <h2 ref={headingRef} tabIndex={-1} className={`${LABEL} outline-none`}>
        {strings.mark.sectionLabel}
      </h2>
      {visited ? (
        <Visits type={type} id={id} isArmed={isArmed} />
      ) : (
        // İlk ziyaretle "Gittim" düğmesi kaybolur: odak önce başlığa alınır, işaret sayfası kapanınca oraya döner.
        <MarkActions
          type={type}
          id={id}
          isArmed={isArmed}
          onBeforeVisit={() => headingRef.current?.focus({ preventScroll: true })}
        />
      )}
      {type === 'mekan' ? <Tastings venueId={id} /> : null}
    </section>
  );
}

// Ziyareti olmayan kayıt: "Gittim" ve istek düğmesi. "Gittim" ziyareti işaret sayfası üzerinden ekler (openNewVisit).
function MarkActions({ type, id, isArmed, onBeforeVisit }: GuardedProps & { onBeforeVisit: () => void }) {
  const { status, journal, setWish } = useJournal();
  const { openNewVisit } = useMarkSheet();
  const wish = getEntry(journal, type, id)?.wish;
  const wished = wish !== undefined;
  const disabled = status !== 'ready';
  return (
    <>
      {wished ? (
        <p className="font-sans text-body text-ink">{strings.mark.wishedOn(formatDateTr(wish))}</p>
      ) : null}
      <div className="flex flex-col gap-2">
        <button
          type="button"
          aria-haspopup="dialog"
          disabled={disabled}
          onClick={() => {
            if (isArmed()) {
              onBeforeVisit();
              openNewVisit(type, id);
            }
          }}
          className={PRIMARY_BUTTON}
        >
          {strings.mark.word[type]}
        </button>
        <button
          type="button"
          disabled={disabled}
          onClick={() => {
            if (isArmed()) {
              setWish(type, id, !wished);
            }
          }}
          className={OUTLINE_BUTTON}
        >
          {wished ? strings.mark.unwish : strings.mark.wish[type]}
        </button>
      </div>
    </>
  );
}

function Visits({ type, id, isArmed }: GuardedProps) {
  const { journal } = useJournal();
  const { openNewVisit, openVisit } = useMarkSheet();
  const visits = sortedVisits(journal, type, id);
  return (
    <>
      <div className="flex min-h-touch items-center gap-inline">
        <VisitedCircle type={type} id={id} />
        <p className="font-serif text-item font-semibold text-ink">{strings.mark.visited(type, visits.length)}</p>
      </div>
      <ul aria-label={strings.mark.visitsListLabel} className="border-t border-divider">
        {visits.map(({ index, visit }) => (
          <VisitRow key={index} visit={visit} onOpen={() => openVisit(type, id, index)} />
        ))}
      </ul>
      <button
        type="button"
        aria-haspopup="dialog"
        disabled={visits.length >= MAX_VISITS}
        onClick={() => {
          if (isArmed()) {
            openNewVisit(type, id);
          }
        }}
        className={OUTLINE_BUTTON}
      >
        {strings.mark.addVisit}
      </button>
      <AgainQuestion type={type} id={id} />
    </>
  );
}

// Ziyaret satırı tek düğmedir; atlas mekânının adı, sayfasına bağlantı olduğu için düğmenin altında ayrı durur.
// Atlasta bulunmayan mekân kimliği yazılmaz, ziyaret yine görünür.
function VisitRow({ visit, onOpen }: { visit: Visit; onOpen: () => void }) {
  const { where } = visit;
  const source = useAtlas();
  const venue = where && 'venue' in where ? locateRecord('mekan', where.venue, source) : undefined;
  const details = [where && 'text' in where ? where.text : undefined, visit.with].filter((part) => part !== undefined).join(strings.separator);
  return (
    <li className="border-b border-divider">
      <button
        type="button"
        aria-haspopup="dialog"
        onClick={onOpen}
        className="flex min-h-touch w-full flex-col justify-center gap-1 py-3 text-left font-sans text-body text-ink active:bg-paper-alt"
      >
        <span className="flex flex-wrap items-center gap-x-inline">
          <span className="font-semibold">
            {visitDateText(visit.date)}
            {visit.date === undefined ? null : ' '}
            <span className="sr-only">
              {visit.date === undefined ? strings.mark.editUndatedVisitSpoken : strings.mark.editVisitSpoken}
            </span>
          </span>
          {visit.rating === undefined ? null : <RatingDots rating={visit.rating} />}
        </span>
        {details === '' ? null : <span className="text-meta text-ink-muted wrap-anywhere">{details}</span>}
        {visit.note === undefined ? null : <span className="line-clamp-3 wrap-anywhere">{visit.note}</span>}
      </button>
      {venue ? (
        <Link
          to={{ name: 'record', plate: venue.atlas.province, type: 'mekan', id: venue.record.id }}
          className="inline-flex min-h-touch-min items-center font-sans text-meta font-medium text-ink underline wrap-anywhere active:bg-paper-alt"
        >
          {venue.record.name}
        </Link>
      ) : null}
    </li>
  );
}

// "Tekrar gider miyim?": seçili yanıta yeniden dokunmak yanıtı siler.
function AgainQuestion({ type, id }: RecordProps) {
  const { journal, setAgain } = useJournal();
  const labelId = useId();
  const again = getEntry(journal, type, id)?.again;
  const answers = [
    [true, strings.mark.againYes],
    [false, strings.mark.againNo],
  ] as const;
  return (
    <div className="flex flex-col gap-2">
      <p id={labelId} className="font-sans text-body text-ink">
        {strings.mark.again[type]}
      </p>
      <div role="group" aria-labelledby={labelId} className="flex gap-2">
        {answers.map(([value, text]) => (
          <Chip
            key={text}
            selected={again === value}
            onClick={() => setAgain(type, id, again === value ? null : value)}
            className="min-w-touch-min justify-center"
          >
            {text}
          </Chip>
        ))}
      </div>
    </div>
  );
}

// "BURADA YEDİKLERİN": ziyaretinde bu mekân seçilmiş lezzetler, en yeni tarihleriyle; yoksa çizilmez.
function Tastings({ venueId }: { venueId: string }) {
  const { journal } = useJournal();
  const headingId = useId();
  const tastings = venueTastings(journal, venueId, useAtlas());
  if (tastings.length === 0) {
    return null;
  }
  return (
    <div>
      <h3 id={headingId} className={LABEL}>
        {strings.mark.tastingsLabel}
      </h3>
      <ul aria-labelledby={headingId} className="mt-2 border-t border-divider">
        {tastings.map(({ key, plate, record, date }) => (
          <li key={key} className="border-b border-divider">
            <Link
              to={{ name: 'record', plate, type: 'lezzet', id: record.id }}
              className="flex min-h-touch flex-wrap items-center justify-between gap-x-inline py-2 active:bg-paper-alt"
            >
              <span className="font-serif text-item font-semibold text-ink wrap-anywhere">{record.name}</span>
              <span className="font-sans text-meta text-ink-muted">{visitDateText(date)}</span>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
