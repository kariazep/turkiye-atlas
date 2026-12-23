import { useId, useMemo, useState } from 'react';
import { Picker } from '../../components/Picker';
import { RecordIcon, recordKindName } from '../../components/RecordIcon';
import { RecordRow } from '../../components/RecordRow';
import { LabelLine } from '../../components/Screen';
import { useLostFocusRescue } from '../../components/useLostFocusRescue';
import { provinces } from '../../data/provinces';
import type { Journal } from '../../lib/journal/model';
import { calendarDay, calendarMonth, calendarYears, monthOf, shiftMonth, type MonthId } from '../../lib/journal/tripCalendar';
import { undatedRecordCount, type DayRecord } from '../../lib/journal/trips';
import { useJournalView } from '../../lib/journalViewState';
import { useAtlas } from '../../lib/useAtlas';
import { strings } from '../../strings';
import { statusTags, withOwnMeta } from '../recordText';
import { DayButton } from './DayButton';

const text = strings.trips.calendar;

// Takvim: ay ay günler; dokunulan günün kayıtları altta açılır. Açık ay bellekte durur (useJournalView), seçili gün
// durmaz.
export function Calendar({ journal, today }: { journal: Journal; today: string }) {
  const { trips: view, setTrips } = useJournalView();
  const { year, month } = view.month ?? monthOf(today);
  const [selected, setSelected] = useState<string | null>(null);
  const titleId = useId();
  const source = useAtlas();
  const grid = useMemo(() => calendarMonth(journal, { year, month }, source), [journal, year, month, source]);
  const years = useMemo(() => calendarYears(journal, today, year, source), [journal, today, year, source]);
  const undated = useMemo(() => undatedRecordCount(journal, source), [journal, source]);
  // Hiç ay değiştirilmediyse gece yarısı ay kendiliğinden değişebilir: önceki ayın seçili günü çizilmez.
  const openDay = grid.days.find(({ date }) => date === selected);
  useLostFocusRescue(journal);

  const showMonth = (next: MonthId) => {
    setSelected(null);
    setTrips({ month: next });
  };

  return (
    <div className="pb-margin">
      <p aria-live="polite" className="sr-only">
        {openDay ? text.dayAnnounced(openDay.day, month, openDay.records) : ''}
      </p>
      <div className="px-margin">
        <div className="-mx-3 flex items-center justify-between">
          <MonthButton label={text.previousMonth} step={-1} from={{ year, month }} onShow={showMonth} />
          <h2 id={titleId} aria-live="polite" className="min-w-0 flex-1 text-center font-serif text-item font-semibold text-ink">
            {text.monthTitle(month, year)}
          </h2>
          <MonthButton label={text.nextMonth} step={1} from={{ year, month }} onShow={showMonth} />
        </div>
        <div className="pb-3">
          <Picker
            label={text.year}
            value={String(year)}
            options={years.map((item) => ({ value: String(item), text: String(item) }))}
            onChange={(value) => showMonth({ year: Number(value), month })}
          />
        </div>
        {/* Sütun başları gizlidir: her günün okunuşu tam tarihtir. */}
        <div aria-hidden="true" className="grid grid-cols-7 text-center font-sans text-label font-semibold text-ink-muted">
          {text.weekdays.map((name) => (
            <span key={name}>{name}</span>
          ))}
        </div>
        <div role="group" aria-labelledby={titleId} className="grid grid-cols-7">
          {grid.days.map((day) => (
            <DayButton
              key={day.date}
              month={grid}
              day={day}
              isToday={day.date === today}
              selected={day === openDay}
              column={day.day === 1 ? grid.leadingBlanks + 1 : undefined}
              onPress={() => setSelected(day === openDay ? null : day.date)}
            />
          ))}
        </div>
        <p className="pt-3 font-sans text-meta text-ink-muted">{text.legend}</p>
        {undated > 0 ? <p className="pt-1 font-sans text-meta text-ink-muted">{text.undated(undated)}</p> : null}
      </div>
      {openDay ? <DaySection journal={journal} date={openDay.date} month={month} /> : null}
    </div>
  );
}

interface MonthButtonProps {
  label: string;
  step: -1 | 1;
  from: MonthId;
  onShow: (month: MonthId) => void;
}

// Uçta pasiftir ama disabled yazılmaz: disabled öğe, üstündeki odağı düşürürdü.
function MonthButton({ label, step, from, onShow }: MonthButtonProps) {
  const next = shiftMonth(from, step);
  return (
    <button
      type="button"
      aria-label={label}
      aria-disabled={next ? undefined : true}
      onClick={() => {
        if (next) {
          onShow(next);
        }
      }}
      className={`flex size-touch shrink-0 items-center justify-center rounded-full text-accent ${next ? 'active:bg-paper-alt' : 'opacity-50'}`}
    >
      <svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <path d={step === -1 ? 'M15 5l-7 7 7 7' : 'M9 5l7 7-7 7'} />
      </svg>
    </button>
  );
}

function DaySection({ journal, date, month }: { journal: Journal; date: string; month: number }) {
  const { day, tripNames, rows } = calendarDay(journal, date, useAtlas());
  return (
    <section className="pt-6">
      <div className="px-margin pb-3">
        <LabelLine heading>{text.dayLabel(day, month, tripNames)}</LabelLine>
      </div>
      {rows.length > 0 ? (
        <ul className="border-y border-divider">
          {rows.map((entry) => (
            <DayRow key={entry.key} entry={entry} />
          ))}
        </ul>
      ) : (
        <p className="px-margin font-sans text-body text-ink-muted">{text.emptyDay}</p>
      )}
    </section>
  );
}

function DayRow({ entry }: { entry: DayRecord }) {
  const { plate, type, record } = entry;
  return (
    <RecordRow
      to={{ name: 'record', plate, type, id: record.id }}
      name={record.name}
      icon={<RecordIcon found={entry} kindInText />}
      meta={withOwnMeta(record, text.rowMeta(provinces[plate - 1].name, recordKindName(entry)))}
      tags={statusTags(entry)}
      markable
      wrapMeta
    />
  );
}
