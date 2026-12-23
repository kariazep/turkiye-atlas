// Kayıtlardan türetilen bilgiler (saf fonksiyonlar). Dosyaya yazılmaz; ekranlar ve doğrulayıcı aynı kodu kullanır.
import type { AtlasFood, Fee, ProvinceRecords, RecordIds } from './types.ts';

// Lezzete nasıl ulaşılır: yeme-içme mekânı, satın alma, tarif ya da hiçbiri (öncelik bu sırada).
export function foodLayer(atlas: ProvinceRecords, food: AtlasFood): 'venue' | 'buy' | 'find' | 'none' {
  const linked = atlas.venues.filter((venue) => venue.foods.includes(food.id));
  // Rol yazılmamışsa mekân yeme-içme yeridir.
  if (linked.some((venue) => (venue.role ?? 'yeme-icme') === 'yeme-icme')) return 'venue';
  if (linked.some((venue) => venue.role === 'satis') || food.whereToBuy?.length) return 'buy';
  return food.howToFind ? 'find' : 'none';
}

// Kaydın kaç ay sonra yeniden doğrulanması gerektiği.
export function shelfLifeMonths(
  type: 'yer' | 'lezzet' | 'mekan' | 'alinir',
  record: { kind?: string; fee?: Fee },
): 6 | 12 | 24 {
  if (type === 'mekan') return 6;
  if (type === 'yer' && (record.kind === 'muze' || record.fee === 'ucretli')) return 12;
  return 24;
}

// ISO tarihe ay ekler; o ayda olmayan gün ayın son gününe çekilir. Saat dilimi kaymasın diye UTC kullanılır.
function addMonths(date: string, months: number): string {
  const [year, month, day] = date.split('-').map(Number);
  const lastDay = new Date(Date.UTC(year, month + months, 0)).getUTCDate();
  const target = new Date(Date.UTC(year, month - 1 + months, 1));
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${target.getUTCFullYear()}-${pad(target.getUTCMonth() + 1)}-${pad(Math.min(day, lastDay))}`;
}

// Bugün, doğrulama tarihinin üstünden verilen ay kadar geçen günden sonra mı? Tarihler YYYY-AA-GG.
export function isStale(verifiedOn: string, months: number, today: string): boolean {
  return today > addMonths(verifiedOn, months);
}

// Kuruluşunun üzerinden en az 100 yıl geçmiş mi?
export function isCentenarian(founded: number, today: string): boolean {
  return Number(today.slice(0, 4)) - founded >= 100;
}

const MONTH_NAMES = ['Oca', 'Şub', 'Mar', 'Nis', 'May', 'Haz', 'Tem', 'Ağu', 'Eyl', 'Eki', 'Kas', 'Ara'];
const ALL_YEAR = 'Her mevsim';

// Ardışık ayları aralıklara toplar: [4,5,6,9] → [4,6], [9,9]. Girdi artan sıralı ve yinelemesizdir (doğrulayıcı denetler).
export function monthRanges(months: readonly number[]): [start: number, end: number][] {
  const ranges: [start: number, end: number][] = [];
  for (const month of months) {
    const last = ranges.at(-1);
    if (last && last[1] === month - 1) {
      last[1] = month;
    } else {
      ranges.push([month, month]);
    }
  }
  // Yıl sonunu aşan aralık: aralıkta biten son parça ocakta başlayan ilk parçayla birleşir.
  const first = ranges[0];
  const last = ranges.at(-1);
  if (first && last && first !== last && first[0] === 1 && last[1] === 12) {
    last[1] = first[1];
    ranges.shift();
  }
  return ranges;
}

// Ay listesini yazar: "Nis–Eki", "Ara–Şub", "Nis–Haz, Eyl–Eki".
export function formatMonths(months: readonly number[]): string {
  if (months.length === 12) return ALL_YEAR;
  return monthRanges(months)
    .map(([start, end]) => (start === end ? MONTH_NAMES[start - 1] : `${MONTH_NAMES[start - 1]}–${MONTH_NAMES[end - 1]}`))
    .join(', ');
}

// Kaydın kaynak adları ve adresleri, kayıttaki sırayla. Adresi bilinmeyen kaynakta url null'dır (düz metin gösterilir).
export function sourceLinks(
  record: { sources: readonly string[]; ids?: RecordIds },
  registry: ReadonlyMap<string, { url?: string }>,
): { name: string; url: string | null }[] {
  const { wikidata, osm } = record.ids ?? {};
  return record.sources.map((name) => {
    if (name === 'Wikidata' && wikidata) return { name, url: `https://www.wikidata.org/wiki/${wikidata}` };
    if (name === 'OpenStreetMap' && osm) return { name, url: `https://www.openstreetmap.org/${osm}` };
    return { name, url: registry.get(name)?.url ?? null };
  });
}
