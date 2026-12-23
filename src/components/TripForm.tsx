// Gezi formu: ad, tarihler ve not. Yeni gezi Geziler'den, düzenleme gezi sayfasından açılır.
import { useId, useMemo, useRef, useState } from 'react';
import { MAX_SECTION_NOTE_LENGTH, MAX_TRIP_NAME_LENGTH, type TripInfo } from '../lib/journal/model';
import { useJournal } from '../lib/journal/react';
import { tripDatesProblem, tripPreview } from '../lib/journal/tripForm';
import { useAtlas } from '../lib/useAtlas';
import { strings } from '../strings';
import { FormField } from './FormField';
import { FormSheet, type FormResult } from './FormSheet';
import { TEXT_BUTTON } from './sheetClasses';

const text = strings.trips.form;

interface TripFormProps {
  // Düzenlenen gezinin kimliği; yoksa yeni gezidir ve silme bölümü çizilmez.
  id?: string;
  // Alanların başlangıç değerleri: düzenlenen gezi ya da yeni geziye önerilenler.
  initial?: Partial<TripInfo>;
  onSave: (info: TripInfo) => void;
  // FormSheet'teki gibi; silmeyi çağıran, 'deleted' gelince yapar.
  onClosing: () => void;
  onClosed: (result: FormResult) => void;
}

export function TripForm({ id, initial, onSave, onClosing, onClosed }: TripFormProps) {
  const { journal } = useJournal();
  // Boş alan boş metindir; seçilmemiş tarih de.
  const [opened] = useState(() => ({
    name: initial?.name ?? '',
    start: initial?.start ?? '',
    end: initial?.end ?? '',
    note: initial?.note ?? '',
  }));
  const [draft, setDraft] = useState(opened);
  const { name, start, end, note } = draft;
  const [nameTouched, setNameTouched] = useState(false);
  const startRef = useRef<HTMLInputElement>(null);
  const nameProblemId = useId();
  const datesProblemId = useId();

  const change = (patch: Partial<typeof draft>) => setDraft((current) => ({ ...current, ...patch }));
  const nameBlank = name.trim() === '';
  // Hiç dokunulmamış boş form uyarıyla açılmaz.
  const nameMissing = nameBlank && (nameTouched || start !== '' || end !== '' || note !== '');
  const datesProblem = tripDatesProblem({ start, end });
  // Ad ve not yazılırken yeniden hesaplanmaz.
  const source = useAtlas();
  const preview = useMemo(() => tripPreview(journal, id, { start, end }, source), [journal, id, start, end, source]);
  const dateField = { invalid: datesProblem !== undefined, describedBy: datesProblem && datesProblemId };

  return (
    <FormSheet
      title={id === undefined ? strings.trips.create : text.editTitle}
      isDirty={name !== opened.name || start !== opened.start || end !== opened.end || note !== opened.note}
      canSave={!nameBlank && datesProblem === undefined}
      onSave={() => onSave({ name, note, ...(start !== '' && { start, end }) })}
      deletion={id === undefined ? undefined : { label: text.delete, warning: text.deleteWarning }}
      onClosing={onClosing}
      onClosed={onClosed}
    >
      <div className="flex flex-col gap-1">
        <FormField
          label={text.name}
          value={name}
          maxLength={MAX_TRIP_NAME_LENGTH}
          onChange={(value) => {
            setNameTouched(true);
            change({ name: value });
          }}
          invalid={nameMissing}
          describedBy={nameMissing ? nameProblemId : undefined}
        />
        <div aria-live="polite">
          {nameMissing ? (
            <p id={nameProblemId} className="font-sans text-meta text-ink">
              {text.nameMissing}
            </p>
          ) : null}
        </div>
      </div>
      <FormField
        type="date"
        label={text.start}
        value={start}
        inputRef={startRef}
        onChange={(value) => change({ start: value, ...(end === '' && { end: value }) })}
        {...dateField}
      />
      <div className="flex flex-col gap-1">
        <FormField type="date" label={text.end} value={end} min={start || undefined} onChange={(value) => change({ end: value })} {...dateField} />
        <div aria-live="polite">
          {datesProblem ? (
            <p id={datesProblemId} className="font-sans text-meta text-ink">
              {text.datesProblems[datesProblem]}
            </p>
          ) : null}
          {preview ? <p className="font-sans text-meta text-ink-muted">{text.visits(preview.visits)}</p> : null}
        </div>
        {preview?.overlaps.map((overlap) => (
          <p key={overlap.id} className="font-sans text-meta text-ink">
            {text.overlap(overlap.name, overlap.days, overlap.winners.map((winner) => winner ?? (name.trim() || null)))}
          </p>
        ))}
        {start !== '' || end !== '' ? (
          <button
            type="button"
            onClick={() => {
              change({ start: '', end: '' });
              // Düğme kaybolur.
              startRef.current?.focus();
            }}
            className={`${TEXT_BUTTON} self-start text-left font-semibold text-accent`}
          >
            {text.clearDates}
          </button>
        ) : null}
      </div>
      <FormField type="note" label={text.note} value={note} maxLength={MAX_SECTION_NOTE_LENGTH} onChange={(value) => change({ note: value })} />
    </FormSheet>
  );
}
