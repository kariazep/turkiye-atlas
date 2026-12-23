import { useCallback, useRef, useState } from 'react';
import { ListForm } from '../../components/ListForm';
import { ListSwatch } from '../../components/ListSwatch';
import { LabelLine } from '../../components/Screen';
import { useCloseGuard } from '../../components/useCloseGuard';
import { listsOfRecord } from '../../lib/journal/lists';
import { entryKey } from '../../lib/journal/model';
import { useEditableJournal, useJournal, useReadableJournal } from '../../lib/journal/react';
import { Link } from '../../lib/navigation';
import { closeOpenOverlay } from '../../lib/overlay';
import type { RecordType } from '../../lib/route';
import { strings } from '../../strings';
import { ListSheet } from './ListSheet';

const text = strings.lists;
const now = () => Date.now();

// Kaydın "LİSTELERİN" bölümü: girdiği listeler ve seçim sayfasını açan düğme. Listeye eklemek kaydın durumunu
// değiştirmez. Aynı anda tek sayfa açık olabilir: "Yeni liste"de seçim sayfası kapanır, form ondan sonra açılır; form
// kaydedilse de vazgeçilse de seçim sayfası geri gelir.
export function ListsSection({ type, id }: { type: RecordType; id: string }) {
  const journal = useReadableJournal();
  const { createList } = useJournal();
  const editable = useEditableJournal();
  const [open, setOpen] = useState<'lists' | 'form' | null>(null);
  const opensForm = useRef(false);
  const { start: onClosing } = useCloseGuard(now);
  const onSheetClosed = useCallback(() => {
    setOpen(opensForm.current ? 'form' : null);
    opensForm.current = false;
  }, []);
  const onFormClosed = useCallback(() => setOpen('lists'), []);

  const key = entryKey(type, id);
  const lists = journal ? listsOfRecord(journal, key) : [];
  if (!journal || (lists.length === 0 && !editable)) {
    return null;
  }
  return (
    <section className="flex flex-col gap-2 border-t border-divider pt-5">
      <LabelLine heading>{text.sectionLabel}</LabelLine>
      {lists.length > 0 ? (
        <ul aria-label={text.sheetTitle} className="flex flex-wrap gap-x-margin">
          {lists.map(({ id: listId, name, color }) => (
            <li key={listId} className="max-w-full">
              <Link
                to={{ name: 'list', id: listId }}
                className="flex min-h-touch-min min-w-touch-min items-center gap-2 font-sans text-body text-ink active:bg-paper-alt"
              >
                <ListSwatch color={color} />
                <span className="min-w-0 wrap-anywhere">{name}</span>
              </Link>
            </li>
          ))}
        </ul>
      ) : null}
      {editable ? (
        <button
          type="button"
          aria-haspopup="dialog"
          onClick={() => setOpen('lists')}
          className="flex min-h-touch w-full items-center justify-center rounded-full border border-accent bg-transparent px-margin py-2 font-sans text-body font-semibold text-accent active:bg-paper-alt"
        >
          {lists.length > 0 ? text.editLists : text.addToList}
        </button>
      ) : null}
      {open === 'lists' ? (
        <ListSheet
          recordKey={key}
          onCreate={() => {
            opensForm.current = true;
            closeOpenOverlay();
          }}
          onClosing={onClosing}
          onClosed={onSheetClosed}
        />
      ) : null}
      {open === 'form' ? (
        <ListForm onSave={(info) => createList({ ...info, items: [key] })} onClosing={onClosing} onClosed={onFormClosed} />
      ) : null}
    </section>
  );
}
