import { distanceKm, formatDistance, type Coordinates } from '../../lib/distance';
import { buildGeoUri, buildMapsDirectionsUrl, buildMapsSearchUrl } from '../../lib/maps';
import { strings } from '../../strings';

const EXTERNAL_BUTTON_CLASS =
  'flex min-h-touch w-full items-center justify-center rounded-full px-margin font-sans text-body font-semibold';

interface MapsButtonsProps {
  name: string;
  // Google Haritalar'a yazılan metin: atlas kaydında ad, ilçe ve il; kendi eklediğin yerde yalnızca koordinat.
  query: string;
  lat: number | null;
  lon: number | null;
}

// "Haritalar'da aç" ve altında "Yol tarifi": iki dış bağlantı; WebView'de sistem Google Haritalar'ı açar, tarayıcıda yeni
// sekme açılır. Atlas kaydında arama metni adla çalıştığı için koordinat olmasa da görünürler.
// Yol tarifinde başlangıç verilmez; Haritalar cihazın kendi konumunu kullanır.
// "Başka harita uygulamasında aç" koordinatla çalışır; koordinatı olmayan kayıtta çizilmez.
export function MapsButtons({ name, query, lat, lon }: MapsButtonsProps) {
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

interface DistanceLineProps {
  // Bellekteki konum; kayıt ekranı verir (konum katmanını yalnızca ekranlar okur).
  position: Coordinates | null;
  lat: number | null;
  lon: number | null;
}

// "Kuş uçuşu 2,3 km": yalnızca bellekte konum ve kayıtta koordinat varsa.
export function DistanceLine({ position, lat, lon }: DistanceLineProps) {
  if (position === null || lat === null || lon === null) {
    return null;
  }
  return <p className="font-sans text-body text-ink-muted">{strings.record.distance(formatDistance(distanceKm(position, { lat, lon })))}</p>;
}
