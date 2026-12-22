// Süzgeçler sayfası: Ara'nın altından açılan <dialog>; işaret sayfasıyla aynı yöntemle açılıp kapanır (overlay.ts).
// Seçim dokunulduğu an uygulanır, sayfa yalnızca seçtirir; "Vazgeç" yoktur.
import { useCallback, useId, useLayoutEffect, useRef, type ReactNode } from 'react';
import { closeDialog, openDialog, registerOverlay, rescueFocus } from '../lib/overlay';
import { KIND_FILTERS, STATUS_FILTERS, provinceFilterOptions } from '../lib/search';
import { filterVisibility, type AtlasFilters, type FilterScope } from '../lib/searchFilters';
import type { SearchActions } from '../lib/searchState';
import { toUpperTr } from '../lib/turkish';
import { strings } from '../strings';
import { Chip, ChipGroup } from './Chip';
import { FILTER_NAMES, sortKinds } from './filterText';
import { KindIcon } from './KindIcon';
import { Picker } from './Picker';
import { LabelLine } from './Screen';
import { useTapGuard } from './useTapGuard';

const text = strings.search;
const ALL = 'all';
const GUTTERS =
  'pr-[calc(var(--spacing-margin)+env(safe-area-inset-right))] pl-[calc(var(--spacing-margin)+env(safe-area-inset-left))]';
const NOTE = 'font-sans text-meta text-ink-muted';

const now = () => Date.now();

interface FilterSheetProps {
  // Görünmeyenleri ayıklanmış süzgeçler ve seçili ilin kapsamı.
  filters: AtlasFilters;
  scope: FilterScope;
  // O anki il ve kayıt sonuçlarının toplamı.
  total: number;
  actions: SearchActions;
  // Kapatma istendi; "close" olayı ve onClosed bundan sonra gelir.
  onClosing: () => void;
  onClosed: () => void;
}

export function FilterSheet({ filters, scope, total, actions, onClosing, onClosed }: FilterSheetProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleRef = useRef<HTMLHeadingElement>(null);
  const openerRef = useRef<Element | null>(null);
  const isArmed = useTapGuard(true, now, true);
  const titleId = useId();

  const finish = useCallback(() => {
    rescueFocus(openerRef.current);
    onClosed();
  }, [onClosed]);

  const close = useCallback(() => {
    if (dialogRef.current) {
      onClosing();
      closeDialog(dialogRef.current, finish);
    }
  }, [finish, onClosing]);

  // Bir kez açılır. Odak açıldıktan sonra başlığa verilir: showModal() ilk alanı seçer.
  useLayoutEffect(() => {
    const dialog = dialogRef.current;
    if (dialog) {
      if (!dialog.open) {
        openerRef.current = document.activeElement;
      }
      openDialog(dialog);
      titleRef.current?.focus();
    }
  }, []);

  useLayoutEffect(() => registerOverlay(close), [close]);

  return (
    // Dolgu içteki kaplardadır: dialog öğesinin kendisine düşen tıklama yalnızca sayfanın dışından gelir.
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      onClose={finish}
      // "Süzgeçler"e çift dokunuşun ikincisi, altına gelen çipe ya da arka plana düşmesin.
      onClickCapture={(event) => {
        if (event.detail !== 0 && !isArmed()) {
          event.stopPropagation();
        }
      }}
      onClick={(event) => {
        if (event.target === event.currentTarget) {
          close();
        }
      }}
      className="mt-auto max-h-[85vh] w-full max-w-full flex-col overflow-hidden border-t border-divider bg-paper-alt text-ink wrap-break-word open:flex supports-[height:1dvh]:max-h-[85dvh]"
    >
      <div className={`flex min-h-0 flex-col gap-5 overflow-y-auto overscroll-contain pt-5 pb-5 ${GUTTERS}`}>
        <h2 ref={titleRef} id={titleId} tabIndex={-1} className="font-serif text-item font-semibold text-ink outline-none">
          {text.filtersLabel}
        </h2>
        <FilterGroups filters={filters} scope={scope} actions={actions} />
      </div>
      <div
        className={`flex shrink-0 flex-wrap items-center justify-between gap-x-inline gap-y-1 border-t border-divider pt-3 pb-[calc(var(--spacing-inline)+env(safe-area-inset-bottom))] ${GUTTERS}`}
      >
        <button
          type="button"
          onClick={actions.resetFilters}
          className="min-h-touch min-w-touch-min font-sans text-body font-semibold text-accent"
        >
          {text.reset}
        </button>
        <button
          type="button"
          onClick={close}
          className="flex min-h-touch items-center justify-center rounded-full bg-accent px-margin py-2 font-sans text-body font-semibold text-on-accent"
        >
          {total === 0 ? text.emptyTitle : text.showResults(total)}
        </button>
      </div>
    </dialog>
  );
}

function FilterGroups({ filters, scope, actions }: Pick<FilterSheetProps, 'filters' | 'scope' | 'actions'>) {
  const visible = filterVisibility(filters.kind, scope);
  return (
    <>
      <Group label={text.areaLabel}>
        <div className="flex flex-wrap gap-x-inline gap-y-3">
          <Picker
            label={text.provinceLabel}
            value={String(filters.province)}
            active={filters.province !== ALL}
            onChange={(value) => actions.setProvince(value === ALL ? ALL : Number(value))}
            options={[
              { value: ALL, text: text.allProvinces },
              ...provinceFilterOptions().map((province) => ({ value: String(province.plate), text: province.name })),
            ]}
          />
          {visible.districts.length > 0 ? (
            <Picker
              label={strings.districts.label}
              value={filters.district}
              active={filters.district !== ALL}
              onChange={actions.setDistrict}
              options={[
                { value: ALL, text: strings.districts.all },
                ...visible.districts.map((district) => ({ value: district, text: district })),
              ]}
            />
          ) : null}
        </div>
        {filters.district !== ALL ? <p className={NOTE}>{text.districtNote}</p> : null}
      </Group>
      <ChoiceGroup
        label={text.kindLabel}
        options={KIND_FILTERS}
        value={filters.kind}
        nameOf={FILTER_NAMES.kind}
        onSelect={actions.setKind}
      />
      {visible.placeKinds.length > 0 ? (
        <ChoiceGroup
          label={text.placeKindLabel}
          options={[ALL, ...sortKinds(visible.placeKinds, strings.placeKinds)]}
          value={filters.placeKind}
          nameOf={FILTER_NAMES.placeKind}
          iconOf={(kind) => (kind === ALL ? undefined : <KindIcon family="place" kind={kind} />)}
          onSelect={actions.setPlaceKind}
        />
      ) : null}
      {visible.foodCategories.length > 0 ? (
        <ChoiceGroup
          label={text.foodCategoryLabel}
          options={[ALL, ...sortKinds(visible.foodCategories, strings.foodCategories)]}
          value={filters.foodCategory}
          nameOf={FILTER_NAMES.foodCategory}
          iconOf={(category) => (category === ALL ? undefined : <KindIcon family="food" kind={category} />)}
          onSelect={actions.setFoodCategory}
        />
      ) : null}
      <ChoiceGroup
        label={text.statusLabel}
        options={STATUS_FILTERS}
        value={filters.status}
        nameOf={FILTER_NAMES.status}
        onSelect={actions.setStatus}
      />
      {visible.registrations.length > 0 ? (
        <ChoiceGroup
          label={text.registrationLabel}
          options={[ALL, ...visible.registrations]}
          value={filters.registration}
          nameOf={FILTER_NAMES.registration}
          onSelect={actions.setRegistration}
        />
      ) : null}
      {visible.practical.length > 0 ? (
        <Group label={text.practicalLabel}>
          <ChipGroup label={text.practicalLabel}>
            {visible.practical.map((filter) => (
              <Chip
                key={filter}
                surface="paper-alt"
                selected={filters[filter]}
                onClick={() => actions.setPractical(filter, !filters[filter])}
              >
                {FILTER_NAMES[filter](true)}
              </Chip>
            ))}
          </ChipGroup>
          <p className={NOTE}>{text.practicalNote(scope.practicalCount)}</p>
        </Group>
      ) : null}
    </>
  );
}

function Group({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-2">
      <LabelLine>{toUpperTr(label)}</LabelLine>
      {children}
    </div>
  );
}

interface ChoiceGroupProps<T extends string> {
  label: string;
  options: readonly T[];
  value: T;
  nameOf: (option: T) => string;
  iconOf?: (option: T) => ReactNode;
  onSelect: (option: T) => void;
}

// Tek seçimli çip grubu.
function ChoiceGroup<T extends string>({ label, options, value, nameOf, iconOf, onSelect }: ChoiceGroupProps<T>) {
  return (
    <Group label={label}>
      <ChipGroup label={label}>
        {options.map((option) => (
          <Chip
            key={option}
            surface="paper-alt"
            selected={option === value}
            icon={iconOf?.(option)}
            onClick={() => onSelect(option)}
          >
            {nameOf(option)}
          </Chip>
        ))}
      </ChipGroup>
    </Group>
  );
}
