import { useCallback, useMemo, useState } from 'react';
import { JournalNotice } from '../components/JournalNotice';
import { ListForm } from '../components/ListForm';
import { ListSwatch } from '../components/ListSwatch';
import { RecordRow } from '../components/RecordRow';
import { LabelLine, Screen, ScreenHeader } from '../components/Screen';
import { useCloseGuard } from '../components/useCloseGuard';
import { provinces } from '../data/provinces';
import { AGAIN_LIST, listRecords, ownLists, summarizeList, type ListSummary } from '../lib/journal/lists';
import { MAX_LISTS, type Journal } from '../lib/journal/model';
import { useEditableJournal, useJournal, useReadableJournal } from '../lib/journal/react';
import { strings } from '../strings';

const text = strings.lists;
const now = () => Date.now();

// "Listelerim": kendi listelerin, "Yeni liste" ve hazır listeler.
export function ListsScreen() {
  const journal = useReadableJournal();
  const { createList } = useJournal();
  const editable = useEditableJournal();
  const lists = useMemo(() => (journal ? ownLists(journal) : []), [journal]);
  const [formOpen, setFormOpen] = useState(false);
  const { start: onFormClosing } = useCloseGuard(now);
  const onFormClosed = useCallback(() => setFormOpen(false), []);
  return (
    <Screen nav="journal">
      <ScreenHeader>
        {lists.length > 0 ? <LabelLine>{text.countLabel(lists.length)}</LabelLine> : null}
        <h1 className="font-serif text-title font-semibold text-ink">{text.title}</h1>
      </ScreenHeader>
      {/* Değiştiren düğmeler yoksa nedeni yazar. */}
      {editable ? null : <JournalNotice />}
      {journal ? (
        <>
          {lists.length > 0 ? (
            <ul aria-label={text.title} className="border-y border-divider">
              {lists.map(({ id, name, color }) => (
                <RecordRow
                  key={id}
                  to={{ name: 'list', id }}
                  name={name}
                  icon={<ListSwatch color={color} />}
                  meta={ownMeta(summaryOf(journal, id))}
                  arrow
                  wrapMeta
                />
              ))}
            </ul>
          ) : (
            <p className="px-margin font-sans text-body text-ink-muted">{editable ? text.empty : text.emptyReadOnly}</p>
          )}
          {editable ? (
            <div className="px-margin pt-4">
              {lists.length >= MAX_LISTS ? (
                <p className="font-sans text-body text-ink-muted">{text.limit(MAX_LISTS)}</p>
              ) : (
                <button
                  type="button"
                  aria-haspopup="dialog"
                  onClick={() => setFormOpen(true)}
                  className="flex min-h-touch w-full items-center justify-center rounded-full bg-accent px-margin py-2 font-sans text-body font-semibold text-on-accent"
                >
                  {text.create}
                </button>
              )}
            </div>
          ) : null}
          <section className="pt-6 pb-margin">
            <div className="px-margin pb-3">
              <LabelLine heading>{text.readyLabel}</LabelLine>
            </div>
            <ul aria-label={text.readyListLabel} className="border-y border-divider">
              <RecordRow
                to={{ name: 'list', id: AGAIN_LIST }}
                name={text.again}
                icon={<ListSwatch color={null} />}
                meta={againMeta(summaryOf(journal, AGAIN_LIST))}
                arrow
                wrapMeta
              />
            </ul>
          </section>
        </>
      ) : null}
      {formOpen ? <ListForm onSave={createList} onClosing={onFormClosing} onClosed={onFormClosed} /> : null}
    </Screen>
  );
}

const summaryOf = (journal: Journal, id: string) => summarizeList(journal, listRecords(journal, id) ?? []);

function ownMeta({ count, plates }: ListSummary): string {
  return count === 0 ? text.noRecords : text.summary(count, plates.length, provinces[plates[0] - 1].name);
}

const againMeta = ({ count }: ListSummary) => (count === 0 ? text.noRecords : text.againSummary(count));
