import { useEffect, useRef, type RefObject } from 'react';
import { Chip, ChipGroup } from '../components/Chip';
import { EmptyArt } from '../components/EmptyArt';
import { MapView } from '../components/MapView';
import { RecordIcon } from '../components/RecordIcon';
import { RecordRow } from '../components/RecordRow';
import { LabelLine, Screen, ScreenHeader } from '../components/Screen';
import { ViewToggle } from '../components/ViewToggle';
import {
  filterNearby,
  nearbyRecords,
  nearestRecord,
  type NearbyFilters,
  type NearbyItem,
  type NearbyRecord,
} from '../data/atlas/nearby';
import { provinces } from '../data/provinces';
import { recordOfTheDay, type DiscoverRecord } from '../lib/discover';
import { formatDistance } from '../lib/distance';
import { entryKey, todayIso, visitCount } from '../lib/journal/model';
import { useJournal } from '../lib/journal/react';
import {
  COARSE_ACCURACY_M,
  NEARBY_KINDS,
  NEARBY_STATUSES,
  RADIUS_OPTIONS,
  isDefaultFilters,
  type LocationPosition,
} from '../lib/location/controller';
import { useLocation, type LocationApi } from '../lib/location/react';
import { toMapItems } from '../lib/map/items';
import { NEARBY_FRAME, nearbyBaseBox } from '../lib/map/nearby';
import { syncZoom } from '../lib/map/zoom';
import { useMapView } from '../lib/mapViewState';
import { Link } from '../lib/navigation';
import { PROVINCES_ROUTE, sectionForType, type Route } from '../lib/route';
import { formatClockTr } from '../lib/turkish';
import { strings } from '../strings';
import { listTags, withVisitsMeta } from './recordText';

const BODY_MUTED = 'font-sans text-body text-ink-muted';
const PRIMARY_BUTTON =
  'flex min-h-touch w-full items-center justify-center rounded-full bg-accent px-margin font-sans text-body font-semibold text-on-accent';
const TEXT_BUTTON = 'inline-flex min-h-touch-min min-w-touch-min items-center font-sans text-body font-semibold text-accent';
const TEXT_LINK = 'mt-2 inline-flex min-h-touch items-center font-sans text-body font-semibold text-accent';

function provinceName(plate: number): string {
  return provinces.find((province) => province.plate === plate)?.name ?? String(plate);
}

function recordRoute(entry: NearbyRecord | DiscoverRecord): Route {
  return { name: 'record', plate: entry.plate, type: entry.type, id: entry.record.id };
}

const itemKey = ({ entry: { type, record } }: NearbyItem) => entryKey(type, record.id);

// Haritanın bellekteki kimliği ve kayıtlarını seçen her şey: biri değişince yaklaşma ve seçim boşalır.
const MAP_ID = 'yakinimda';
const mapContext = (radiusKm: number, { kind, status }: NearbyFilters) => `${radiusKm}/${kind}/${status}`;

// "Yakınımda": konuma en yakın yer ve mekânlar, il sınırına bakılmadan. Üst düzey ekran; geri düğmesi yok.
export function NearbyScreen() {
  const location = useLocation();
  const { journal } = useJournal();
  const { position } = location;
  const countRef = useRef<HTMLDivElement>(null);
  // Dokunulan düğme kaybolur; odak, liste boşken de ekranda olan sonuç sayısına alınır.
  const resetFilters = () => {
    location.resetFilters();
    countRef.current?.focus();
  };
  const items = position ? filterNearby(nearbyRecords(position, location.radiusKm), journal, location.filters) : [];
  return (
    <Screen nav="nearby">
      <ScreenHeader back={false}>
        <div>
          {/* Canlı bölge: ekranla birlikte gelir ve konum yokken boştur; ilk sayı da, süzgeç ya da yarıçapla değişen
              sayı da değişiklik olarak okunur. Aralık sayıyla birlikte içeridedir: boşken başlık aşağı kaymaz. */}
          <div ref={countRef} tabIndex={-1} aria-live="polite" className="outline-none">
            {position ? (
              <div className="pb-2.5">
                <LabelLine>{strings.nearby.countLabel(location.radiusKm, items.length)}</LabelLine>
              </div>
            ) : null}
          </div>
          <h1 className="font-serif text-title font-semibold text-ink">{strings.nearby.title}</h1>
        </div>
      </ScreenHeader>
      <DailyRecord />
      {position ? (
        <NearbyList location={location} position={position} items={items} onResetFilters={resetFilters} />
      ) : (
        <NoPosition location={location} />
      )}
    </Screen>
  );
}

// Günün kaydı: konumdan bağımsız tek satır; sonuç sayısına ve süzgeçlere girmez.
function DailyRecord() {
  const daily = recordOfTheDay(todayIso(new Date()));
  if (!daily) {
    return null;
  }
  return (
    <section className="pb-5">
      <div className="px-margin pb-2">
        <LabelLine>{strings.discover.dailyLabel}</LabelLine>
      </div>
      <ul aria-label={strings.discover.dailyListLabel} className="border-y border-divider">
        <RecordRow
          to={recordRoute(daily)}
          name={daily.record.name}
          icon={<RecordIcon found={daily} />}
          meta={strings.search.rowMeta(strings.sections[sectionForType(daily.type)], provinceName(daily.plate))}
          markable
        />
      </ul>
    </section>
  );
}

interface NearbyListProps {
  location: LocationApi;
  position: LocationPosition;
  items: NearbyItem[];
  onResetFilters: () => void;
}

function NearbyList({ location, position, items, onResetFilters }: NearbyListProps) {
  const { nearbyView, setNearbyView, zooms, setZoom } = useMapView();
  const toggleRef = useRef<HTMLButtonElement>(null);
  const showsMap = nearbyView === 'map' && items.length > 0;
  const zoom = zooms[MAP_ID];
  // Harita çizilmezken de yarıçap ve çip değişimi yaklaşmayı boşaltır; değer geri alınınca eskisi dirilmesin.
  useEffect(() => {
    if (!showsMap && zoom !== undefined) {
      setZoom(MAP_ID, syncZoom(zoom, mapContext(location.radiusKm, location.filters), items.map(itemKey)));
    }
  });
  return (
    <>
      <RadiusPicker location={location} />
      <FilterPicker location={location} />
      <div className="px-margin pb-4">
        <ViewToggle value={nearbyView} onChange={setNearbyView} ref={toggleRef} />
      </div>
      <PositionLine location={location} position={position} />
      {items.length === 0 ? (
        isDefaultFilters(location.filters) ? (
          <EmptyRadius position={position} />
        ) : (
          <EmptyFiltered onReset={onResetFilters} />
        )
      ) : showsMap ? (
        <NearbyMap location={location} position={position} items={items} toggleRef={toggleRef} />
      ) : (
        <ul aria-label={strings.nearby.listLabel} className="border-t border-divider">
          {items.map((item) => (
            <NearbyRow key={itemKey(item)} item={item} />
          ))}
        </ul>
      )}
      <footer className="px-margin pt-4 pb-margin">
        <p className="font-sans text-meta text-ink-muted">{strings.nearby.straightLine}</p>
      </footer>
    </>
  );
}

// Listenin satırı; haritada seçili kayıt da budur.
function NearbyRow({ item: { entry, distanceKm } }: { item: NearbyItem }) {
  const { journal } = useJournal();
  return (
    <RecordRow
      to={recordRoute(entry)}
      name={entry.record.name}
      icon={<RecordIcon found={entry} />}
      tags={listTags(entry, todayIso(new Date()))}
      meta={withVisitsMeta(
        visitCount(journal, entry.type, entry.record.id),
        strings.nearby.rowMeta(
          formatDistance(distanceKm),
          provinceName(entry.plate),
          strings.sections[sectionForType(entry.type)],
        ),
      )}
      text={entry.record.why}
      markable
    />
  );
}

interface NearbyMapProps {
  location: LocationApi;
  position: LocationPosition;
  items: NearbyItem[];
  toggleRef: RefObject<HTMLButtonElement | null>;
}

// Listedeki kayıtların haritası. Konumu ekran verir; harita konum istemez, yenilemez.
function NearbyMap({ location: { radiusKm, filters }, position, items, toggleRef }: NearbyMapProps) {
  const points = toMapItems(items.map(({ entry }) => entry.record), ({ id }) => id).items;
  return (
    <MapView
      mapId={MAP_ID}
      contextKey={mapContext(radiusKm, filters)}
      entries={items.map((item) => ({ ...item, plate: item.entry.plate, found: item.entry }))}
      renderRow={(item) => <NearbyRow item={item} />}
      baseBox={nearbyBaseBox(position, points)}
      frame={NEARBY_FRAME}
      ground={{ type: 'auto' }}
      baseButton={{ label: strings.mapView.showAll }}
      circle={{ center: position, radiusKm }}
      position={position}
      returnFocusRef={toggleRef}
    />
  );
}

// Yarıçap seçimi: etiket görünümünde dört düğme; seçim geçmişe giriş eklemez, yalnızca bellekte durur.
function RadiusPicker({ location }: { location: LocationApi }) {
  return (
    <div className="px-margin pb-4">
      <ChipGroup label={strings.nearby.radiusLabel}>
        {RADIUS_OPTIONS.map((radiusKm) => (
          <Chip key={radiusKm} selected={radiusKm === location.radiusKm} onClick={() => location.setRadius(radiusKm)}>
            {strings.nearby.radiusOption(radiusKm)}
          </Chip>
        ))}
      </ChipGroup>
    </div>
  );
}

function kindLabel(kind: NearbyFilters['kind']): string {
  return kind === 'all' ? strings.search.allKinds : strings.sections[sectionForType(kind)];
}

// Tür ve durum süzgeci; yarıçap gibi yalnızca bellekte durur.
function FilterPicker({ location }: { location: LocationApi }) {
  const { filters } = location;
  return (
    <div className="flex flex-col gap-3 px-margin pb-4">
      <ChipGroup label={strings.search.kindLabel}>
        {NEARBY_KINDS.map((kind) => (
          <Chip key={kind} selected={kind === filters.kind} onClick={() => location.setKind(kind)}>
            {kindLabel(kind)}
          </Chip>
        ))}
      </ChipGroup>
      <ChipGroup label={strings.search.statusLabel}>
        {NEARBY_STATUSES.map((status) => (
          <Chip key={status} selected={status === filters.status} onClick={() => location.setStatus(status)}>
            {strings.nearby.statuses[status]}
          </Chip>
        ))}
      </ChipGroup>
    </div>
  );
}

// Konumun ne zaman alındığı, yenileme ve yaklaşık konum uyarısı.
function PositionLine({ location, position }: { location: LocationApi; position: LocationPosition }) {
  const time = formatClockTr(position.at);
  let line;
  if (location.status === 'locating') {
    line = (
      <p role="status" className={BODY_MUTED}>
        {strings.nearby.refreshing}
      </p>
    );
  } else if (location.status === 'ready') {
    line = (
      <p className={`flex flex-wrap items-center gap-x-inline ${BODY_MUTED}`}>
        <span>{strings.nearby.lastFix(time)}</span>
        <button type="button" onClick={location.refresh} className={TEXT_BUTTON}>
          {strings.nearby.refresh}
        </button>
      </p>
    );
  } else {
    line = (
      <p className={`flex flex-wrap items-center gap-x-inline ${BODY_MUTED}`}>
        <span>{strings.nearby.refreshFailed(time)}</span>
        <button type="button" onClick={location.refresh} className={TEXT_BUTTON}>
          {strings.nearby.retry}
        </button>
      </p>
    );
  }
  return (
    <div className="px-margin pb-4">
      {line}
      {position.accuracy > COARSE_ACCURACY_M ? <p className={BODY_MUTED}>{strings.nearby.coarse}</p> : null}
    </div>
  );
}

// Süzgeç açıkken liste boş: yarıçapta kayıt olmasa da önce süzgeç sıfırlanır.
function EmptyFiltered({ onReset }: { onReset: () => void }) {
  return (
    <section className="border-t border-divider px-margin pt-5">
      <h2 className="font-serif text-item font-semibold text-ink">{strings.nearby.emptyFiltered}</h2>
      <button type="button" onClick={onReset} className={TEXT_LINK}>
        {strings.search.resetFilters}
      </button>
    </section>
  );
}

function EmptyRadius({ position }: { position: LocationPosition }) {
  const nearest = nearestRecord(position);
  return (
    <section className="border-t border-divider px-margin pt-5">
      <h2 className="font-serif text-item font-semibold text-ink">{strings.nearby.emptyTitle}</h2>
      <p className={`mt-2 ${BODY_MUTED}`}>{strings.nearby.emptyBody}</p>
      {nearest ? (
        <Link to={recordRoute(nearest.entry)} className={TEXT_LINK}>
          {strings.nearby.nearest(nearest.entry.record.name, formatDistance(nearest.distanceKm))}
        </Link>
      ) : null}
    </section>
  );
}

// Konum yokken: izin, konum servisi ya da hata durumu.
function NoPosition({ location }: { location: LocationApi }) {
  switch (location.status) {
    case 'idle':
    case 'ready':
      // Açılış yoklaması sürerken durum yazılmaz: bir durum bir an görünüp kaybolmasın.
      return null;
    case 'locating':
      return (
        <p role="status" className={`px-margin pt-2 ${BODY_MUTED}`}>
          {strings.nearby.locating}
        </p>
      );
    case 'prompt':
    case 'denied':
    case 'off':
    case 'error': {
      const text = strings.nearby[location.status];
      const firstTime = location.status === 'prompt';
      return (
        <section className="px-margin pt-2">
          {/* Çizim yalnızca konum daha istenmemişken; izin ve konum hatalarında yok. */}
          {firstTime ? <EmptyArt name="nearby" /> : null}
          <h2 className={`${firstTime ? 'mt-3 ' : ''}font-serif text-item font-semibold text-ink`}>{text.title}</h2>
          <p className={`mt-2 ${BODY_MUTED}`}>{text.body}</p>
          <button type="button" onClick={location.request} className={`mt-5 ${PRIMARY_BUTTON}`}>
            {text.action}
          </button>
          <Link to={PROVINCES_ROUTE} className={TEXT_LINK}>
            {strings.nearby.goToProvinces}
          </Link>
        </section>
      );
    }
  }
}
