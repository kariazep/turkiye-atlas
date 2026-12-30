import { useEffect, useMemo, type ReactNode } from 'react';
import { BackupStatusLine, showsBackupOnTop } from '../components/BackupStatusLine';
import { Chip, ChipGroup } from '../components/Chip';
import { Counter, CounterGrid } from '../components/Counter';
import { EmptyArt } from '../components/EmptyArt';
import { JournalNotice } from '../components/JournalNotice';
import { RecordIcon } from '../components/RecordIcon';
import { RecordRow } from '../components/RecordRow';
import { LabelLine, Screen, ScreenHeader } from '../components/Screen';
import { stopsOf } from '../data/atlas/stops';
import { provinces } from '../data/provinces';
import { journalCounters, journalEntries, wishEntries, type JournalEntry, type WishEntry } from '../lib/journal/derived';
import { isEmptyJournal } from '../lib/journal/model';
import { useJournal, useReadableJournal } from '../lib/journal/react';
import { JOURNAL_LISTS, openList, useJournalView } from '../lib/journalViewState';
import { Link } from '../lib/navigation';
import { routeOf } from '../lib/prefs/prefs';
import { usePrefs } from '../lib/prefs/react';
import { ITINERARY_ROUTE, PROVINCES_ROUTE, SETTINGS_ROUTE, sectionForType, type RecordType } from '../lib/route';
import { KIND_FILTERS, type KindFilter } from '../lib/search';
import { formatDateTr } from '../lib/turkish';
import { useAtlas } from '../lib/useAtlas';
import { useToday } from '../lib/useToday';
import { visitDateText } from '../lib/visitDate';
import { strings } from '../strings';
import { JournalBoxes } from './journal/JournalBoxes';
import { OnThisDay } from './journal/OnThisDay';
import { SetAsideHint } from './journal/SetAsideHint';
import { kindLabel, statusTags, withOwnMeta } from './recordText';

// "Defterim": sayaçlar, kutular (Pasaport, İstatistik, yıl, Geziler, Listelerim), "BUGÜN GEÇMİŞTE", gidilen ve istenen
// kayıtların listeleri. Üst düzey ekran; geri düğmesi yok.
// Açık bölüm ve tür çipi uygulama açıkken bellekte kalır (journalViewState).
// today: saat; yalnızca testler verir.
export function JournalScreen({ today: readToday }: { today?: () => Date }) {
  const { status, journal, notice } = useJournal();
  // Dosya okunamadıysa null: boş görünen defterden sayı ve anı çıkmaz.
  const readable = useReadableJournal();
  const today = useToday(readToday);
  const source = useAtlas();
  const { prefs } = usePrefs();
  const view = useJournalView();
  // Parmak izi bütün defteri dolaşır; yalnızca girdiler değişince hesaplanır.
  const backupOnTop = useMemo(() => showsBackupOnTop(prefs, journal, today), [prefs, journal, today]);
  // Dosya okunamadıysa defter boş görünür; yedekle karşılaştırmak yanlış bilgi verir.
  const backupLine =
    notice === 'load-failed' ? null : <BackupStatusLine prefs={prefs} journal={journal} today={today} withLink />;
  const ready = status === 'ready';
  const visited = ready ? journalEntries(journal, source) : [];
  const wished = ready ? wishEntries(journal, source) : [];
  const counters = journalCounters(journal, source);
  const { section, setSection } = view;
  const list = openList(section, visited.length, wished.length);
  // Kendiliğinden seçilen bölüm, listelenecek kayıt varken ilk gösterimde sabitlenir: istek listesinde "Gittim" denince
  // bölüm değişmesin. Defter boşken sabitlenmez ki sonradan yalnızca istek eklenirse İstediklerim açılsın.
  const hasRecords = visited.length + wished.length > 0;
  useEffect(() => {
    if (hasRecords && section === null) {
      setSection(list);
    }
  }, [hasRecords, section, list, setSection]);
  // İpucu yalnız defterin tümü boşken (gezi, liste, hedef de yokken). Engelleyen ya da ayrılan dosyayı zaten söyleyen
  // bir uyarı varken çizilmez.
  const showsSetAsideHint = isEmptyJournal(journal) && (notice === null || notice === 'from-new' || notice === 'from-previous');
  return (
    <Screen nav="journal">
      <ScreenHeader back={false}>
        {ready ? <LabelLine>{strings.journal.countLabel(visited.length, wished.length)}</LabelLine> : null}
        <h1 className="font-serif text-title font-semibold text-ink">{strings.journal.title}</h1>
      </ScreenHeader>
      {/* Yüklenirken yalnızca başlık: boş defter bir an görünüp kaybolmasın. */}
      {ready ? (
        <>
          {/* Gecikmiş yedek satırı, defter boş değilse en üstte; öteki durumlarda listenin altında. */}
          {backupOnTop ? <div className="px-margin pb-3 empty:hidden">{backupLine}</div> : null}
          {/* Yazı büyütülünce sayaçlar alt satıra geçer; "Lezzet" ve "Mekân" sözcük içinden bölünmez. */}
          <CounterGrid label={strings.journal.countersLabel} className="pb-5">
            <Counter value={counters.places} label={strings.journal.counters.places} />
            <Counter value={counters.foods} label={strings.journal.counters.foods} />
            <Counter value={counters.venues} label={strings.journal.counters.venues} />
            <Counter value={counters.provinces} label={strings.journal.counters.provinces} />
            <Counter value={counters.wishes} label={strings.journal.counters.wishes} />
          </CounterGrid>
          {readable ? <JournalBoxes journal={readable} today={today} /> : null}
          <JournalNotice />
          {showsSetAsideHint ? <SetAsideHint /> : null}
          {readable ? <OnThisDay journal={readable} today={today} /> : null}
          <div className="flex flex-col gap-3 px-margin pb-5">
            <ChipGroup label={strings.journal.listPickerLabel}>
              {JOURNAL_LISTS.map((item) => (
                <Chip key={item} selected={item === list} onClick={() => setSection(item)}>
                  {strings.journal.lists[item]}
                </Chip>
              ))}
            </ChipGroup>
            <ChipGroup label={strings.search.kindLabel}>
              {KIND_FILTERS.map((kind) => (
                <Chip key={kind} selected={kind === view.kind} onClick={() => view.setKind(kind)}>
                  {kindLabel(kind)}
                </Chip>
              ))}
            </ChipGroup>
          </div>
          {list === 'visited' ? (
            <FilteredList items={visited} kind={view.kind} empty={<EmptyJournal />} label={strings.journal.listLabel}>
              {(entry) => <VisitedRow key={entry.key} entry={entry} />}
            </FilteredList>
          ) : (
            <>
              {wished.length > 0 ? <ItineraryLink stops={stopsOf(routeOf(prefs).stops, source).length} /> : null}
              <FilteredList items={wished} kind={view.kind} empty={<EmptyWishes />} label={strings.journal.lists.wished}>
                {(entry) => <WishedRow key={entry.key} entry={entry} />}
              </FilteredList>
            </>
          )}
          {backupOnTop ? null : <div className="px-margin pt-3 empty:hidden">{backupLine}</div>}
          <BackupLink />
        </>
      ) : null}
    </Screen>
  );
}

function provinceName(plate: number): string {
  return provinces.find((province) => province.plate === plate)?.name ?? String(plate);
}

interface FilteredListProps<T> {
  items: T[];
  kind: KindFilter;
  // Bölümde hiç kayıt yokken; yalnızca seçili türde yoksa kısa metin çıkar.
  empty: ReactNode;
  label: string;
  children: (item: T) => ReactNode;
}

function FilteredList<T extends { type: RecordType }>({ items, kind, empty, label, children }: FilteredListProps<T>) {
  if (items.length === 0) {
    return empty;
  }
  const shown = items.filter((item) => kind === 'all' || item.type === kind);
  if (shown.length === 0) {
    return <p className="px-margin pt-2 font-sans text-body text-ink-muted">{strings.journal.emptyKind}</p>;
  }
  return (
    <ul aria-label={label} className="border-t border-divider">
      {shown.map(children)}
    </ul>
  );
}

function VisitedRow({ entry }: { entry: JournalEntry }) {
  return (
    <RecordRow
      to={{ name: 'record', plate: entry.plate, type: entry.type, id: entry.record.id }}
      name={entry.record.name}
      icon={<RecordIcon found={entry} />}
      meta={withOwnMeta(
        entry.record,
        strings.journal.entryMeta(
          provinceName(entry.plate),
          strings.sections[sectionForType(entry.type)],
          visitDateText(entry.latest.date),
          entry.count,
          entry.rating,
        ),
      )}
      tags={statusTags(entry)}
      text={entry.latest.note}
    />
  );
}

function WishedRow({ entry }: { entry: WishEntry }) {
  return (
    <RecordRow
      to={{ name: 'record', plate: entry.plate, type: entry.type, id: entry.record.id }}
      name={entry.record.name}
      icon={<RecordIcon found={entry} />}
      meta={withOwnMeta(
        entry.record,
        strings.journal.wishMeta(
          provinceName(entry.plate),
          strings.sections[sectionForType(entry.type)],
          formatDateTr(entry.wish),
        ),
      )}
      tags={statusTags(entry)}
      markable
    />
  );
}

// İsteklerden kurulan rotaya giden bağlantı: "Rotam (6 durak)".
function ItineraryLink({ stops }: { stops: number }) {
  return (
    <p className="px-margin pb-3">
      <Link
        to={ITINERARY_ROUTE}
        className="inline-flex min-h-touch-min min-w-touch-min items-center font-sans text-body font-semibold text-accent"
      >
        {strings.itinerary.journalLink(stops)}
      </Link>
    </p>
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
      <EmptyArt name="journal" />
      <h2 className="mt-3 font-serif text-item font-semibold text-ink">{strings.journal.emptyTitle}</h2>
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

function EmptyWishes() {
  return (
    <section className="px-margin pt-2">
      <EmptyArt name="wishes" />
      <h2 className="mt-3 font-serif text-item font-semibold text-ink">{strings.journal.wishesEmptyTitle}</h2>
      <p className="mt-2 font-sans text-body text-ink-muted">{strings.journal.wishesEmptyBody}</p>
    </section>
  );
}
