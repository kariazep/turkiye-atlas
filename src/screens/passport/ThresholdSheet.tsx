// Damga eşiği sayfası: Pasaport'un altından açılır. Seçim dokunulduğu an deftere yazılır; arkadaki sayılar değişir.
import { BottomSheet } from '../../components/BottomSheet';
import { Chip, ChipGroup } from '../../components/Chip';
import { LabelLine } from '../../components/Screen';
import { STAMP_FOOD_OPTIONS, STAMP_PLACE_OPTIONS, stampThresholdOf } from '../../lib/journal/model';
import { useJournal } from '../../lib/journal/react';
import { strings } from '../../strings';

const text = strings.passport.sheet;

interface ThresholdSheetProps {
  // Kapatma istendi; "close" olayı ve onClosed bundan sonra gelir.
  onClosing: () => void;
  onClosed: () => void;
}

export function ThresholdSheet({ onClosing, onClosed }: ThresholdSheetProps) {
  const { journal, setStampThreshold } = useJournal();
  const threshold = stampThresholdOf(journal);
  return (
    <BottomSheet title={text.title} closeText={text.close} onClosing={onClosing} onClosed={onClosed}>
      <NumberChips
        label={text.placesLabel}
        options={STAMP_PLACE_OPTIONS}
        value={threshold.places}
        onSelect={(places) => setStampThreshold({ ...threshold, places })}
      />
      <NumberChips
        label={text.foodsLabel}
        options={STAMP_FOOD_OPTIONS}
        value={threshold.foods}
        onSelect={(foods) => setStampThreshold({ ...threshold, foods })}
      />
      <div className="flex flex-col gap-2 font-sans text-body text-ink-muted">
        <p>{text.fewRecords}</p>
        <p>{text.effect}</p>
      </div>
    </BottomSheet>
  );
}

interface NumberChipsProps<T extends number> {
  label: string;
  options: readonly T[];
  value: T;
  onSelect: (option: T) => void;
}

// Tek seçimli sayı grubu. Tek haneli çip kendi başına 44 pikseli bulmaz; en az genişliği verilir.
function NumberChips<T extends number>({ label, options, value, onSelect }: NumberChipsProps<T>) {
  return (
    <div className="flex flex-col gap-2">
      <LabelLine>{label}</LabelLine>
      <ChipGroup label={label}>
        {options.map((option) => (
          <Chip
            key={option}
            surface="paper-alt"
            selected={option === value}
            onClick={() => onSelect(option)}
            className="min-w-touch-min justify-center"
          >
            {option}
          </Chip>
        ))}
      </ChipGroup>
    </div>
  );
}
