import { useMemo, type ReactNode } from 'react';
import { BarRow } from '../components/BarRow';
import { JournalNotice } from '../components/JournalNotice';
import { RecordRow } from '../components/RecordRow';
import { LabelLine, Screen, ScreenHeader } from '../components/Screen';
import { atlasByPlate } from '../data/atlas/index.ts';
import { provinces } from '../data/provinces';
import { isSummaryYear } from '../lib/journal/dates';
import { useReadableJournal } from '../lib/journal/react';
import { journalStats, type JournalStats, type Share } from '../lib/journal/stats';
import { yearSummaries, type YearSummary } from '../lib/journal/years';
import { useAtlas } from '../lib/useAtlas';
import { strings } from '../strings';

const text = strings.stats;

// "İstatistik": yıllara, bölgelere ve türlere göre sayılar. Hiçbiri saklanmaz, defterden hesaplanır.
export function StatsScreen() {
  const journal = useReadableJournal();
  const source = useAtlas();
  const stats = useMemo(() => journal && journalStats(journal, source, atlasByPlate), [journal, source]);
  const years = useMemo(() => (journal ? yearSummaries(journal, source, atlasByPlate) : []), [journal, source]);
  // Boş defterde (yalnızca istek varken de) sıfırlar yazılmaz.
  const filled = stats !== null && stats.records > 0;
  return (
    <Screen nav="journal">
      <ScreenHeader>
        {filled ? <LabelLine>{text.countLabel(stats.records, stats.provinces)}</LabelLine> : null}
        <h1 className="font-serif text-title font-semibold text-ink">{text.title}</h1>
      </ScreenHeader>
      {filled ? <Sections stats={stats} years={years} /> : null}
      {stats && !filled ? <p className="px-margin font-sans text-body text-ink-muted">{text.empty}</p> : null}
      {stats ? null : <JournalNotice />}
    </Screen>
  );
}

function Sections({ stats, years }: { stats: JournalStats; years: readonly YearSummary[] }) {
  const { undated } = stats;
  return (
    <div className="flex flex-col gap-6 pb-margin">
      <RowSection label={text.yearsLabel}>
        {years.map((summary) => (
          <YearRow key={summary.year} summary={summary} />
        ))}
        {undated.places + undated.foods + undated.venues > 0 ? <PlainRow name={text.undated} meta={text.breakdown(undated)} /> : null}
      </RowSection>
      <ShareSection label={text.regionsLabel} shares={stats.regions} nameOf={(region) => region} />
      <ShareSection label={text.placeKindsLabel} shares={stats.placeKinds} nameOf={(kind) => strings.placeKinds[kind]} />
      <ShareSection label={text.foodCategoriesLabel} shares={stats.foodCategories} nameOf={(category) => strings.foodCategories[category]} />
      <RowSection label={text.topProvincesLabel}>
        {stats.topProvinces.map(({ plate, count }) => (
          <RecordRow
            key={plate}
            to={{ name: 'passportProvince', plate }}
            name={provinces.find((province) => province.plate === plate)?.name ?? String(plate)}
            meta={text.recordCount(count)}
            wrapMeta
          />
        ))}
      </RowSection>
    </div>
  );
}

// Başlık ve altında ekranı boydan boya geçen satırlar.
function RowSection({ label, children }: { label: string; children: ReactNode }) {
  return (
    <section>
      <div className="px-margin pb-3">
        <LabelLine heading>{label}</LabelLine>
      </div>
      <ul className="border-y border-divider">{children}</ul>
    </section>
  );
}

// Yılın satırı özetine gider; özeti açılamayan yıl (1900 – 2100 dışı) düz yazılır.
function YearRow({ summary }: { summary: YearSummary }) {
  const { year, places, foods, venues } = summary;
  const name = String(year);
  const meta = text.breakdown({ newProvinces: summary.newProvinces.length, places, foods, venues });
  return isSummaryYear(year) ? (
    <RecordRow to={{ name: 'year', year }} name={name} meta={meta} wrapMeta />
  ) : (
    <PlainRow name={name} meta={meta} />
  );
}

// Liste satırının (RecordRow) bağlantısız eşi.
function PlainRow({ name, meta }: { name: string; meta: string }) {
  return (
    <li className="group px-margin">
      <div className="flex min-h-touch flex-col justify-center border-b border-divider py-3 group-last:border-b-0">
        <span className="font-serif text-item font-semibold text-ink">{name}</span>
        <span className="font-sans text-meta text-ink-muted">{meta}</span>
      </div>
    </li>
  );
}

interface ShareSectionProps<K extends string> {
  label: string;
  shares: readonly Share<K>[];
  nameOf: (key: K) => string;
}

// Pay ve payda çubukları; payı olmayan bölüm (ör. hiç lezzet yokken lezzet türleri) çizilmez.
function ShareSection<K extends string>({ label, shares, nameOf }: ShareSectionProps<K>) {
  return shares.length > 0 ? (
    <section className="px-margin">
      <LabelLine heading>{label}</LabelLine>
      <ul className="mt-2 flex flex-col gap-3">
        {shares.map(({ key, count, total }) => (
          <li key={key}>
            <BarRow
              name={nameOf(key)}
              value={text.share(count, total)}
              spokenSeparator={text.spokenSeparator}
              ratio={count / total}
            />
          </li>
        ))}
      </ul>
    </section>
  ) : null;
}
