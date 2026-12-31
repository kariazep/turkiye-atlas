// Kayıtların liste ve ayrıntı ekranındaki ek bilgi satırları (saf metin işleri).
import type { RowTag } from '../components/RecordRow';
import { isCentenarian, monthRanges } from '../data/atlas/derive';
import { isOwnRecord, openVenuesForFood, type AtlasRecordRef } from '../data/atlas/lookup';
import { isApproximate } from '../data/atlas/position';
import type { AtlasFood, BuySource, Place, ProvinceRecords, Venue } from '../data/atlas/types';
import { formatDistance } from '../lib/distance';
import { sectionForType, type RankingKind } from '../lib/route';
import type { KindFilter } from '../lib/search';
import { strings } from '../strings';

// Bilinmeyen parça atlanır.
const join = (parts: readonly (string | undefined)[]) => parts.filter((part) => part !== undefined).join(strings.separator);

// Yer: "Kale · Merkez" (liste ve ayrıntıda aynı).
export function placeMeta(place: Place): string {
  return join([strings.placeKinds[place.kind], place.district]);
}

// Lezzet listesi: yalnızca kategori ("Meyve"); tescil etikette yazar.
export function foodListMeta(food: AtlasFood): string {
  return strings.foodCategories[food.category];
}

// Lezzet ayrıntısı: tescil türüyle birlikte, "Meyve · Coğrafi işaretli (menşe adı)".
export function foodDetailMeta(food: AtlasFood): string {
  const parts = [strings.foodCategories[food.category]];
  if (food.registered) {
    parts.push(
      food.registrationType === null
        ? strings.record.registered
        : strings.record.registeredWithType(strings.registrationTypes[food.registrationType]),
    );
  }
  return join(parts);
}

// Mekânın türü; yazılmamışsa satırda yer almaz.
const venueKindText = ({ kind }: Venue) => kind && strings.venueKinds[kind];

// Mekân listesi: "Köfteci · Merkez · Harput köftesi, İçli köfte".
export function venueListMeta(venue: Venue, foods: readonly AtlasFood[]): string {
  const foodNames = foods.length > 0 ? foods.map((food) => food.name).join(strings.listSeparator) : undefined;
  return join([venueKindText(venue), venue.district, foodNames]);
}

// Mekân ayrıntısı: "Tatlıcı · Merkez · 1926'dan beri"; bilinmeyen parça yazılmaz.
export function venueDetailMeta(venue: Venue): string {
  return join([venueKindText(venue), venue.district, venue.founded === undefined ? undefined : strings.record.since(venue.founded)]);
}

// Liste satırının etiketleri; sırası öncelik, tescil ya da "Asırlık", durum, "yeri yaklaşık". "Vakit varsa" ve
// "Meraklısına" yalnızca kayıt sayfasında yazar. today: YYYY-AA-GG.
export function listTags(found: AtlasRecordRef, today: string): RowTag[] {
  const { type, record } = found;
  const tags: RowTag[] = [];
  if (type !== 'mekan' && record.priority === 'mutlaka') {
    tags.push({ text: strings.record.priorities.mutlaka });
  }
  if (type === 'lezzet' && record.registered) {
    tags.push({ text: strings.record.registered });
  }
  if (type === 'mekan' && record.founded !== undefined && isCentenarian(record.founded, today)) {
    tags.push({ text: strings.record.centenarian });
  }
  const place: RowTag[] = isApproximate(record) ? [{ text: strings.record.approximateTag }] : [];
  return [...tags, ...statusTags(found), ...place];
}

// Durumun yazısı: atlasın yazdığı ya da "Kapandı · senin notun".
export function statusText(record: AtlasRecordRef['record']): string | undefined {
  if ('userClosed' in record && record.userClosed) {
    return strings.record.closedNote.tag;
  }
  return record.status && strings.record.statuses[record.status];
}

// Yalnızca durum etiketi, öteki etiketleri çizmeyen satırlar için (Ara, Defterim, gezi, listeler); lezzette yoktur.
export function statusTags({ type, record }: AtlasRecordRef): RowTag[] {
  const text = type === 'lezzet' ? undefined : statusText(record);
  return text === undefined ? [] : [{ text, tone: 'accent' }];
}

// Lezzet satırının altı: "Nerede yenir: A, B"; yeme içme yeri yoksa "Nereden alınır: A"; ikisi de yoksa undefined.
// Kapanan mekân hiç sayılmaz, geçici kapalı olan yazılır.
export function foodVenuesLine(atlas: ProvinceRecords, foodId: string): string | undefined {
  const open = openVenuesForFood(atlas, foodId);
  const eat = open.filter((venue) => venue.role !== 'satis');
  const shown = eat.length > 0 ? eat : open;
  if (shown.length === 0) {
    return undefined;
  }
  const names = shown.map((venue) => venue.name).join(strings.listSeparator);
  return eat.length > 0 ? strings.record.whereToEatLine(names) : strings.record.whereToBuyLine(names);
}

// Satış kaynağı: "Tescil ettiren · Sivrice".
export function buySourceMeta(source: BuySource): string {
  const kind = strings.record.buySourceKinds[source.kind];
  return source.district === undefined ? kind : join([kind, source.district]);
}

// Ayların ekran okuyucu için okunuşu: "nisandan hazirana, eylülden ekime".
export function spokenMonths(months: readonly number[]): string {
  if (months.length === 12) {
    return strings.record.allYearSpoken;
  }
  return monthRanges(months)
    .map(([start, end]) => strings.record.monthRangeSpoken(start, end))
    .join(strings.listSeparator);
}

// Mesafe varsa ek bilginin başına eklenir: "2,3 km · Kale · Harput"; yoksa ek bilgi aynen kalır.
export function withDistanceMeta(distanceKm: number | null, meta: string): string {
  return distanceKm === null ? meta : strings.withDistance(formatDistance(distanceKm), meta);
}

// Birden çok ziyarette ek bilginin sonuna eklenir: "Kale · Harput · 2 kez"; tek ziyarette ek bilgi aynen kalır.
export function withVisitsMeta(count: number, meta: string): string {
  return count > 1 ? strings.withVisitCount(meta, count) : meta;
}

// Kendi eklediğin yerin satırında ek bilgi "Senin eklediğin" ile başlar.
export function withOwnMeta(record: AtlasRecordRef['record'], meta: string): string {
  return isOwnRecord(record) ? join([strings.ownPlace.tag, meta === '' ? undefined : meta]) : meta;
}

// Tür çipinin yazısı (Ara ve Defterim): "Hepsi" ya da bölüm adı.
export function kindLabel(kind: KindFilter): string {
  return kind === 'all' ? strings.search.allKinds : strings.sections[sectionForType(kind)];
}

// Türün sıralamasının adı: "Kaleler".
export function rankingTitle(ranking: RankingKind): string {
  return ranking.kind === 'yer' ? strings.ranking.places[ranking.sub] : strings.ranking.foods[ranking.sub];
}
