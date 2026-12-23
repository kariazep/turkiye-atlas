import { useCallback, useId, useMemo, useRef } from 'react';
import { Chip, ChipGroup } from '../../components/Chip';
import { useAppCloseGuard } from '../../components/useCloseGuard';
import { ownInfoOf } from '../../lib/import/points';
import { allAddable, toggled, within, withSimilar, type ImportFile } from '../../lib/import/selection';
import { useImport } from '../../lib/importState';
import { MAX_OWN_PLACES, type Journal } from '../../lib/journal/model';
import { useJournal } from '../../lib/journal/react';
import { useNavigation } from '../../lib/navigation';
import type { OwnType } from '../../lib/route';
import { ROW_STEP } from '../../lib/searchState';
import { useAtlas } from '../../lib/useAtlas';
import { strings } from '../../strings';
import { PRIMARY_BUTTON } from '../itinerary/buttonClasses';
import { PointRow } from './PointRow';

const { importPlaces: text, ownPlace } = strings;
const OWN_TYPES: readonly OwnType[] = ['yer', 'mekan'];
const HINT = 'font-sans text-meta text-ink-muted';
const TEXT_BUTTON = 'min-h-touch min-w-touch-min text-left font-sans text-body font-semibold text-accent';

// Dosyanın noktaları: seçme, tür ve ekleme. "… yeri ekle"ye basılana kadar deftere hiçbir şey yazılmaz.
export function PointList({ journal, file }: { journal: Journal; file: ImportFile }) {
  const { createOwnMany } = useJournal();
  const { type, selected, rowLimit, getState, change } = useImport();
  const { back } = useNavigation();
  const source = useAtlas();
  const guardNextScreen = useAppCloseGuard();
  const limitId = useId();

  // Defterde kalan yer; seçim onu aşmaz.
  const room = Math.max(MAX_OWN_PLACES - Object.keys(journal.own ?? {}).length, 0);
  const addable = useMemo(() => allAddable(file.points), [file]);
  const chosen = useMemo(() => within(selected, room), [selected, room]);
  // Dosya okunduktan sonra defterin yerleri değiştiyse (ör. geri almadan kalanlar) benzerler bir kez yeniden aranır.
  const points = useMemo(() => (source === file.source ? file.points : withSimilar(file.points, source)), [file, source]);
  const shown = points.slice(0, rowLimit);
  const remaining = file.points.length - shown.length;

  // Satırlar her seçimde yeniden çizilmesin diye aynı kalır; o anki seçime uygulanır.
  const toggle = useCallback((index: number) => change({ selected: toggled(getState().selected, index, room) }), [change, getState, room]);

  // "Daha göster"den sonra eklenen ilk satır çizilince odağı alır (dokunulan düğme kaybolabilir).
  const focusAdded = useRef(false);
  const addedRowRef = useCallback((row: HTMLButtonElement | null) => {
    if (row && focusAdded.current) {
      focusAdded.current = false;
      row.focus();
    }
  }, []);

  const add = () => {
    const picked = [...chosen]
      .sort((a, b) => a - b)
      .flatMap((index) => {
        const info = ownInfoOf(file.points[index]);
        return info ? [{ index, info }] : [];
      });
    // Art arda iki dokunuşun ikincisi yeniden eklemez.
    const keys = getState().added === null ? createOwnMany(type, picked.map(({ info }) => info)) : undefined;
    if (keys) {
      guardNextScreen();
      change({ selected: chosen, added: keys.map((key, order) => ({ key, ...picked[order] })), undone: null });
    }
  };

  return (
    <>
      <div className="flex flex-col gap-3 px-margin pb-2">
        <p className="font-sans text-body text-ink-muted">{text.intro}</p>
        <ChipGroup label={ownPlace.typeLabel}>
          {OWN_TYPES.map((item) => (
            <Chip key={item} selected={item === type} onClick={() => change({ type: item })}>
              {ownPlace.types[item]}
            </Chip>
          ))}
        </ChipGroup>
        <p className={HINT}>{text.typeHint}</p>
        {addable.size > room ? (
          <p id={limitId} className="font-sans text-body text-ink">
            {room === 0 ? ownPlace.limit(MAX_OWN_PLACES) : text.limit(MAX_OWN_PLACES, room)}
          </p>
        ) : null}
        <div className="flex flex-wrap gap-x-6">
          <button type="button" onClick={() => change({ selected: within(addable, room) })} className={TEXT_BUTTON}>
            {text.selectAll}
          </button>
          <button type="button" onClick={() => change({ selected: new Set() })} className={TEXT_BUTTON}>
            {text.selectNone}
          </button>
        </div>
      </div>
      <ul aria-label={text.listLabel} className="border-t border-divider">
        {shown.map((point, index) => {
          const checked = chosen.has(index);
          return (
            <PointRow
              key={index}
              point={point}
              index={index}
              checked={checked}
              stoppedBy={!checked && chosen.size >= room && addable.has(index) ? limitId : undefined}
              onToggle={toggle}
              // Her 60'lık parçanın ilk satırı.
              buttonRef={index > 0 && index % ROW_STEP === 0 ? addedRowRef : undefined}
            />
          );
        })}
      </ul>
      <div className="flex flex-col items-start gap-2 px-margin pt-2 pb-margin">
        {remaining > 0 ? (
          <button
            type="button"
            onClick={() => {
              focusAdded.current = true;
              change({ rowLimit: rowLimit + ROW_STEP });
            }}
            className={TEXT_BUTTON}
          >
            {text.showMore(Math.min(remaining, ROW_STEP))}
          </button>
        ) : null}
        <button type="button" disabled={chosen.size === 0} onClick={add} className={`${PRIMARY_BUTTON} mt-2 disabled:opacity-50`}>
          {text.add(chosen.size)}
        </button>
        <button
          type="button"
          onClick={() => {
            guardNextScreen();
            back();
          }}
          className={TEXT_BUTTON}
        >
          {text.cancel}
        </button>
      </div>
    </>
  );
}
