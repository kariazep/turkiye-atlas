import { RecordIcon } from '../components/RecordIcon';
import { LabelLine, Screen, ScreenHeader } from '../components/Screen';
import { Tag } from '../components/Tag';
import { findRecord, foodsForVenue, getAtlas } from '../data/atlas/lookup';
import type { AtlasFood, ProvinceRecords, Venue } from '../data/atlas/types';
import type { Province } from '../data/provinces';
import { getSourceRegistry } from '../data/sources';
import { distanceKm, formatDistance } from '../lib/distance';
import { useLocation } from '../lib/location/react';
import { entryKey, isOwnKey, todayIso } from '../lib/journal/model';
import { buildGeoUri, buildMapsDirectionsUrl, buildMapsSearchUrl, mapsQueryFor } from '../lib/maps';
import { Link } from '../lib/navigation';
import { buildIssueUrl } from '../lib/report';
import { sectionForType, type RecordType } from '../lib/route';
import { toUpperTr } from '../lib/turkish';
import { strings } from '../strings';
import { FoodDetails } from './record/FoodDetails';
import { FoodLayers } from './record/FoodLayers';
import { Freshness } from './record/Freshness';
import { JournalSection } from './record/JournalSection';
import { ListsSection } from './record/ListsSection';
import { MatchSection } from './record/MatchSection';
import { OwnRecord } from './record/OwnRecord';
import { PlaceFacts } from './record/PlaceFacts';
import { RecordTags } from './record/RecordTags';
import { RelatedRecords } from './record/RelatedRecords';
import { SourceList } from './record/SourceList';
import { foodDetailMeta, placeMeta, venueDetailMeta } from './recordText';

interface RecordScreenProps {
  province: Province;
  type: RecordType;
  id: string;
}

// Kayıt ayrıntısı: yer, lezzet ve mekân tek ekranda. İsteğe bağlı parçalar yalnızca kayıtta verisi varsa görünür.
export function RecordScreen({ province, type, id }: RecordScreenProps) {
  return isOwnKey(entryKey(type, id)) ? (
    <OwnRecord province={province} type={type} id={id} />
  ) : (
    <AtlasRecord province={province} type={type} id={id} />
  );
}

function AtlasRecord({ province, type, id }: RecordScreenProps) {
  const atlas = getAtlas(province.plate);
  const found = atlas ? findRecord(atlas, type, id) : undefined;
  if (!atlas || !found) {
    return <NotFound province={province} type={type} />;
  }

  const { record } = found;
  const today = todayIso(new Date());
  const label = `${toUpperTr(province.name)}${strings.separator}${toUpperTr(strings.sections[sectionForType(type)])}`;

  let meta: string;
  let text: string | undefined;
  switch (found.type) {
    case 'yer':
      meta = placeMeta(found.record);
      text = found.record.why;
      break;
    case 'lezzet':
      meta = foodDetailMeta(found.record);
      text = found.record.description;
      break;
    case 'mekan':
      meta = venueDetailMeta(found.record);
      text = found.record.why;
      break;
  }

  return (
    <Screen>
      <ScreenHeader>
        <LabelLine>{label}</LabelLine>
        <h1 className="font-serif text-heading font-semibold text-ink wrap-anywhere">{record.name}</h1>
        <div className="flex flex-wrap items-center gap-x-inline gap-y-1.5">
          <div className="flex min-w-0 items-start gap-inline">
            <RecordIcon found={found} kindInText />
            <p className="min-w-0 font-sans text-meta text-ink-muted">{meta}</p>
          </div>
          <RecordTags found={found} today={today} />
        </div>
        {record.status ? (
          <div>
            <Tag tone="accent">{strings.record.statuses[record.status]}</Tag>
          </div>
        ) : null}
      </ScreenHeader>
      <div className="flex flex-col gap-5 px-margin">
        {record.hook ? <p className="font-serif text-hook text-ink italic">{record.hook}</p> : null}
        {found.type === 'yer' ? <PlaceFacts place={found.record} /> : null}
        {found.type === 'mekan' ? (
          <div>
            <p className="font-sans text-label font-semibold tracking-label text-ink-muted">
              {strings.record.addressLabel}
            </p>
            <p className="mt-1 font-sans text-body text-ink">{found.record.address}</p>
          </div>
        ) : null}
        {text === undefined ? null : <p className="font-sans text-body text-ink">{text}</p>}
        {found.type === 'lezzet' ? <FoodDetails food={found.record} /> : null}
        {found.type !== 'lezzet' ? <DistanceLine lat={found.record.lat} lon={found.record.lon} /> : null}
        {found.type !== 'lezzet' ? (
          <MapsButtons
            name={record.name}
            query={mapsQueryFor(found.record, province.name)}
            lat={found.record.lat}
            lon={found.record.lon}
          />
        ) : null}
        <JournalSection type={type} id={id} />
        <ListsSection type={type} id={id} />
      </div>
      {found.type === 'lezzet' ? <FoodVenues plate={province.plate} atlas={atlas} food={found.record} /> : null}
      {found.type === 'mekan' ? <VenueFoods plate={province.plate} atlas={atlas} venue={found.record} /> : null}
      {found.type !== 'lezzet' ? <RelatedRecords entry={{ ...found, plate: province.plate }} /> : null}
      <footer className="mx-margin mt-8 border-t border-divider pt-4 pb-margin font-sans text-meta text-ink-muted">
        <SourceList record={record} registry={getSourceRegistry()} />
        <Freshness found={found} today={today} />
        <a
          href={buildIssueUrl(province.name, record)}
          target="_blank"
          rel="noopener noreferrer"
          className="mt-1 inline-flex min-h-touch-min items-center font-semibold text-accent active:bg-paper-alt"
        >
          {strings.record.reportIssue}
        </a>
      </footer>
    </Screen>
  );
}

const EXTERNAL_BUTTON_CLASS =
  'flex min-h-touch w-full items-center justify-center rounded-full px-margin font-sans text-body font-semibold';

// "Haritalar'da aç" ve altında "Yol tarifi": iki dış bağlantı; WebView'de sistem Google Haritalar'ı açar,
// tarayıcıda yeni sekme açılır. Arama metni adla çalıştığı için kayıtta koordinat olmasa da görünürler.
// Yol tarifinde başlangıç verilmez; Haritalar cihazın kendi konumunu kullanır.
// "Başka harita uygulamasında aç" koordinatla çalışır; koordinatı olmayan kayıtta çizilmez.
interface MapsButtonsProps {
  name: string;
  query: string;
  lat: number | null;
  lon: number | null;
}

function MapsButtons({ name, query, lat, lon }: MapsButtonsProps) {
  return (
    <div className="flex flex-col gap-2">
      <a
        href={buildMapsSearchUrl(query)}
        target="_blank"
        rel="noopener noreferrer"
        aria-label={strings.record.openInMapsLabel(name)}
        className={`${EXTERNAL_BUTTON_CLASS} bg-accent text-on-accent`}
      >
        {strings.record.openInMaps}
      </a>
      <a
        href={buildMapsDirectionsUrl(query)}
        target="_blank"
        rel="noopener noreferrer"
        aria-label={strings.record.directionsLabel(name)}
        className={`${EXTERNAL_BUTTON_CLASS} border border-accent bg-transparent text-accent active:bg-paper-alt`}
      >
        {strings.record.directions}
      </a>
      {lat !== null && lon !== null ? (
        <a
          href={buildGeoUri(lat, lon, name)}
          target="_blank"
          rel="noopener noreferrer"
          aria-label={strings.record.openInOtherMapLabel(name)}
          className={`${EXTERNAL_BUTTON_CLASS} bg-transparent text-center text-accent active:bg-paper-alt`}
        >
          {strings.record.openInOtherMap}
        </a>
      ) : null}
    </div>
  );
}

// "Kuş uçuşu 2,3 km": yalnızca bellekte konum ve kayıtta koordinat varsa. Bu ekran konum istemez.
function DistanceLine({ lat, lon }: { lat: number | null; lon: number | null }) {
  const { position } = useLocation();
  if (position === null || lat === null || lon === null) {
    return null;
  }
  return <p className="font-sans text-body text-ink-muted">{strings.record.distance(formatDistance(distanceKm(position, { lat, lon })))}</p>;
}

// Lezzetten mekâna ve satış yerine; konum yalnızca bellekteyse sıralamada kullanılır.
function FoodVenues({ plate, atlas, food }: { plate: number; atlas: ProvinceRecords; food: AtlasFood }) {
  const { position } = useLocation();
  return <FoodLayers plate={plate} atlas={atlas} food={food} position={position} />;
}

// Mekândan lezzete: "Ne yenir" etiketleri; satış yerinde "Ne alınır".
function VenueFoods({ plate, atlas, venue }: { plate: number; atlas: ProvinceRecords; venue: Venue }) {
  const foods = foodsForVenue(atlas, venue);
  const title = venue.role === 'satis' ? strings.record.whatToBuy : strings.record.whatToEat;
  return (
    <MatchSection title={title}>
      <ul aria-label={title} className="mt-3 flex flex-wrap gap-2 px-margin">
        {foods.map((food) => (
          <li key={food.id}>
            <Link
              to={{ name: 'record', plate, type: 'lezzet', id: food.id }}
              className="flex min-h-touch-min items-center rounded-full border border-ink px-3.5 font-sans text-body font-medium text-ink active:bg-paper-alt"
            >
              {food.name}
            </Link>
          </li>
        ))}
      </ul>
    </MatchSection>
  );
}

function NotFound({ province, type }: { province: Province; type: RecordType }) {
  return (
    <Screen>
      <ScreenHeader>
        <h1 className="font-serif text-heading font-semibold text-ink">{strings.record.notFoundTitle}</h1>
      </ScreenHeader>
      <div className="px-margin">
        <p className="font-sans text-body text-ink-muted">{strings.record.notFoundBody}</p>
        <Link
          to={{ name: 'province', plate: province.plate, section: sectionForType(type) }}
          className="mt-2 inline-flex min-h-touch items-center font-sans text-body font-semibold text-accent"
        >
          {strings.record.backToProvince}
        </Link>
      </div>
    </Screen>
  );
}
