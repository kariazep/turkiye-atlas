import { useId, useState } from 'react';
import { MarkCircle } from '../components/Mark';
import { LabelLine, Screen, ScreenHeader } from '../components/Screen';
import { findRecord, foodsForVenue, getAtlas } from '../data/atlas/lookup';
import type { AtlasFile, AtlasFood, AtlasVenue } from '../data/atlas/types';
import type { Province } from '../data/provinces';
import { getSourceRegistry } from '../data/sources';
import { distanceKm, formatDistance } from '../lib/distance';
import { useLocation } from '../lib/location/react';
import { MAX_NOTE_LENGTH, sortedVisits, todayIso, type Visit } from '../lib/journal/model';
import { useJournal } from '../lib/journal/react';
import { buildMapsDirectionsUrl, buildMapsSearchUrl, mapsQueryFor } from '../lib/maps';
import { Link } from '../lib/navigation';
import { buildIssueUrl } from '../lib/report';
import { sectionForType, type RecordType } from '../lib/route';
import { toUpperTr } from '../lib/turkish';
import { strings } from '../strings';
import { FoodDetails } from './record/FoodDetails';
import { FoodLayers } from './record/FoodLayers';
import { Freshness } from './record/Freshness';
import { MatchSection } from './record/MatchSection';
import { PlaceFacts } from './record/PlaceFacts';
import { RecordTags } from './record/RecordTags';
import { SourceList } from './record/SourceList';
import { Tag } from './record/Tag';
import { foodDetailMeta, placeMeta, venueDetailMeta } from './recordText';

interface RecordScreenProps {
  province: Province;
  type: RecordType;
  id: string;
}

// Kayıt ayrıntısı: yer, lezzet ve mekân tek ekranda. İsteğe bağlı parçalar yalnızca kayıtta verisi varsa görünür.
export function RecordScreen({ province, type, id }: RecordScreenProps) {
  const atlas = getAtlas(province.plate);
  const found = atlas ? findRecord(atlas, type, id) : undefined;
  if (!atlas || !found) {
    return <NotFound province={province} type={type} />;
  }

  const { record } = found;
  const today = todayIso(new Date());
  const label = `${toUpperTr(province.name)}${strings.separator}${toUpperTr(strings.sections[sectionForType(type)])}`;

  let meta: string;
  let text: string;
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
          <p className="font-sans text-meta text-ink-muted">{meta}</p>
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
        <p className="font-sans text-body text-ink">{text}</p>
        {found.type === 'lezzet' ? <FoodDetails food={found.record} /> : null}
        {found.type !== 'lezzet' ? <DistanceLine lat={found.record.lat} lon={found.record.lon} /> : null}
        {found.type !== 'lezzet' ? <MapsButtons name={record.name} query={mapsQueryFor(found.record, province.name)} /> : null}
        <MarkSection type={type} id={id} />
      </div>
      {found.type === 'lezzet' ? <FoodVenues plate={province.plate} atlas={atlas} food={found.record} /> : null}
      {found.type === 'mekan' ? <VenueFoods plate={province.plate} atlas={atlas} venue={found.record} /> : null}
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
function MapsButtons({ name, query }: { name: string; query: string }) {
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

const LABEL_CLASS = 'font-sans text-label font-semibold tracking-label text-ink-muted';

// Gittim ya da yedim bölümü: işaretsizken tek dokunuşla işaretler; işaretliyken en yeni ziyaretin tarihi, notu ve kaldırma.
function MarkSection({ type, id }: { type: RecordType; id: string }) {
  const journal = useJournal();
  const visits = sortedVisits(journal.journal, type, id);
  const word = strings.mark.word[type];
  return (
    <section className="border-t border-divider pt-5">
      {visits.length > 0 ? (
        // Tarih değişince en yeni ziyaret başka biri olabilir; not taslağı ona taşınmasın.
        <MarkDetails key={visits[0].index} type={type} id={id} visit={visits[0].visit} word={word} />
      ) : (
        <button
          type="button"
          disabled={journal.status !== 'ready'}
          onClick={() => journal.mark(type, id)}
          className="flex min-h-touch w-full items-center gap-inline text-left active:bg-paper-alt"
        >
          <MarkCircle marked={false} />
          <span className="font-serif text-item font-semibold text-ink">{word}</span>
        </button>
      )}
    </section>
  );
}

function MarkDetails({ type, id, visit, word }: { type: RecordType; id: string; visit: Visit; word: string }) {
  const journal = useJournal();
  const dateId = useId();
  const noteId = useId();
  // Not alanı kendi taslağını tutar: kaydedilen not sondaki boşluklardan arınır, yazarken boşluk kaybolmasın.
  const [draft, setDraft] = useState(visit.note ?? '');
  const [confirming, setConfirming] = useState(false);
  const today = todayIso(new Date());
  return (
    <div className="flex flex-col gap-5">
      <div className="flex min-h-touch items-center gap-inline">
        <MarkCircle marked />
        <span className="font-serif text-item font-semibold text-ink">{word}</span>
      </div>
      <div className="flex flex-col gap-1">
        <label htmlFor={dateId} className={LABEL_CLASS}>
          {strings.mark.dateLabel}
        </label>
        <input
          id={dateId}
          type="date"
          value={visit.date}
          max={today}
          // Boş ya da geçersiz değer denetleyicide yok sayılır; alan kayıtlı tarihi yeniden gösterir.
          onChange={(event) => journal.setDate(type, id, event.target.value)}
          className="min-h-touch w-full border-0 border-b border-divider bg-transparent font-sans text-body text-ink"
        />
      </div>
      <div className="flex flex-col gap-1">
        <label htmlFor={noteId} className={LABEL_CLASS}>
          {strings.mark.noteLabel}
        </label>
        <textarea
          id={noteId}
          rows={3}
          maxLength={MAX_NOTE_LENGTH}
          placeholder={strings.mark.notePlaceholder}
          value={draft}
          onChange={(event) => {
            setDraft(event.target.value);
            journal.setNote(type, id, event.target.value);
          }}
          onBlur={() => {
            void journal.flush();
          }}
          className="w-full border border-divider bg-transparent p-3 font-sans text-body text-ink placeholder:text-ink-muted"
        />
      </div>
      {confirming ? (
        <div className="flex flex-col gap-1">
          <p className="font-sans text-body text-ink">{strings.mark.removeWarning}</p>
          <div className="flex gap-6">
            <button
              type="button"
              onClick={() => journal.unmark(type, id)}
              className="min-h-touch font-sans text-body font-semibold text-accent"
            >
              {strings.mark.removeConfirm}
            </button>
            <button
              type="button"
              onClick={() => setConfirming(false)}
              className="min-h-touch font-sans text-body font-medium text-ink-muted"
            >
              {strings.mark.removeCancel}
            </button>
          </div>
        </div>
      ) : (
        <button
          type="button"
          onClick={() => setConfirming(true)}
          className="min-h-touch self-start font-sans text-body font-semibold text-ink-muted"
        >
          {strings.mark.remove}
        </button>
      )}
    </div>
  );
}

// Lezzetten mekâna ve satış yerine; konum yalnızca bellekteyse sıralamada kullanılır.
function FoodVenues({ plate, atlas, food }: { plate: number; atlas: AtlasFile; food: AtlasFood }) {
  const { position } = useLocation();
  return <FoodLayers plate={plate} atlas={atlas} food={food} position={position} />;
}

// Mekândan lezzete: "Ne yenir" etiketleri; satış yerinde "Ne alınır".
function VenueFoods({ plate, atlas, venue }: { plate: number; atlas: AtlasFile; venue: AtlasVenue }) {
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
