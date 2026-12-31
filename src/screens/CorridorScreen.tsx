import { useCallback, useRef, type ReactNode, type Ref } from 'react';
import { Chip, chipClass, CHIP_WRAP } from '../components/Chip';
import { EmptyFiltered, KindStatusChips } from '../components/KindStatusChips';
import { useMapZoom } from '../components/map/useMapZoom';
import { MapView } from '../components/MapView';
import { Picker } from '../components/Picker';
import { RecordIcon, recordKindName } from '../components/RecordIcon';
import { RecordRow } from '../components/RecordRow';
import { LabelLine, Screen, ScreenHeader } from '../components/Screen';
import { useTapGuard } from '../components/useTapGuard';
import { ViewToggle } from '../components/ViewToggle';
import { WITH_APPROXIMATE, isApproximate } from '../data/atlas/position';
import { sortByName } from '../data/atlas/lookup';
import { DEFAULT_FILTERS, NEARBY_KINDS, NEARBY_STATUSES, matchesNearby } from '../data/atlas/nearby';
import { centerOf } from '../data/provinceGraph';
import { provinces } from '../data/provinces';
import { provinceAt } from '../data/turkeyMap';
import {
  NEAR_OPTIONS,
  addToChain,
  chainLengthKm,
  corridorRecords,
  groupByProvince,
  removeFromChain,
  suggestChain,
  type CorridorGroup,
  type CorridorItem,
  type NearKm,
} from '../lib/corridor';
import { formatDistance } from '../lib/distance';
import { entryKey, todayIso, visitCount } from '../lib/journal/model';
import { useJournal } from '../lib/journal/react';
import { useLocation } from '../lib/location/react';
import { corridorBaseBox, corridorFrame, corridorNames } from '../lib/map/corridor';
import { recordPoints } from '../lib/map/items';
import { useMapView, type CorridorChoices } from '../lib/mapViewState';
import { ROW_STEP } from '../lib/searchState';
import { useAtlas } from '../lib/useAtlas';
import { strings } from '../strings';
import { listTags, withOwnMeta, withVisitsMeta } from './recordText';

const TEXT_BUTTON = 'min-h-touch font-sans text-body font-semibold text-accent';

const now = () => Date.now();
const provinceName = (plate: number) => provinces[plate - 1].name;
const provincesByName = sortByName(provinces);
// "İl seç" seçeneğinin değeri.
const NONE = '';
// Listede sunulan iller, ada göre; ilk seçenek "İl seç"tir.
const provinceOptions = (excluded: readonly (number | null)[]) => [
  { value: NONE, text: strings.corridor.choose },
  ...provincesByName.filter(({ plate }) => !excluded.includes(plate)).map(({ plate, name }) => ({ value: String(plate), text: name })),
];
const plateOf = (value: string) => (value === NONE ? null : Number(value));

const itemKey = ({ entry: { type, record } }: CorridorItem) => entryKey(type, record.id);

// Haritanın bellekteki kimliği ve kayıtlarını seçen her şey: biri değişince yaklaşma ve seçim boşalır.
const MAP_ID = 'yol-ustu';
const mapContext = ({ chain, nearKm, filters: { kind, status } }: CorridorChoices) => `${chain.join('-')}/${nearKm}/${kind}/${status}`;

// "Yol üstü": iki il arasındaki güzergâha yakın yerler ve mekânlar, yol sırasıyla. Konum istemez; bellekte konum varsa
// "Nereden" bulunulan ille başlar. Seçimler yalnızca bellekte durur.
export function CorridorScreen() {
  const { position } = useLocation();
  const { journal } = useJournal();
  const { corridor, setCorridor } = useMapView();
  const { to, chain, nearKm, filters, view, rowLimit } = corridor;
  const from = corridor.from === undefined ? position && provinceAt(position.lat, position.lon) : corridor.from;

  const source = useAtlas();
  const near = chain.length === 0 ? [] : corridorRecords(chain, nearKm, source, WITH_APPROXIMATE);
  const groups = groupByProvince(near.filter(({ entry }) => matchesNearby(entry, journal, filters)));
  const items = groups.flatMap((group) => group.items);

  const countRef = useRef<HTMLDivElement>(null);
  const toggleRef = useRef<HTMLButtonElement>(null);
  // Harita çizilmezken de seçim değişikliği yaklaşmayı boşaltır.
  useMapZoom(MAP_ID, mapContext(corridor), items.map(itemKey));

  // Kayıtları değiştiren her seçim satır sınırını başa döndürür.
  const refine = (patch: Partial<CorridorChoices>) => setCorridor({ ...patch, rowLimit: ROW_STEP });
  // Uçlardan biri değişince zincir yeniden önerilir.
  const chooseEnds = (start: number | null, end: number | null) =>
    refine({ from: start, to: end, chain: start === null || end === null ? [] : suggestChain(start, end) });
  // Dokunulan düğme kaybolur; odak hep ekranda olan sonuç sayısına alınır.
  const refineAndFocusCount = (patch: Partial<CorridorChoices>) => {
    refine(patch);
    countRef.current?.focus();
  };

  let results: ReactNode;
  if (near.length === 0) {
    results = <EmptyCorridor onWiden={nearKm === WIDEST ? undefined : () => refineAndFocusCount({ nearKm: WIDEST })} />;
  } else if (items.length === 0) {
    results = <EmptyFiltered onReset={() => refineAndFocusCount({ filters: DEFAULT_FILTERS })} />;
  } else if (view === 'map') {
    results = (
      <MapView
        mapId={MAP_ID}
        contextKey={mapContext(corridor)}
        entries={items.map((item) => ({ ...item, plate: item.entry.plate, found: item.entry }))}
        renderRow={(item) => <CorridorRow item={item} />}
        baseBox={corridorBaseBox(chain, recordPoints(items.map(({ entry }) => entry), WITH_APPROXIMATE))}
        frame={corridorFrame(chain)}
        ground={{ type: 'auto' }}
        baseButton={{ label: strings.mapView.showAll }}
        line={chain.map(centerOf)}
        namedPlates={corridorNames(chain)}
        returnFocusRef={toggleRef}
      />
    );
  } else {
    results = <CorridorList groups={groups} rowLimit={rowLimit} onShowMore={() => setCorridor({ rowLimit: rowLimit + ROW_STEP })} />;
  }

  return (
    <Screen nav="map">
      <ScreenHeader>
        <div>
          {/* Canlı bölge: ekranla birlikte gelir ve iki il seçilmeden boştur; değişen sayı okunur. */}
          <div ref={countRef} tabIndex={-1} aria-live="polite" className="outline-none">
            {chain.length > 0 ? (
              <div className="pb-2.5">
                <LabelLine>{strings.corridor.countLabel(items.length, chainLengthKm(chain))}</LabelLine>
              </div>
            ) : null}
          </div>
          <h1 className="font-serif text-title font-semibold text-ink">{strings.corridor.title}</h1>
        </div>
      </ScreenHeader>
      <div className="flex flex-wrap gap-x-inline gap-y-3 px-margin pb-4">
        <Picker
          label={strings.corridor.from}
          value={from === null ? NONE : String(from)}
          options={provinceOptions([to])}
          onChange={(value) => chooseEnds(plateOf(value), to)}
        />
        <Picker
          label={strings.corridor.to}
          value={to === null ? NONE : String(to)}
          options={provinceOptions([from])}
          onChange={(value) => chooseEnds(from, plateOf(value))}
        />
      </div>
      {chain.length === 0 ? (
        <p className="px-margin font-sans text-body text-ink-muted">{strings.corridor.prompt}</p>
      ) : (
        <>
          <ChainRow chain={chain} onChange={(next) => refine({ chain: next })} />
          <div className="px-margin pb-4">
            <Picker
              label={strings.corridor.nearLabel}
              value={String(nearKm)}
              options={NEAR_OPTIONS.map((km) => ({ value: String(km), text: strings.corridor.nearOption(km) }))}
              onChange={(value) => refine({ nearKm: Number(value) as NearKm })}
            />
          </div>
          <KindStatusChips
            filters={filters}
            kinds={NEARBY_KINDS}
            statuses={NEARBY_STATUSES}
            onKind={(kind) => refine({ filters: { ...filters, kind } })}
            onStatus={(status) => refine({ filters: { ...filters, status } })}
          />
          <div className="px-margin pb-4">
            <ViewToggle value={view} onChange={(mode) => setCorridor({ view: mode })} ref={toggleRef} />
          </div>
          {results}
          <footer className="px-margin pt-4 pb-margin">
            <p className="font-sans text-meta text-ink-muted">{strings.corridor.note}</p>
          </footer>
        </>
      )}
    </Screen>
  );
}

const WIDEST = NEAR_OPTIONS[NEAR_OPTIONS.length - 1];

// Zincirdeki iller sırayla: uçlar yazı, aradakiler dokununca çıkan çip; sonunda il ekleme ve öneriye dönüş.
function ChainRow({ chain, onChange }: { chain: readonly number[]; onChange: (chain: readonly number[]) => void }) {
  const itemsRef = useRef(new Map<number, HTMLElement>());
  const itemRef = (plate: number) => (element: HTMLElement | null) => {
    if (element) {
      itemsRef.current.set(plate, element);
    } else {
      itemsRef.current.delete(plate);
    }
  };
  // Dokunulan öğe kaybolacaksa odak önce zincirde kalan bir öğeye geçer.
  const change = (next: readonly number[], focused: number) => {
    itemsRef.current.get(focused)?.focus();
    onChange(next);
  };
  const suggested = suggestChain(chain[0], chain[chain.length - 1]);
  const isSuggested = suggested.join() === chain.join();
  // Zincir değişince çipler kayar: çift dokunuşun ikincisi, parmağın altına gelen başka ile işlemesin.
  const isArmed = useTapGuard(chain.join(), now, false);
  return (
    <div
      onClickCapture={(event) => {
        if (event.detail !== 0 && !isArmed()) {
          event.stopPropagation();
        }
      }}
      className="flex flex-col gap-3 px-margin pb-4"
    >
      <ol aria-label={strings.corridor.chainLabel} className="flex flex-wrap items-center gap-2">
        {chain.map((plate, index) => (
          <li key={plate} className="max-w-full">
            {index === 0 || index === chain.length - 1 ? (
              <span
                ref={itemRef(plate)}
                tabIndex={-1}
                className="flex min-h-touch-min items-center font-sans text-body font-semibold text-ink outline-none"
              >
                {provinceName(plate)}
              </span>
            ) : (
              <button
                ref={itemRef(plate)}
                type="button"
                aria-label={strings.corridor.removeProvince(provinceName(plate))}
                onClick={() => change(removeFromChain(chain, plate), chain[index + 1])}
                className={`${chipClass(false)} ${CHIP_WRAP} gap-2`}
              >
                {provinceName(plate)}
                <svg aria-hidden="true" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" className="shrink-0">
                  <path d="M6 6l12 12M18 6L6 18" />
                </svg>
              </button>
            )}
          </li>
        ))}
      </ol>
      <div className="flex flex-wrap items-end gap-x-inline gap-y-3">
        <Picker
          label={strings.corridor.addProvince}
          value={NONE}
          options={provinceOptions(chain)}
          onChange={(value) => onChange(addToChain(chain, Number(value)))}
        />
        {isSuggested ? null : <Chip onClick={() => change(suggested, chain[0])}>{strings.corridor.backToSuggestion}</Chip>}
      </div>
    </div>
  );
}

interface CorridorListProps {
  groups: readonly CorridorGroup[];
  rowLimit: number;
  onShowMore: () => void;
}

// İl başlıklı liste; bütün gruplarda en çok rowLimit satır çizilir, başlıktaki sayı ilin bütün kayıtlarıdır.
function CorridorList({ groups, rowLimit, onShowMore }: CorridorListProps) {
  // "Daha göster"den sonra eklenen ilk satır çizilince odağı alır (dokunulan düğme kaybolabilir).
  const focusAdded = useRef(false);
  const addedRowRef = useCallback((link: HTMLAnchorElement | null) => {
    if (link && focusAdded.current) {
      focusAdded.current = false;
      link.focus();
    }
  }, []);
  const order = groups.flatMap(({ items }) => items);
  const remaining = order.length - rowLimit;
  return (
    <>
      {groups.map(({ plate, items }) => {
        const start = order.indexOf(items[0]);
        const shown = items.slice(0, Math.max(0, rowLimit - start));
        return shown.length === 0 ? null : (
          <div key={plate}>
            <div className="px-margin pt-4 pb-2">
              <LabelLine heading>{strings.corridor.groupLabel(provinceName(plate), items.length)}</LabelLine>
            </div>
            <ul aria-label={strings.corridor.groupListLabel(provinceName(plate))} className="border-t border-divider">
              {shown.map((item, index) => (
                <CorridorRow
                  key={itemKey(item)}
                  item={item}
                  // Her 60'lık parçanın ilk satırı.
                  linkRef={start + index > 0 && (start + index) % ROW_STEP === 0 ? addedRowRef : undefined}
                />
              ))}
            </ul>
          </div>
        );
      })}
      {remaining > 0 ? (
        <div className="border-t border-divider px-margin">
          <button
            type="button"
            onClick={() => {
              focusAdded.current = true;
              onShowMore();
            }}
            className={TEXT_BUTTON}
          >
            {strings.search.showMore(Math.min(remaining, ROW_STEP))}
          </button>
        </div>
      ) : null}
    </>
  );
}

// Listenin satırı; haritada seçili kayıt da budur.
function CorridorRow({ item: { entry, offKm, alongKm }, linkRef }: { item: CorridorItem; linkRef?: Ref<HTMLAnchorElement> }) {
  const { journal } = useJournal();
  const { type, plate, record } = entry;
  return (
    <RecordRow
      to={{ name: 'record', plate, type, id: record.id }}
      name={record.name}
      icon={<RecordIcon found={entry} kindInText />}
      tags={listTags(entry, todayIso(new Date()))}
      meta={withOwnMeta(
        record,
        withVisitsMeta(
          visitCount(journal, type, record.id),
          strings.corridor.rowMeta(Math.round(alongKm), formatDistance(offKm), recordKindName(entry), isApproximate(record)),
        ),
      )}
      text={record.why}
      markable
      linkRef={linkRef}
    />
  );
}

// Seçilen yakınlıkta hiç kayıt yokken. onWiden: yakınlık daha büyütülemiyorsa verilmez.
export function EmptyCorridor({ onWiden }: { onWiden?: () => void }) {
  return (
    <section className="border-t border-divider px-margin pt-5">
      <h2 className="font-serif text-item font-semibold text-ink">{strings.corridor.empty}</h2>
      {onWiden ? (
        <button type="button" onClick={onWiden} className={`mt-2 ${TEXT_BUTTON}`}>
          {strings.corridor.widen}
        </button>
      ) : null}
    </section>
  );
}
