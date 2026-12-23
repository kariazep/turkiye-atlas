import { useCallback, useMemo, useState, type ReactNode } from 'react';
import { BarRow } from '../components/BarRow';
import { Chip, ChipGroup } from '../components/Chip';
import { Counter } from '../components/Counter';
import { JournalNotice } from '../components/JournalNotice';
import { RecordIcon } from '../components/RecordIcon';
import { RecordRow } from '../components/RecordRow';
import { LabelLine, Screen, ScreenHeader } from '../components/Screen';
import { ShareSection } from '../components/ShareSection';
import { StampGrid } from '../components/StampGrid';
import { useCloseGuard } from '../components/useCloseGuard';
import { useLostFocusRescue } from '../components/useLostFocusRescue';
import { atlasByPlate } from '../data/atlas/index.ts';
import { provinces } from '../data/provinces';
import { yearSetId } from '../lib/export/setIds';
import { yearOf } from '../lib/journal/dates';
import { goalOf, type Journal, type Rating } from '../lib/journal/model';
import { useReadableJournal } from '../lib/journal/react';
import { goalProgress, yearChips, yearSummary, type DatedRecord, type GoalProgress, type YearSummary } from '../lib/journal/years';
import { Link, useNavigation } from '../lib/navigation';
import { formatDateTr } from '../lib/turkish';
import { useAtlas } from '../lib/useAtlas';
import { useToday } from '../lib/useToday';
import { strings } from '../strings';
import { PointsLink } from './export/PointsLink';
import { OUTLINE_BUTTON } from './itinerary/buttonClasses';
import { statusTags, withOwnMeta } from './recordText';
import { GoalSheet } from './year/GoalSheet';
import { YearMap } from './year/YearMap';

const text = strings.yearSummary;
const now = () => Date.now();

// Açık olan yılın bugüne göre yeri.
type Phase = 'past' | 'current' | 'future';

function phaseOf(year: number, today: string): Phase {
  const thisYear = yearOf(today);
  return year === thisYear ? 'current' : year < thisYear ? 'past' : 'future';
}

function periodLabel(phase: Phase, today: string): string {
  switch (phase) {
    case 'past':
      return text.period(12, 31);
    case 'current':
      return text.period(Number(today.slice(5, 7)), Number(today.slice(8, 10)));
    case 'future':
      return text.notStarted;
  }
}

// "Yıl özeti": hedef, yılın haritası, sayıları, damgaları, öne çıkan kayıtları, ayları ve “PAYLAŞ”; hepsi defterden hesaplanır.
// Ekran açıkken yıl değişirse sonraki çizim yeni "bu yıl"a göredir (useToday).
export function YearScreen({ year, today: readToday }: { year: number; today?: () => Date }) {
  const journal = useReadableJournal();
  const today = useToday(readToday);
  return (
    <Screen nav="journal">
      <ScreenHeader>
        <LabelLine>{periodLabel(phaseOf(year, today), today)}</LabelLine>
        <h1 className="font-serif text-title font-semibold text-ink">{year}</h1>
      </ScreenHeader>
      {journal ? <Year year={year} today={today} journal={journal} /> : <JournalNotice />}
    </Screen>
  );
}

function Year({ year, today, journal }: { year: number; today: string; journal: Journal }) {
  const { navigate } = useNavigation();
  const source = useAtlas();
  const years = useMemo(() => yearChips(journal, today, source, year), [journal, today, source, year]);
  const summary = useMemo(() => yearSummary(journal, year, source, atlasByPlate), [journal, year, source]);
  useLostFocusRescue(journal);
  const phase = phaseOf(year, today);
  return (
    <>
      <div className="px-margin pb-5">
        <ChipGroup label={text.yearsLabel}>
          {years.map((item) => (
            // Aynı girişte kalınır: geri tuşu yılları tek tek gezmez.
            <Chip key={item} selected={item === year} onClick={() => navigate({ name: 'year', year: item }, { replace: true })}>
              {item}
            </Chip>
          ))}
        </ChipGroup>
      </div>
      <GoalSection year={year} goals={goalProgress(goalOf(journal, year), summary)} editable={phase !== 'past'} />
      {summary.records > 0 ? <Summary summary={summary} thisYear={phase === 'current'} /> : null}
      {summary.records === 0 && phase !== 'future' ? (
        <p className="px-margin pb-margin font-sans text-body text-ink-muted">{phase === 'current' ? text.emptyThisYear : text.emptyPastYear}</p>
      ) : null}
    </>
  );
}

// Konan hedefler ve hedef sayfasını açan düğme. Geçmiş yılda düğme yoktur; hedef de yoksa bölüm çizilmez.
function GoalSection({ year, goals, editable }: { year: number; goals: readonly GoalProgress[]; editable: boolean }) {
  const [sheetOpen, setSheetOpen] = useState(false);
  const { start: onSheetClosing } = useCloseGuard(now);
  const onSheetClosed = useCallback(() => setSheetOpen(false), []);
  const hasGoals = goals.length > 0;
  return (
    <>
      {hasGoals || editable ? (
        <section className="px-margin pb-5">
          {hasGoals ? (
            <>
              <LabelLine heading>{strings.goal.label}</LabelLine>
              <ul className="mt-2 flex flex-col gap-3">
                {goals.map((goal) => (
                  <GoalRow key={goal.kind} progress={goal} />
                ))}
              </ul>
            </>
          ) : null}
          {/* Hedef konunca da aynı düğmedir: sayfa kapanınca odak ona döner. */}
          {editable ? (
            <button
              type="button"
              aria-haspopup="dialog"
              onClick={() => setSheetOpen(true)}
              className="min-h-touch-min font-sans text-body font-semibold text-accent"
            >
              {hasGoals ? strings.goal.change : strings.goal.set}
            </button>
          ) : null}
        </section>
      ) : null}
      {sheetOpen ? <GoalSheet year={year} onClosing={onSheetClosing} onClosed={onSheetClosed} /> : null}
    </>
  );
}

function GoalRow({ progress: { kind, value, goal, reached } }: { progress: GoalProgress }) {
  return (
    <li>
      <BarRow name={strings.goal.names[kind]} value={strings.goal.progress(value, goal)} ratio={value / goal} />
      {reached ? <p className="mt-1 font-sans text-meta text-ink-muted">{strings.goal.reached}</p> : null}
    </li>
  );
}

function Summary({ summary, thisYear }: { summary: YearSummary; thisYear: boolean }) {
  const { year, places, foods, venues, tripDays, stamps, first, last, topRated, months, busiestMonth } = summary;
  const { counters, countersLabel } = strings.journal;
  return (
    <>
      <div className="px-margin">
        <YearMap year={year} provinces={summary.provinces} />
        <p className="pt-3 font-sans text-body text-ink">
          {text.provinces(year, thisYear, summary.provinces.length, summary.newProvinces.length)}
        </p>
      </div>
      <dl aria-label={countersLabel} className="grid grid-cols-4 gap-1 px-margin pt-4">
        <Counter value={places} label={counters.places} />
        <Counter value={foods} label={counters.foods} />
        <Counter value={venues} label={counters.venues} />
        <Counter value={tripDays} label={text.tripDays} />
      </dl>
      {stamps.length > 0 ? (
        <section className="px-margin pt-6">
          <LabelLine heading>{text.stampsLabel(year, thisYear)}</LabelLine>
          <StampGrid label={text.stampsListLabel} stamps={stamps} />
        </section>
      ) : null}
      {first ? (
        <RecordSection label={text.firstLabel}>
          <DatedRow key={first.key} entry={first} />
        </RecordSection>
      ) : null}
      {last ? (
        <RecordSection label={text.lastLabel}>
          <DatedRow key={last.key} entry={last} />
        </RecordSection>
      ) : null}
      {topRated.length > 0 ? (
        <RecordSection label={text.topRatedLabel}>
          {topRated.map((entry) => (
            <DatedRow key={entry.key} entry={entry} rating={entry.rating} />
          ))}
        </RecordSection>
      ) : null}
      <section className="px-margin pt-6">
        <LabelLine heading>{text.monthsLabel}</LabelLine>
        <ul className="mt-2 flex flex-col gap-3">
          {months.map(({ month, count }) => (
            <li key={month}>
              <BarRow name={text.monthName(month)} value={text.monthCount(count)} ratio={count / busiestMonth} />
            </li>
          ))}
        </ul>
      </section>
      <ShareSection>
        <Link to={{ name: 'cardYear', year }} className={OUTLINE_BUTTON}>
          {strings.card.fromSection}
        </Link>
        {places + venues > 0 ? <PointsLink set={yearSetId(year)} /> : null}
        <Link to={{ name: 'bookYear', year }} className={OUTLINE_BUTTON}>
          {strings.book.fromSection}
        </Link>
      </ShareSection>
    </>
  );
}

function RecordSection({ label, children }: { label: string; children: ReactNode }) {
  return (
    <section className="pt-6">
      <div className="px-margin pb-3">
        <LabelLine heading>{label}</LabelLine>
      </div>
      <ul className="border-y border-divider">{children}</ul>
    </section>
  );
}

function DatedRow({ entry, rating }: { entry: DatedRecord; rating?: Rating }) {
  const { plate, type, record, date } = entry;
  return (
    <RecordRow
      to={{ name: 'record', plate, type, id: record.id }}
      name={record.name}
      icon={<RecordIcon found={entry} />}
      meta={withOwnMeta(record, text.rowMeta(provinces[plate - 1].name, formatDateTr(date), rating))}
      tags={statusTags(entry)}
      markable
      wrapMeta
    />
  );
}
