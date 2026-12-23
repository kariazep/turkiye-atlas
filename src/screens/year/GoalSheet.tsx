// Hedef sayfası: yıl özetinin altından açılır. Her dokunuş deftere hemen yazılır; klavye açılmaz.
import { BottomSheet } from '../../components/BottomSheet';
import { GOAL_KINDS, goalOf, type GoalKind } from '../../lib/journal/model';
import { useJournal } from '../../lib/journal/react';
import { strings } from '../../strings';
import { stepGoal } from './goalSteps';

const text = strings.goal;

interface GoalSheetProps {
  year: number;
  // Kapatma istendi; "close" olayı ve onClosed bundan sonra gelir.
  onClosing: () => void;
  onClosed: () => void;
}

export function GoalSheet({ year, onClosing, onClosed }: GoalSheetProps) {
  const { journal, setGoal } = useJournal();
  const goal = goalOf(journal, year);
  return (
    <BottomSheet title={text.sheet.title(year)} closeText={text.sheet.close} onClosing={onClosing} onClosed={onClosed}>
      <ul className="flex flex-col gap-3">
        {GOAL_KINDS.map((kind) => (
          <GoalRow key={kind} kind={kind} value={goal?.[kind] ?? null} onChange={(value) => setGoal(year, kind, value)} />
        ))}
      </ul>
    </BottomSheet>
  );
}

interface GoalRowProps {
  kind: GoalKind;
  // null: hedef yok.
  value: number | null;
  onChange: (value: number | null) => void;
}

function GoalRow({ kind, value, onChange }: GoalRowProps) {
  const less = stepGoal(kind, value, -1);
  const more = stepGoal(kind, value, 1);
  return (
    <li className="flex flex-wrap items-center justify-between gap-x-inline gap-y-1 font-sans text-body text-ink">
      <span className="min-w-0">{text.names[kind]}</span>
      <span className="flex items-center gap-1">
        <StepButton label={text.sheet.decrease(kind)} sign="−" atLimit={less === value} onStep={() => onChange(less)} />
        {/* Değişen değer buradan bir kez okunur. En az genişlik: basamak sayısı değişince düğme parmağın altından kaymasın. */}
        <span aria-live="polite" className="min-w-14 text-center font-semibold tabular-nums">
          {value ?? text.sheet.none}
        </span>
        <StepButton label={text.sheet.increase(kind)} sign="+" atLimit={more === value} onStep={() => onChange(more)} />
      </span>
    </li>
  );
}

interface StepButtonProps {
  label: string;
  sign: '−' | '+';
  atLimit: boolean;
  onStep: () => void;
}

// Uçta pasiftir ama disabled yazılmaz: disabled öğe, üstündeki odağı düşürürdü. Uçta onStep defteri değiştirmez.
function StepButton({ label, sign, atLimit, onStep }: StepButtonProps) {
  return (
    <button
      type="button"
      aria-label={label}
      aria-disabled={atLimit || undefined}
      onClick={onStep}
      className={`flex size-touch items-center justify-center rounded-full border border-ink text-ink ${atLimit ? 'opacity-50' : 'active:bg-paper'}`}
    >
      <svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
        <path d={sign === '+' ? 'M6 12h12M12 6v12' : 'M6 12h12'} />
      </svg>
    </button>
  );
}
