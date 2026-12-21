// Google Haritalar bağlantıları (resmî "Maps URLs" arama ve yol tarifi biçimleri; API anahtarı gerekmez).
// Uygulama bu adrese istek yapmaz; bağlantı dokunulunca dış uygulamada ya da yeni sekmede açılır.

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

// Yer ya da mekân için arama metni: "<ad>, <ilçe>, <il>"; ilçe Merkez ise atlanır.
export function mapsQueryFor(record: { name: string; district: string }, provinceName: string): string {
  const parts = [record.name];
  if (record.district !== CENTRAL_DISTRICT) {
    parts.push(record.district);
  }
  parts.push(provinceName);
  return parts.join(', ');
}
