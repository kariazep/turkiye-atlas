import { useRef, useState, type RefObject } from 'react';
import { Chip, ChipGroup } from '../components/Chip';
import { EmptyArt } from '../components/EmptyArt';
import { JournalNotice } from '../components/JournalNotice';
import { EmptyFiltered, KindStatusChips } from '../components/KindStatusChips';
import { useMapZoom } from '../components/map/useMapZoom';
import { MapView } from '../components/MapView';
import { PhoneSettingsButton } from '../components/PhoneSettingsButton';
import { RecordIcon } from '../components/RecordIcon';
import { RecordRow } from '../components/RecordRow';
import { LabelLine, Screen, ScreenHeader } from '../components/Screen';
import { ViewToggle } from '../components/ViewToggle';
import { SECONDARY_BUTTON } from '../components/buttonClasses';
import { atlasByPlate } from '../data/atlas/index.ts';
import {
  NEARBY_KINDS,
  NEARBY_STATUSES,
  currentPlate,
  filterNearby,
  isDefaultFilters,
  nearbyRecords,
  nearestRecord,
  unlocatedVenueCount,
  type NearbyFilters,
  type NearbyItem,
  type NearbyRecord,
} from '../data/atlas/nearby';
import { WITH_APPROXIMATE, isApproximate } from '../data/atlas/position';
import { provinces } from '../data/provinces';
import { provinceAt } from '../data/turkeyMap';
import { recordOfTheDay, type DiscoverRecord } from '../lib/discover';
import { formatDistance } from '../lib/distance';
import { entryKey, todayIso, visitCount } from '../lib/journal/model';
import { useJournal } from '../lib/journal/react';
import { COARSE_ACCURACY_M, RADIUS_OPTIONS, type LocationPosition } from '../lib/location/controller';
import { useLocation, type LocationApi } from '../lib/location/react';
import { recordPoints } from '../lib/map/items';
import { NEARBY_FRAME, nearbyBaseBox } from '../lib/map/nearby';
import { useMapView } from '../lib/mapViewState';
import { Link } from '../lib/navigation';
import { platformPhoneSettings, type PhoneSettingsApi } from '../lib/phoneSettings/plugin';
import { PROVINCES_ROUTE, sectionForType, type Route } from '../lib/route';
import { formatClockTr } from '../lib/turkish';
import { useAtlas } from '../lib/useAtlas';
import { strings } from '../strings';
import { listTags, withOwnMeta, withVisitsMeta } from './recordText';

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
// phoneSettings: telefonun ayar eklentisi; testler taklidini verir. null ise (tarayıcı) ayar düğmesi çizilmez.
export function NearbyScreen({ phoneSettings = platformPhoneSettings() }: { phoneSettings?: PhoneSettingsApi | null }) {
  const location = useLocation();
  const { journal } = useJournal();
  const source = useAtlas();
  const { position } = location;
  const countRef = useRef<HTMLDivElement>(null);
  // Dokunulan düğme kaybolur; odak, liste boşken de ekranda olan sonuç sayısına alınır.
  const resetFilters = () => {
    location.resetFilters();
    countRef.current?.focus();
  };
  const items = position
    ? filterNearby(nearbyRecords(position, location.radiusKm, source, WITH_APPROXIMATE), journal, location.filters)
    : [];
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
      {/* Açılış ekranı: kayıtları ilgilendiren uyarı, Defterim'e girilmese de görülür. */}
      <JournalNotice seriousOnly />
      {/* Konum varken sonuçlar öne gelir, günün kaydı onların altındadır; yokken üstte durur. */}
      {position ? (
        <>
          <NearbyList location={location} position={position} items={items} onResetFilters={resetFilters} />
          <DailyRecord />
        </>
      ) : (
        <>
          <DailyRecord />
          <NoPosition location={location} phoneSettings={phoneSettings} />
        </>
      )}
    </Screen>
  );
}

// Günün kaydı: konumdan bağımsız tek satır; sonuç sayısına ve süzgeçlere girmez.
function DailyRecord() {
  const { journal } = useJournal();
  const daily = recordOfTheDay(todayIso(new Date()), atlasByPlate, journal.closed);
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
  const { nearbyView, setNearbyView } = useMapView();
  const toggleRef = useRef<HTMLButtonElement>(null);
  const showsMap = nearbyView === 'map' && items.length > 0;
  // Son sonuçlanan yenileme başarısızsa liste eski konuma göredir: konum satırı, alttaki yerine ek olarak sonuçların
  // üstünde de durur. Yeni deneme sürerken de kalır; olağan yenilemede çıkmaz, liste yerinden oynamaz.
  const refreshing = location.status === 'locating';
  const failed = !refreshing && location.status !== 'ready';
  const [lastFailed, setLastFailed] = useState(failed);
  if (!refreshing && failed !== lastFailed) {
    setLastFailed(failed);
  }
  const stale = refreshing ? lastFailed : failed;
  // Harita çizilmezken de yarıçap ve çip değişimi yaklaşmayı boşaltır.
  useMapZoom(MAP_ID, mapContext(location.radiusKm, location.filters), items.map(itemKey));
  return (
    <>
      <RadiusPicker location={location} />
      <KindStatusChips
        filters={location.filters}
        kinds={NEARBY_KINDS}
        statuses={NEARBY_STATUSES}
        onKind={location.setKind}
        onStatus={location.setStatus}
        singleRow
      />
      <div className="px-margin pb-4">
        <ViewToggle value={nearbyView} onChange={setNearbyView} ref={toggleRef} />
      </div>
      {stale ? (
        <div className="px-margin pb-4">
          <PositionLine location={location} position={position} announce />
        </div>
      ) : null}
      {items.length === 0 ? (
        // Süzgeç açıkken, yarıçapta kayıt olmasa da önce süzgeç sıfırlanır.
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
      {location.filters.kind === 'yer' ? null : <UnlocatedVenues position={position} />}
      <footer className="px-margin pt-4 pb-margin">
        {/* "Yenileniyor" iki yerde çizilirken yalnız üstteki duyurulur. */}
        <PositionLine location={location} position={position} announce={!stale} />
        {position.accuracy > COARSE_ACCURACY_M ? <p className={BODY_MUTED}>{strings.nearby.coarse}</p> : null}
        <p className="font-sans text-meta text-ink-muted not-first:mt-2">{strings.nearby.straightLine}</p>
      </footer>
    </>
  );
}

// Bulunulan ilin haritada yeri olmayan mekânları Yakınımda'ya giremez: kaç tane olduğu söylenir, ilin mekân listesine
// gidilir. Yarıçapa ve durum süzgecine bakmaz; tür süzgeci "Gezilecek" iken çizilmez.
function UnlocatedVenues({ position }: { position: LocationPosition }) {
  const source = useAtlas();
  const plate = currentPlate(position, source, provinceAt);
  const count = plate === null ? 0 : unlocatedVenueCount(plate, source, WITH_APPROXIMATE);
  if (plate === null || count === 0) {
    return null;
  }
  return (
    <div className="px-margin pt-2">
      <Link to={{ name: 'province', plate, section: 'mekanlar' }} className={TEXT_LINK}>
        {strings.nearby.unlocatedVenues(provinceName(plate), count)}
      </Link>
    </div>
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
      meta={withOwnMeta(
        entry.record,
        withVisitsMeta(
          visitCount(journal, entry.type, entry.record.id),
          strings.nearby.rowMeta(
            formatDistance(distanceKm),
            provinceName(entry.plate),
            strings.sections[sectionForType(entry.type)],
            isApproximate(entry.record),
          ),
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
  const points = recordPoints(items.map(({ entry }) => entry), WITH_APPROXIMATE);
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

interface PositionLineProps {
  location: LocationApi;
  position: LocationPosition;
  // "Konum yenileniyor…" durum olarak duyurulsun mu.
  announce: boolean;
}

// Konumun ne zaman alındığı ve yenileme.
function PositionLine({ location, position, announce }: PositionLineProps) {
  const time = formatClockTr(position.at);
  if (location.status === 'locating') {
    return (
      <p role={announce ? 'status' : undefined} className={BODY_MUTED}>
        {strings.nearby.refreshing}
      </p>
    );
  }
  const ready = location.status === 'ready';
  return (
    <p className={`flex flex-wrap items-center gap-x-inline ${BODY_MUTED}`}>
      <span>{ready ? strings.nearby.lastFix(time) : strings.nearby.refreshFailed(time)}</span>
      <button type="button" onClick={location.refresh} className={TEXT_BUTTON}>
        {ready ? strings.nearby.refresh : strings.nearby.retry}
      </button>
    </p>
  );
}

function EmptyRadius({ position }: { position: LocationPosition }) {
  const nearest = nearestRecord(position, useAtlas(), WITH_APPROXIMATE);
  return (
    <section className="border-t border-divider px-margin pt-5">
      <h2 className="font-serif text-item font-semibold text-ink">{strings.nearby.emptyTitle}</h2>
      <p className={`mt-2 ${BODY_MUTED}`}>{strings.nearby.emptyBody}</p>
      {nearest ? (
        <Link to={recordRoute(nearest.entry)} className={TEXT_LINK}>
          {strings.nearby.nearest(nearest.entry.record.name, formatDistance(nearest.distanceKm), isApproximate(nearest.entry.record))}
        </Link>
      ) : null}
    </section>
  );
}

// Konum yokken: izin, konum servisi ya da hata durumu.
function NoPosition({ location, phoneSettings }: { location: LocationApi; phoneSettings: PhoneSettingsApi | null }) {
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
      // İzin ya da konum servisi kapalıyken telefonda ilk yol ayar sayfasıdır; yeniden deneme ikinci düğme olur.
      const settingsStatus = location.status === 'denied' || location.status === 'off' ? location.status : null;
      const settings = settingsStatus === null ? null : phoneSettings;
      return (
        <section className="px-margin pt-2">
          {/* Çizim yalnızca konum daha istenmemişken; izin ve konum hatalarında yok. */}
          {firstTime ? <EmptyArt name="nearby" /> : null}
          <h2 className={`${firstTime ? 'mt-3 ' : ''}font-serif text-item font-semibold text-ink`}>{text.title}</h2>
          <p className={`mt-2 ${BODY_MUTED}`}>{settings && settingsStatus === 'off' ? strings.nearby.off.phoneBody : text.body}</p>
          {settings && settingsStatus ? (
            <PhoneSettingsButton key={settingsStatus} status={settingsStatus} settings={settings} className={`mt-5 ${PRIMARY_BUTTON}`} />
          ) : null}
          <button type="button" onClick={location.request} className={settings ? `mt-3 ${SECONDARY_BUTTON}` : `mt-5 ${PRIMARY_BUTTON}`}>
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
