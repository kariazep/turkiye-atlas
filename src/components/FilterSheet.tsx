// Süzgeçler sayfası: Ara'nın altından açılır.
import type { ReactNode } from 'react';
import type { OwnList } from '../lib/journal/lists';
import { KIND_FILTERS, STATUS_FILTERS, provinceFilterOptions } from '../lib/search';
import type { AtlasFilters, FilterScope } from '../lib/searchFilters';
import type { SearchActions } from '../lib/searchState';
import { toUpperTr } from '../lib/turkish';
import { useAtlas } from '../lib/useAtlas';
import { strings } from '../strings';
import { BottomSheet } from './BottomSheet';
import { Chip, ChipGroup } from './Chip';
import { FILTER_NAMES, sortKinds } from './filterText';
import { KindIcon } from './KindIcon';
import { Picker } from './Picker';
import { LabelLine } from './Screen';

const text = strings.search;
const ALL = 'all';
const NOTE = 'font-sans text-meta text-ink-muted';

interface FilterSheetProps {
  // Görünmeyenleri ayıklanmış süzgeçler ve seçili ilin kapsamı.
  filters: AtlasFilters;
  scope: FilterScope;
  // Seçili il ve türde kaydı olan kendi listelerin.
  lists?: readonly OwnList[];
  // O anki il ve kayıt sonuçlarının toplamı.
  total: number;
  actions: SearchActions;
  // Kapatma istendi; "close" olayı ve onClosed bundan sonra gelir.
  onClosing: () => void;
  onClosed: () => void;
}

export function FilterSheet({ filters, scope, lists = [], total, actions, onClosing, onClosed }: FilterSheetProps) {
  return (
    <BottomSheet
      title={text.filtersLabel}
      onClosing={onClosing}
      onClosed={onClosed}
      closeText={total === 0 ? text.emptyTitle : text.showResults(total)}
      footerStart={
        <button
          type="button"
          onClick={actions.resetFilters}
          className="min-h-touch min-w-touch-min font-sans text-body font-semibold text-accent"
        >
          {text.reset}
        </button>
      }
    >
      <FilterGroups filters={filters} scope={scope} lists={lists} actions={actions} />
    </BottomSheet>
  );
}

function FilterGroups({ filters, scope, lists, actions }: Required<Pick<FilterSheetProps, 'filters' | 'scope' | 'lists' | 'actions'>>) {
  const source = useAtlas();
  const visible = scope.visible[filters.kind];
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
              ...provinceFilterOptions(source).map((province) => ({ value: String(province.plate), text: province.name })),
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
      {lists.length > 0 ? (
        <Picker
          label={text.listLabel}
          value={filters.list ?? ALL}
          active={filters.list !== undefined}
          onChange={(value) => actions.setList(value === ALL ? undefined : value)}
          options={[{ value: ALL, text: text.allKinds }, ...lists.map(({ id, name }) => ({ value: id, text: name }))]}
        />
      ) : null}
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
                {text.practicalChip(FILTER_NAMES[filter](true), visible.practicalCounts[filter])}
                <span className="sr-only">{text.practicalChipSpokenUnit}</span>
              </Chip>
            ))}
          </ChipGroup>
          <p className={NOTE}>{text.practicalNote(visible.practicalCount)}</p>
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
