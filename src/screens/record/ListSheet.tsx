// Kaydın listelerini seçme sayfası: her liste açılıp kapanan bir satırdır, dokununca uygulanır.
import { useId } from 'react';
import { BottomSheet } from '../../components/BottomSheet';
import { CheckMark } from '../../components/CheckMark';
import { ListSwatch } from '../../components/ListSwatch';
import { ownLists, type OwnList } from '../../lib/journal/lists';
import { MAX_LISTS, MAX_LIST_ITEMS } from '../../lib/journal/model';
import { useJournal } from '../../lib/journal/react';
import { strings } from '../../strings';

const text = strings.lists;
const NOTE = 'font-sans text-meta text-ink-muted';

interface ListSheetProps {
  // Kaydın defterdeki anahtarı.
  recordKey: string;
  // "Yeni liste".
  onCreate: () => void;
  // Kapatma istendi; "close" olayı ve onClosed bundan sonra gelir.
  onClosing: () => void;
  onClosed: () => void;
}

export function ListSheet({ recordKey, onCreate, onClosing, onClosed }: ListSheetProps) {
  const { journal, setListItem } = useJournal();
  const lists = ownLists(journal);
  return (
    <BottomSheet title={text.sheetTitle} closeText={text.close} onClosing={onClosing} onClosed={onClosed}>
      <div className="flex flex-col gap-2">
        {lists.length > 0 ? (
          <ul>
            {lists.map((list) => {
              const added = list.items?.includes(recordKey) === true;
              return <ListChoice key={list.id} list={list} added={added} onToggle={() => setListItem(list.id, recordKey, !added)} />;
            })}
          </ul>
        ) : null}
        {lists.length >= MAX_LISTS ? (
          <p className={NOTE}>{text.limit(MAX_LISTS)}</p>
        ) : (
          <button
            type="button"
            aria-haspopup="dialog"
            onClick={onCreate}
            className="min-h-touch self-start font-sans text-body font-semibold text-accent"
          >
            {text.create}
          </button>
        )}
      </div>
    </BottomSheet>
  );
}

function ListChoice({ list: { name, color, items = [] }, added, onToggle }: { list: OwnList; added: boolean; onToggle: () => void }) {
  const noteId = useId();
  const isFull = !added && items.length >= MAX_LIST_ITEMS;
  return (
    <li className="border-b border-divider">
      <button
        type="button"
        aria-pressed={added}
        aria-describedby={isFull ? noteId : undefined}
        disabled={isFull}
        onClick={onToggle}
        className="flex min-h-touch w-full items-center gap-inline py-2 text-left font-sans text-body text-ink active:bg-paper disabled:opacity-50"
      >
        <ListSwatch color={color} />
        <span className={`min-w-0 flex-1 wrap-anywhere ${added ? 'font-semibold' : ''}`}>{name}</span>
        {added ? <CheckMark className="shrink-0 text-accent" size={20} /> : null}
      </button>
      {isFull ? (
        <p id={noteId} className={`${NOTE} pb-2`}>
          {text.full(MAX_LIST_ITEMS)}
        </p>
      ) : null}
    </li>
  );
}
