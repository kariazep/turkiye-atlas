import { useMemo } from 'react';
import { BarRow } from '../components/BarRow';
import { JournalNotice } from '../components/JournalNotice';
import { RecordIcon, recordKindName } from '../components/RecordIcon';
import { RecordRow } from '../components/RecordRow';
import { LabelLine, Screen, ScreenHeader } from '../components/Screen';
import { Stamp, StampFrame } from '../components/Stamp';
import { useLostFocusRescue } from '../components/useLostFocusRescue';
import { atlasByPlate } from '../data/atlas/index.ts';
import type { Province } from '../data/provinces';
import type { JournalEntry } from '../lib/journal/derived';
import type { Journal } from '../lib/journal/model';
import { useReadableJournal } from '../lib/journal/react';
import { provinceHistory, provinceStamp, type ProvinceHistory, type StampPart } from '../lib/journal/stamps';
import { Link } from '../lib/navigation';
import { DEFAULT_SECTION } from '../lib/route';
import { titleWordStyle } from '../lib/titleFit';
import { formatDateTr, formatPlate, toUpperTr } from '../lib/turkish';
import { useAtlas } from '../lib/useAtlas';
import { visitDateText } from '../lib/visitDate';
import { strings } from '../strings';
import { statusTags, withOwnMeta } from './recordText';

const text = strings.passport;

// İlin pasaport sayfası: büyük damga ya da boş çerçevesi, damga için kalan, ilk gidiş ve ildeki kayıtlar.
export function ProvincePassportScreen({ province }: { province: Province }) {
  const journal = useReadableJournal();
  return (
    <Screen nav="journal">
      <ScreenHeader>
        <LabelLine>
          {formatPlate(province.plate)}
          {strings.separator}
          {toUpperTr(province.region)}
        </LabelLine>
        <h1 className="title-word-fit font-serif text-title font-semibold text-ink wrap-anywhere" style={titleWordStyle(province.name)}>
          {province.name}
        </h1>
      </ScreenHeader>
      {journal ? <ProvincePassport plate={province.plate} journal={journal} /> : <JournalNotice />}
    </Screen>
  );
}

function ProvincePassport({ plate, journal }: { plate: number; journal: Journal }) {
  const source = useAtlas();
  // Damga yalnızca atlastan; ilk gidiş, gezi günü ve liste kendi eklediğin yerlerle birlikte.
  const stamp = useMemo(() => provinceStamp(journal, plate, atlasByPlate), [journal, plate]);
  const history = useMemo(() => provinceHistory(journal, plate, source), [journal, plate, source]);
  useLostFocusRescue(journal);
  const visited = history.entries.length > 0;
  return (
    <>
      <div className="flex justify-center pb-5">
        {stamp.state === 'stamped' ? (
          <Stamp plate={plate} size="large" date={stamp.date} />
        ) : (
          <StampFrame plate={plate} size="large" started={stamp.state === 'started'} />
        )}
      </div>
      <section className="px-margin">
        <LabelLine heading>{text.neededLabel}</LabelLine>
        <ul className="mt-2 flex flex-col gap-3">
          <PartRow name={text.places} part={stamp.places} />
          <PartRow name={text.foods} part={stamp.foods} />
        </ul>
      </section>
      {visited ? <History history={history} /> : <p className="px-margin pt-5 font-sans text-body text-ink-muted">{text.empty}</p>}
      <div className="px-margin pt-5 pb-margin">
        <Link
          to={{ name: 'province', plate, section: DEFAULT_SECTION }}
          className="flex min-h-touch w-full items-center justify-center rounded-full border border-accent bg-transparent px-margin py-2 text-center font-sans text-body font-semibold text-accent active:bg-paper-alt"
        >
          {text.openProvince}
        </Link>
      </div>
    </>
  );
}

function PartRow({ name, part: { count, need, capped } }: { name: string; part: StampPart }) {
  return (
    <li>
      <BarRow name={name} value={text.needed(count, need)} ratio={capped / need} />
    </li>
  );
}

function History({ history: { entries, earliest, undated, tripDays } }: { history: ProvinceHistory }) {
  return (
    <>
      <section className="px-margin pt-6">
        <LabelLine heading>{text.firstVisitLabel}</LabelLine>
        <p className="mt-1 font-sans text-body text-ink">
          {text.firstVisit(earliest && formatDateTr(earliest), undated, tripDays)}
        </p>
      </section>
      <section className="pt-6">
        <div className="px-margin pb-3">
          <LabelLine heading>{text.recordsLabel(entries.length)}</LabelLine>
        </div>
        <ul aria-label={strings.journal.listLabel} className="border-y border-divider">
          {entries.map((entry) => (
            <EntryRow key={entry.key} entry={entry} />
          ))}
        </ul>
      </section>
    </>
  );
}

function EntryRow({ entry }: { entry: JournalEntry }) {
  return (
    <RecordRow
      to={{ name: 'record', plate: entry.plate, type: entry.type, id: entry.record.id }}
      name={entry.record.name}
      icon={<RecordIcon found={entry} kindInText />}
      meta={withOwnMeta(entry.record, text.rowMeta(recordKindName(entry), visitDateText(entry.latest.date)))}
      tags={statusTags(entry)}
      markable
    />
  );
}
