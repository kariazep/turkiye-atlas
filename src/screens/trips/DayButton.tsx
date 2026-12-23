import type { CalendarDay, MonthId } from '../../lib/journal/tripCalendar';
import { strings } from '../../strings';

const text = strings.trips.calendar;

interface DayButtonProps {
  month: MonthId;
  day: CalendarDay;
  isToday: boolean;
  selected: boolean;
  // Ayın 1'inin sütunu (1: pazartesi); öteki günler onu izler.
  column?: number;
  onPress: () => void;
}

// Takvimin günü. Dört hâl biçimle de ayrılır ve bir arada olabilir: dolu gün daire, seçili gün daireden ayrı halka,
// gezi günü hücre boyunca alt çizgi (komşu günlerinkiyle birleşir), bugün kalın sayı. Halkanın ve çizginin yeri
// yokken de ayrılıdır: sayılar kaymaz.
export function DayButton({ month: { year, month }, day, isToday, selected, column, onPress }: DayButtonProps) {
  return (
    <button
      type="button"
      aria-label={text.daySpoken(day.day, month, year, day.records, day.tripNames)}
      aria-pressed={selected}
      aria-current={isToday ? 'date' : undefined}
      onClick={onPress}
      style={column === undefined ? undefined : { gridColumnStart: column }}
      className={`flex min-h-touch w-full items-center justify-center border-b-4 active:bg-paper-alt ${day.inTrip ? 'border-ink' : 'border-transparent'}`}
    >
      <span className={`rounded-full border-2 p-pin-ring ${selected ? 'border-accent' : 'border-transparent'}`}>
        <span
          className={`flex min-h-8 min-w-8 items-center justify-center rounded-full font-sans text-body tabular-nums ${
            day.records > 0 ? 'bg-accent text-on-accent' : 'text-ink'
          } ${isToday ? 'font-bold' : 'font-normal'}`}
        >
          {day.day}
        </span>
      </span>
    </button>
  );
}
