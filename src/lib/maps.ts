// Google Haritalar bağlantıları (resmî "Maps URLs" arama ve yol tarifi biçimleri; API anahtarı gerekmez) ve
// herhangi bir harita uygulamasının açabildiği ortak konum adresi. Uygulama bu adreslere istek yapmaz; bağlantı dokunulunca dış uygulamada ya da yeni sekmede açılır.
import type { Coordinates } from './distance.ts';

const MAPS_SEARCH_BASE = 'https://www.google.com/maps/search/?api=1&query=';
const MAPS_DIRECTIONS_BASE = 'https://www.google.com/maps/dir/?api=1&destination=';

// "Merkez" ilçesi aramaya bir şey katmadığı için sorguya yazılmaz.
const CENTRAL_DISTRICT = 'Merkez';

export function buildMapsSearchUrl(query: string): string {
  return MAPS_SEARCH_BASE + encodeURIComponent(query);
}

// Yol tarifi: yalnızca varış noktası verilir. Başlangıç (origin) bilerek yoktur; Google Haritalar
// cihazın kendi konumunu kullanır, uygulamanın bildiği konum bağlantıya hiç yazılmaz.
// Ulaşım türü (travelmode) da verilmez; seçim Haritalar'a bırakılır.
export function buildMapsDirectionsUrl(query: string): string {
  return MAPS_DIRECTIONS_BASE + encodeURIComponent(query);
}

// Çok duraklı bağlantının taşıdığı en çok durak: varış ve 9 ara durak (Google'ın sınırı; mobil tarayıcıda 3 ara durak).
export const MAX_STOPS_PER_LINK = 10;

// Rotanın bir bölümü, verilen durak sırasıyla: sonuncusu varış, öncekiler ara duraktır. fromFirst: ilk durak başlangıçtır;
// değilse başlangıç yazılmaz ve Google Haritalar cihazın kendi konumunu kullanır. Yalnızca durakların koordinatı yazılır;
// uygulamanın bildiği konum bu işleve verilmez.
export function buildMapsRouteUrl(stops: readonly Coordinates[], fromFirst: boolean): string {
  const points = stops.map(mapsPointQuery);
  const origin = fromFirst && points.length > 1 ? points.shift() : undefined;
  const destination = points.pop() ?? '';
  return [
    MAPS_DIRECTIONS_BASE + encodeURIComponent(destination),
    ...(points.length > 0 ? [`waypoints=${encodeURIComponent(points.join('|'))}`] : []),
    ...(origin === undefined ? [] : [`origin=${encodeURIComponent(origin)}`]),
  ].join('&');
}

// Yer ya da mekân için arama metni: "<ad>, <ilçe>, <il>"; ilçe Merkez ise ya da yoksa atlanır.
export function mapsQueryFor(record: { name: string; district?: string }, provinceName: string): string {
  const parts = [record.name];
  if (record.district !== undefined && record.district !== CENTRAL_DISTRICT) {
    parts.push(record.district);
  }
  parts.push(provinceName);
  return parts.join(', ');
}

// Kendi eklediğin yer için arama metni yalnızca koordinattır: adı Google'da bulunmaz, bağlantıya yazılmaz.
export function mapsPointQuery({ lat, lon }: Coordinates): string {
  return `${coordinateText(lat)},${coordinateText(lon)}`;
}

// En çok 6 ondalık (yaklaşık 10 cm); sondaki sıfırlar yazılmaz, bu yuvarlamadan sonra üstel yazım çıkmaz.
function coordinateText(value: number): string {
  return String(Number(value.toFixed(6)));
}

// Adın içindeki parantez etiketi erken kapatmasın: encodeURIComponent'in olduğu gibi bıraktığı ' ( ) da kodlanır.
// Kullanıcının yazdığı adda yarım kalmış emoji (tek vekil birimi) olabilir; encodeURIComponent onda hata verir.
function encodeLabel(name: string): string {
  return encodeURIComponent(name.replace(/\p{Surrogate}/gu, '\ufffd')).replace(/['()]/g, (sign) => `%${sign.charCodeAt(0).toString(16)}`);
}

// Ortak konum adresi: hangi uygulamada açılacağını Android sorar. Yalnızca kaydın koordinatı ve adı yazılır; uygulamanın
// bildiği konum hiç yazılmaz. Biçimi çevrimdışı denetim de bilir (scripts/lib/offline-check.mjs).
export function buildGeoUri(lat: number, lon: number, name: string): string {
  const point = mapsPointQuery({ lat, lon });
  return `geo:${point}?q=${point}(${encodeLabel(name)})`;
}
