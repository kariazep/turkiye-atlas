import { useCallback, useMemo, useRef } from 'react';
import { RecordIcon, recordKindName } from '../../components/RecordIcon';
import { RecordRow } from '../../components/RecordRow';
import { LabelLine } from '../../components/Screen';
import { provinces } from '../../data/provinces';
import type { Journal } from '../../lib/journal/model';
import { tripSections, type DayRecord, type TripSection } from '../../lib/journal/trips';
import { useJournalView } from '../../lib/journalViewState';
import { ROW_STEP } from '../../lib/searchState';
import { formatDateTr } from '../../lib/turkish';
import { useAtlas } from '../../lib/useAtlas';
import { strings } from '../../strings';
import { statusTags, withOwnMeta, withVisitsMeta } from '../recordText';

const text = strings.trips;

// Gezinin gün bölümleri; kaydı olmayan gezide tek cümle.
export function TripDays({ journal, id }: { journal: Journal; id: string }) {
  const source = useAtlas();
  const sections = useMemo(() => tripSections(journal, id, source), [journal, id, source]);
  if (sections.length === 0) {
    return <p className="px-margin pb-5 font-sans text-body text-ink-muted">{text.noVisits}</p>;
  }
  return sections.map((section) => {
    const day = section.date ?? 'tarihsiz';
    return <DaySection key={day} section={section} rowsKey={`${id}:${day}`} />;
  });
}

function sectionLabel({ date, dayOfTrip, provinces: plates }: TripSection): string {
  return date === undefined
    ? text.unknownDayLabel
    : text.dayLabel(dayOfTrip, formatDateTr(date), plates.map((plate) => provinces[plate - 1].name));
}

// rowsKey: açılmış satır sınırının anahtarı (journalViewState).
function DaySection({ section, rowsKey }: { section: TripSection; rowsKey: string }) {
  const { tripRows, setTripRows } = useJournalView();
  const limit = tripRows[rowsKey] ?? ROW_STEP;
  const remaining = section.records.length - limit;
  // "Daha göster"den sonra eklenen ilk satır çizilince odağı alır (dokunulan düğme kaybolabilir).
  const focusAdded = useRef(false);
  const addedRowRef = useCallback((row: HTMLElement | null) => {
    if (row && focusAdded.current) {
      focusAdded.current = false;
      row.focus();
    }
  }, []);
  return (
    <section className="pb-5">
      <div className="px-margin pb-3">
        <LabelLine heading>{sectionLabel(section)}</LabelLine>
      </div>
      <ul className="border-y border-divider">
        {section.records.slice(0, limit).map((record, index) => (
          <DayRow key={record.key} found={record} linkRef={index > 0 && index % ROW_STEP === 0 ? addedRowRef : undefined} />
        ))}
      </ul>
      {remaining > 0 ? (
        <div className="px-margin pt-2">
          <button
            type="button"
            onClick={() => {
              focusAdded.current = true;
              setTripRows(rowsKey, limit + ROW_STEP);
            }}
            className="min-h-touch font-sans text-body font-semibold text-accent"
          >
            {strings.search.showMore(Math.min(remaining, ROW_STEP))}
          </button>
        </div>
      ) : null}
    </section>
  );
}

// "Kilise · 5/5 · 2 kez"; puan ve sayı yalnızca o günündür.
function DayRow({ found, linkRef }: { found: DayRecord; linkRef: ((row: HTMLElement | null) => void) | undefined }) {
  const { type, plate, record, count, rating } = found;
  const kind = recordKindName(found);
  const rated = rating === undefined ? kind : [kind, strings.mark.ratingValue(rating)].join(strings.separator);
  return (
    <RecordRow
      to={{ name: 'record', plate, type, id: record.id }}
      name={record.name}
      icon={<RecordIcon found={found} kindInText />}
      meta={withOwnMeta(record, withVisitsMeta(count, rated))}
      tags={statusTags(found)}
      markable
      wrapMeta
      linkRef={linkRef}
    />
  );
}
