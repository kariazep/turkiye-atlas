import { useId, useMemo, useState, type ReactNode } from 'react';
import { AddOwnLink } from '../components/AddOwnLink';
import { Chip, ChipGroup } from '../components/Chip';
import type { FormResult } from '../components/FormSheet';
import { JournalNotice } from '../components/JournalNotice';
import { ListForm } from '../components/ListForm';
import { ListSwatch } from '../components/ListSwatch';
import { RecordIcon } from '../components/RecordIcon';
import { RecordRow } from '../components/RecordRow';
import { LabelLine, Screen, ScreenHeader } from '../components/Screen';
import { useAppCloseGuard } from '../components/useCloseGuard';
import { useLostFocusRescue } from '../components/useLostFocusRescue';
import { provinces } from '../data/provinces';
import { listSetId } from '../lib/export/setIds';
import { AGAIN_LIST, OWN_PLACES_LIST, groupList, listRecords, ownList, summarizeList, type ListRecord } from '../lib/journal/lists';
import { visitCount, type Journal, type ListColor } from '../lib/journal/model';
import { listScope, rankingOf } from '../lib/journal/rankedScopes';
import { useEditableJournal, useJournal, useReadableJournal } from '../lib/journal/react';
import { useJournalView } from '../lib/journalViewState';
import { Link, useNavigation } from '../lib/navigation';
import { LISTS_ROUTE } from '../lib/route';
import { KIND_FILTERS } from '../lib/search';
import { toUpperTr } from '../lib/turkish';
import { useAtlas } from '../lib/useAtlas';
import { strings } from '../strings';
import { PointsLink } from './export/PointsLink';
import { foodListMeta, kindLabel, placeMeta, statusTags, venueListMeta, withOwnMeta, withVisitsMeta } from './recordText';

const text = strings.lists;
const HEADER_ACTION = 'min-h-touch-min min-w-touch-min font-sans text-body font-semibold text-accent';

// Kimlik → hazır listenin adı, boşken metni ve sonundaki bağlantı.
const READY_LISTS: Readonly<Record<string, Pick<ListPageProps, 'name' | 'empty' | 'footer'>>> = {
  [AGAIN_LIST]: { name: text.again, empty: text.againEmpty },
  [OWN_PLACES_LIST]: { name: text.ownPlaces, empty: text.ownPlacesEmpty, footer: <AddOwnLink text={strings.ownPlace.add} prefill={{}} /> },
};

// Liste sayfası: kendi listen ya da hazır listelerden biri ("Tekrar giderim", "Kendi yerlerin"). Kimlik değişince ekran yeniden kurulur (App, key).
export function ListScreen({ id }: { id: string }) {
  const journal = useReadableJournal();
  const { updateList, deleteList } = useJournal();
  const editable = useEditableJournal();
  const { backTo } = useNavigation();
  const [formOpen, setFormOpen] = useState(false);
  // Liste silindi, Listelerim açılıyor (geri gidiş eşzamansızdır): arada "bulunamadı" görünmesin.
  const [leaving, setLeaving] = useState(false);
  const onFormClosing = useAppCloseGuard();
  const own = journal ? ownList(journal, id) : undefined;

  const onFormClosed = (result: FormResult) => {
    setFormOpen(false);
    if (result === 'deleted') {
      setLeaving(true);
      deleteList(id);
      backTo(LISTS_ROUTE);
    }
  };

  const ready = Object.hasOwn(READY_LISTS, id) ? READY_LISTS[id] : undefined;
  if (ready) {
    return journal ? (
      <ListPage journal={journal} id={id} color={null} {...ready} />
    ) : (
      <Untitled title={ready.name}>
        <JournalNotice />
      </Untitled>
    );
  }
  if (!journal || leaving) {
    return (
      <Untitled title={text.unnamed}>
        <JournalNotice />
      </Untitled>
    );
  }
  if (!own) {
    return <MissingList />;
  }
  return (
    <>
      <ListPage
        journal={journal}
        id={id}
        name={own.name}
        color={own.color}
        empty={editable ? text.ownEmpty : text.ownEmptyReadOnly}
        onEdit={editable ? () => setFormOpen(true) : undefined}
      />
      {formOpen ? (
        <ListForm list={own} onSave={(info) => updateList(id, info)} onClosing={onFormClosing} onClosed={onFormClosed} />
      ) : null}
    </>
  );
}

// Kimliği bilinmeyen ya da silinmiş liste (sıralaması da).
export function MissingList() {
  return (
    <Untitled title={text.unnamed}>
      <div className="px-margin">
        <p className="font-sans text-body text-ink-muted">{text.notFound}</p>
        <Link to={LISTS_ROUTE} className="mt-2 inline-flex min-h-touch items-center font-sans text-body font-semibold text-accent">
          {text.openLists}
        </Link>
      </div>
    </Untitled>
  );
}

// Listenin (ya da sıralamanın) kendisi gösterilemezken: yalnızca başlık ve altındaki açıklama.
export function Untitled({ title, children }: { title: string; children: ReactNode }) {
  return (
    <Screen nav="journal">
      <ScreenHeader>
        <h1 className="font-serif text-heading font-semibold text-ink">{title}</h1>
      </ScreenHeader>
      {children}
    </Screen>
  );
}

interface ListPageProps {
  journal: Journal;
  id: string;
  name: string;
  // null: hazır liste.
  color: ListColor | null;
  empty: string;
  // Verilmezse "Düzenle" çizilmez.
  onEdit?: () => void;
  // Kayıtların (ya da boş liste metninin) altında.
  footer?: ReactNode;
}

function ListPage({ journal, id, name, color, empty, onEdit, footer }: ListPageProps) {
  const editable = useEditableJournal();
  const { listKind, setListKind } = useJournalView();
  const source = useAtlas();
  const records = useMemo(() => listRecords(journal, id, source) ?? [], [journal, id, source]);
  const { count, visited, mixed } = useMemo(() => summarizeList(journal, records), [journal, records]);
  // Çipler yokken eski seçim listeyi süzmesin.
  const kind = mixed && listKind?.id === id ? listKind.kind : 'all';
  const groups = useMemo(() => groupList(records, kind), [records, kind]);
  useLostFocusRescue(journal);
  return (
    <Screen nav="journal">
      <ScreenHeader>
        {count > 0 ? <LabelLine>{text.recordsLabel(count, visited)}</LabelLine> : null}
        <h1 className="flex items-start gap-inline font-serif text-heading font-semibold text-ink">
          {/* Kutu adın bir satırı kadar yüksektir; ad alt satıra geçse de kare ilk satırın ortasında kalır. */}
          <span className="flex h-(--text-heading--line-height) shrink-0 items-center">
            <ListSwatch color={color} />
          </span>
          <span className="min-w-0 wrap-anywhere">{name}</span>
        </h1>
        <div className="flex flex-wrap items-center gap-x-6 empty:hidden">
          {onEdit ? (
            <button type="button" aria-haspopup="dialog" onClick={onEdit} className={HEADER_ACTION}>
              {text.edit}
            </button>
          ) : null}
          {color !== null && count > 0 ? <RankAction journal={journal} id={id} /> : null}
        </div>
      </ScreenHeader>
      {/* Değiştiren düğmeler yoksa nedeni yazar. */}
      {editable ? null : <JournalNotice />}
      {count === 0 ? <p className="px-margin pb-margin font-sans text-body text-ink-muted">{empty}</p> : null}
      {mixed ? (
        <div className="px-margin pb-5">
          <ChipGroup label={strings.search.kindLabel}>
            {KIND_FILTERS.map((item) => (
              <Chip key={item} selected={item === kind} onClick={() => setListKind(id, item)}>
                {kindLabel(item)}
              </Chip>
            ))}
          </ChipGroup>
        </div>
      ) : null}
      {count > 0 && groups.length === 0 ? (
        <p className="px-margin font-sans text-body text-ink-muted">{strings.journal.emptyKind}</p>
      ) : null}
      {groups.map(({ plate, records: shown }) => {
        const { name: provinceName } = provinces[plate - 1];
        return (
          <section key={plate} className="pb-5">
            <div className="px-margin pb-2">
              <LabelLine heading>{toUpperTr(provinceName)}</LabelLine>
            </div>
            <ul aria-label={provinceName} className="border-y border-divider">
              {shown.map((entry) => (
                <ListedRow key={entry.key} journal={journal} entry={entry} />
              ))}
            </ul>
          </section>
        );
      })}
      {/* Tür seçiliyken de bütün listenin noktalarıdır. */}
      {records.some(({ type }) => type !== 'lezzet') ? (
        <div className="px-margin pb-margin">
          <PointsLink set={listSetId(id)} />
        </div>
      ) : null}
      {footer}
    </Screen>
  );
}

// "Sırala": listenin sıralamasını açar. Sıralanamıyorsa ve gösterilecek sırası da yoksa pasiftir, nedeni yanında yazar;
// kaydetme kapalıyken yalnızca var olan sıra açılabilir.
function RankAction({ journal, id }: { journal: Journal; id: string }) {
  const source = useAtlas();
  const editable = useEditableJournal();
  const noteId = useId();
  const { ranked, obstacle } = useMemo(() => rankingOf(journal, listScope(id), source), [journal, id, source]);
  if (ranked.length > 0 || (editable && obstacle === null)) {
    return (
      <Link to={{ name: 'listRanking', id }} className={`${HEADER_ACTION} inline-flex items-center`}>
        {strings.ranking.open}
      </Link>
    );
  }
  return editable && obstacle ? (
    <>
      <button type="button" disabled aria-describedby={noteId} className={`${HEADER_ACTION} disabled:opacity-50`}>
        {strings.ranking.open}
      </button>
      <p id={noteId} className="font-sans text-meta text-ink-muted">
        {strings.ranking.obstacles[obstacle]}
      </p>
    </>
  ) : null;
}

// "Kale · Merkez · 2 kez".
function rowMeta(entry: ListRecord): string {
  switch (entry.type) {
    case 'yer':
      return placeMeta(entry.record);
    case 'lezzet':
      return foodListMeta(entry.record);
    case 'mekan':
      return venueListMeta(entry.record, []);
  }
}

function ListedRow({ journal, entry }: { journal: Journal; entry: ListRecord }) {
  const { type, plate, record } = entry;
  return (
    <RecordRow
      to={{ name: 'record', plate, type, id: record.id }}
      name={record.name}
      icon={<RecordIcon found={entry} kindInText />}
      meta={withOwnMeta(record, withVisitsMeta(visitCount(journal, type, record.id), rowMeta(entry)))}
      tags={statusTags(entry)}
      markable
      wrapMeta
    />
  );
}
