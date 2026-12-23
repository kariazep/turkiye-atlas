// "Yeni sıralama": sıralanacak türü ya da listeyi seçtiren sayfa. Seçilince sayfa kapanır, sonra sıralama açılır.
import { useId } from 'react';
import { BottomSheet } from '../../components/BottomSheet';
import { ListSwatch } from '../../components/ListSwatch';
import type { RankingChoices, RankingObstacle } from '../../lib/journal/rankedScopes';
import type { ListColor } from '../../lib/journal/model';
import type { Route } from '../../lib/route';
import { strings } from '../../strings';
import { rankingTitle } from '../recordText';

const text = strings.ranking;
const NOTE = 'font-sans text-meta text-ink-muted';

interface RankingSheetProps {
  choices: RankingChoices;
  onPick: (route: Route) => void;
  // Kapatma istendi; "close" olayı ve onClosed bundan sonra gelir.
  onClosing: () => void;
  onClosed: () => void;
}

export function RankingSheet({ choices: { kinds, lists }, onPick, onClosing, onClosed }: RankingSheetProps) {
  return (
    <BottomSheet title={text.create} closeText={text.close} onClosing={onClosing} onClosed={onClosed}>
      <div className="flex flex-col gap-2">
        {kinds.length > 0 ? (
          <ul aria-label={text.kindsLabel}>
            {kinds.map(({ kind, count }) => (
              <Choice
                key={`${kind.kind}/${kind.sub}`}
                name={rankingTitle(kind)}
                count={count}
                onPick={() => onPick({ name: 'ranking', ...kind })}
              />
            ))}
          </ul>
        ) : null}
        {/* Tek kaydı olan türün neden listede olmadığını da söyler. */}
        <p className={NOTE}>{text.obstacles.few}</p>
      </div>
      {lists.length > 0 ? (
        <ul aria-label={strings.lists.sheetTitle}>
          {lists.map(({ list: { id, name, color }, count, obstacle }) => (
            <Choice
              key={id}
              name={name}
              color={color}
              count={count}
              obstacle={obstacle}
              onPick={() => onPick({ name: 'listRanking', id })}
            />
          ))}
        </ul>
      ) : null}
    </BottomSheet>
  );
}

interface ChoiceProps {
  name: string;
  count: number;
  color?: ListColor;
  obstacle?: RankingObstacle | null;
  onPick: () => void;
}

function Choice({ name, count, color, obstacle = null, onPick }: ChoiceProps) {
  const noteId = useId();
  return (
    <li className="border-b border-divider">
      <button
        type="button"
        aria-describedby={obstacle ? noteId : undefined}
        disabled={obstacle !== null}
        onClick={onPick}
        className="flex min-h-touch w-full items-center gap-inline py-2 text-left font-sans text-body text-ink active:bg-paper disabled:opacity-50"
      >
        {color ? <ListSwatch color={color} /> : null}
        <span className="min-w-0 flex-1 wrap-anywhere">{name}</span>
        <span className="shrink-0 text-ink-muted tabular-nums">{text.recordCount(count)}</span>
      </button>
      {obstacle ? (
        <p id={noteId} className={`${NOTE} pb-2`}>
          {text.obstacles[obstacle]}
        </p>
      ) : null}
    </li>
  );
}
