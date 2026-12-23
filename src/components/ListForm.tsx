// Liste formu: ad ve renk. Yeni liste Listelerim'den ve kayıt sayfasından, düzenleme liste sayfasından açılır.
import { useId, useState } from 'react';
import { hasRanking, isListNameTaken, nextListColor, type OwnList } from '../lib/journal/lists';
import { LIST_COLORS, MAX_LIST_NAME_LENGTH, type ListColor, type ListInfo } from '../lib/journal/model';
import { useJournal } from '../lib/journal/react';
import { strings } from '../strings';
import { CheckMark } from './CheckMark';
import { FIELD_LABEL } from './fieldClasses';
import { FormField } from './FormField';
import { FormSheet, type FormResult } from './FormSheet';
import { ListSwatch } from './ListSwatch';

const text = strings.lists;

interface ListFormProps {
  // Düzenlenen liste; yoksa yeni listedir ve silme bölümü çizilmez.
  list?: OwnList;
  onSave: (info: ListInfo) => void;
  // FormSheet'teki gibi; silmeyi çağıran, 'deleted' gelince yapar.
  onClosing: () => void;
  onClosed: (result: FormResult) => void;
}

export function ListForm({ list, onSave, onClosing, onClosed }: ListFormProps) {
  const { journal } = useJournal();
  const [initial] = useState<ListInfo>(() => ({ name: list?.name ?? '', color: list?.color ?? nextListColor(journal) }));
  const [name, setName] = useState(initial.name);
  const [color, setColor] = useState(initial.color);
  const [nameTouched, setNameTouched] = useState(false);
  const problemId = useId();
  const isBlank = name.trim() === '';
  const isTaken = !isBlank && isListNameTaken(journal, name, list?.id);
  // Hiç dokunulmamış boş form uyarıyla açılmaz.
  const isMissing = isBlank && (nameTouched || color !== initial.color);
  const problem = isTaken ? text.form.nameTaken : isMissing ? text.form.nameMissing : undefined;
  return (
    <FormSheet
      title={list ? text.form.editTitle : text.create}
      isDirty={name !== initial.name || color !== initial.color}
      canSave={!isBlank && !isTaken}
      onSave={() => onSave({ name, color })}
      deletion={
        list && {
          label: text.form.delete,
          warning: hasRanking(journal, list.id) ? text.form.deleteRankedWarning : text.form.deleteWarning,
        }
      }
      onClosing={onClosing}
      onClosed={onClosed}
    >
      <div className="flex flex-col gap-1">
        <FormField
          label={text.form.name}
          value={name}
          maxLength={MAX_LIST_NAME_LENGTH}
          onChange={(value) => {
            setNameTouched(true);
            setName(value);
          }}
          invalid={problem !== undefined}
          describedBy={problem && problemId}
        />
        <div aria-live="polite">
          {problem ? (
            <p id={problemId} className="font-sans text-meta text-ink">
              {problem}
            </p>
          ) : null}
        </div>
      </div>
      <ColorPicker value={color} onChange={setColor} />
    </FormSheet>
  );
}

// Altı renk: tarayıcının kendi radyo düğmeleri görünmeden kareyi ve adı kaplar; ok tuşları, odak çerçevesi ve ekran
// okuyucu onlardan gelir. Seçili renk onay işaretiyle ve kalın adla da ayrılır.
function ColorPicker({ value, onChange }: { value: ListColor; onChange: (color: ListColor) => void }) {
  const labelId = useId();
  const group = useId();
  return (
    <div className="flex flex-col gap-1">
      <p id={labelId} className={FIELD_LABEL}>
        {text.form.color}
      </p>
      <div role="radiogroup" aria-labelledby={labelId} className="grid grid-cols-3 gap-1">
        {LIST_COLORS.map((color) => {
          const selected = color === value;
          return (
            <label key={color} className="relative flex min-h-touch flex-col items-center gap-1 py-2">
              <input
                type="radio"
                name={group}
                value={color}
                checked={selected}
                onChange={() => onChange(color)}
                className="absolute inset-0 size-full min-h-touch-min appearance-none"
              />
              <span className="relative flex">
                <ListSwatch color={color} />
                {selected ? <CheckMark className="absolute inset-0 m-auto text-paper-alt" size={14} /> : null}
              </span>
              <span className={`text-center font-sans text-meta text-ink ${selected ? 'font-semibold' : ''}`}>{text.colors[color]}</span>
            </label>
          );
        })}
      </div>
    </div>
  );
}
