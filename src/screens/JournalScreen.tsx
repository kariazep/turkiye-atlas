import { RecordRow } from '../components/RecordRow';
import { LabelLine, Screen, ScreenHeader } from '../components/Screen';
import { provinces } from '../data/provinces';
import { journalCounters, journalEntries, type JournalEntry } from '../lib/journal/derived';
import { useJournal } from '../lib/journal/react';
import { Link } from '../lib/navigation';
import { PROVINCES_ROUTE, SETTINGS_ROUTE, sectionForType } from '../lib/route';
import { formatDateTr } from '../lib/turkish';
import { strings } from '../strings';

// "Defterim": işaretlenen kayıtlar ve sayaçlar. Üst düzey ekran; geri düğmesi yok.
export function JournalScreen() {
  const { status, journal, notice } = useJournal();
  const ready = status === 'ready';
  const entries = ready ? journalEntries(journal) : [];
  const counters = journalCounters(journal);
  return (
    <Screen nav="journal">
      <ScreenHeader back={false}>
        {ready ? <LabelLine>{strings.journal.countLabel(entries.length)}</LabelLine> : null}
        <h1 className="font-serif text-title font-semibold text-ink">{strings.journal.title}</h1>
      </ScreenHeader>
      {/* Yüklenirken yalnızca başlık: boş defter bir an görünüp kaybolmasın. */}
      {ready ? (
        <>
          <dl aria-label={strings.journal.countersLabel} className="grid grid-cols-4 gap-inline px-margin pb-5">
            <Counter value={counters.places} label={strings.journal.counters.places} />
            <Counter value={counters.foods} label={strings.journal.counters.foods} />
            <Counter value={counters.venues} label={strings.journal.counters.venues} />
            <Counter value={counters.provinces} label={strings.journal.counters.provinces} />
          </dl>
          {notice ? (
            <p className="mx-margin mb-5 border border-divider p-3 font-sans text-body text-ink">
              {strings.journal.notices[notice]}
            </p>
          ) : null}
          {entries.length === 0 ? <EmptyJournal /> : <EntryList entries={entries} />}
          <BackupLink />
        </>
      ) : null}
    </Screen>
  );
}

function Counter({ value, label }: { value: number; label: string }) {
  return (
    <div className="flex flex-col">
      <dt className="order-2 font-sans text-meta text-ink-muted">{label}</dt>
      <dd className="order-1 font-serif text-item font-semibold tabular-nums text-ink">{value}</dd>
    </div>
  );
}

function provinceName(plate: number): string {
  return provinces.find((province) => province.plate === plate)?.name ?? String(plate);
}

function EntryList({ entries }: { entries: JournalEntry[] }) {
  return (
    <ul aria-label={strings.journal.listLabel} className="border-t border-divider">
      {entries.map((entry) => (
        <RecordRow
          key={entry.key}
          to={{ name: 'record', plate: entry.plate, type: entry.type, id: entry.record.id }}
          name={entry.record.name}
          meta={strings.journal.entryMeta(
            provinceName(entry.plate),
            strings.sections[sectionForType(entry.type)],
            formatDateTr(entry.latest.date),
          )}
          text={entry.latest.note ?? ''}
        />
      ))}
    </ul>
  );
}

// Listenin (ya da boş defter metninin) altında Ayarlar'a giden küçük bağlantı.
function BackupLink() {
  return (
    <p className="px-margin pt-3 pb-margin">
      <Link
        to={SETTINGS_ROUTE}
        className="inline-flex min-h-touch-min items-center font-sans text-meta font-medium text-ink-muted underline"
      >
        {strings.journal.backupLink}
      </Link>
    </p>
  );
}

function EmptyJournal() {
  return (
    <section className="px-margin pt-2">
      <h2 className="font-serif text-item font-semibold text-ink">{strings.journal.emptyTitle}</h2>
      <p className="mt-2 font-sans text-body text-ink-muted">{strings.journal.emptyBody}</p>
      <Link
        to={PROVINCES_ROUTE}
        className="mt-2 inline-flex min-h-touch items-center font-sans text-body font-semibold text-accent"
      >
        {strings.journal.goToProvinces}
      </Link>
    </section>
  );
}
