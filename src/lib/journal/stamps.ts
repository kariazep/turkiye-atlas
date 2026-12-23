// Pasaport: illerin damga durumu ve bir ilin geçmişi (saf). Hiçbiri saklanmaz; defterden ve atlastan hesaplanır.
// Damga, ilde gidilen yer ve yenen lezzet sayısı gerekene ulaşınca vardır; mekân sayılmaz. İlde eşik kadar kayıt
// yoksa hepsi yeter. Yalnızca atlasta bulunan kayıtlar sayılır (derived.ts).
import { atlasByPlate } from '../../data/atlas/index.ts';
import { REGIONS, provinces, type Province, type Region } from '../../data/provinces.ts';
import { compareTr } from '../turkish';
import { newestFirst } from './dates';
import { groupBy, sortEntries, visitedRecords, type AtlasSource, type JournalEntry, type VisitedRecord } from './derived';
import { stampThresholdOf, type Journal, type StampThreshold } from './model';

// stamped: damgalı; started: en az bir yer, lezzet ya da mekân; none: gidilmemiş.
export type StampState = 'stamped' | 'started' | 'none';

export interface StampPart {
  // İlde gidilen yer ya da yenen lezzet sayısı.
  readonly count: number;
  // Eşik ile ildeki kayıt sayısının küçüğü.
  readonly need: number;
  // “Yer 3/5”in payı: count, en çok need.
  readonly capped: number;
  // Damgaya kalan: need - capped.
  readonly left: number;
}

export interface ProvinceStamp {
  readonly plate: number;
  readonly state: StampState;
  readonly places: StampPart;
  readonly foods: StampPart;
  // Yalnızca damgalı ilde doludur; damgalı ama tarihi bilinmiyorsa undefined.
  readonly date: string | undefined;
}

export interface RegionStamps {
  readonly region: Region;
  readonly stamped: number;
  // Bölgenin illeri, ada göre.
  readonly provinces: readonly ProvinceStamp[];
}

export interface StampSummary {
  // Damgalı il sayısı.
  readonly stamped: number;
  // Bütün iller (81).
  readonly total: number;
  // REGIONS sırasıyla.
  readonly regions: readonly RegionStamps[];
}

// Gerekeninci kaydın ilk tarihi; tarihi bilinmeyenler her tarihten öncedir. Dizi yeniden eskiye sıralanıp sondan
// sayılır, çünkü sort undefined öğeleri karşılaştırma işlevine sormadan hep sona koyar.
function reachedOn(records: readonly VisitedRecord[], need: number): string | undefined {
  const dates = records.map(({ firstDate }) => firstDate).sort(newestFirst);
  return dates[dates.length - need];
}

function stampPart(count: number, available: number, threshold: number): StampPart {
  const need = Math.min(threshold, available);
  const capped = Math.min(count, need);
  return { count, need, capped, left: need - capped };
}

// visited: ilin gidilmiş kayıtları.
function stampOf(plate: number, visited: readonly VisitedRecord[], threshold: StampThreshold, source: AtlasSource): ProvinceStamp {
  const atlas = Object.hasOwn(source, plate) ? source[plate] : undefined;
  const visitedPlaces = visited.filter(({ type }) => type === 'yer');
  const visitedFoods = visited.filter(({ type }) => type === 'lezzet');
  const places = stampPart(visitedPlaces.length, atlas?.places.length ?? 0, threshold.places);
  const foods = stampPart(visitedFoods.length, atlas?.foods.length ?? 0, threshold.foods);
  if (visited.length === 0) {
    return { plate, state: 'none', places, foods, date: undefined };
  }
  if (places.left > 0 || foods.left > 0) {
    return { plate, state: 'started', places, foods, date: undefined };
  }
  const placesDate = reachedOn(visitedPlaces, places.need);
  const foodsDate = reachedOn(visitedFoods, foods.need);
  // İkisinin geç olanı.
  return { plate, state: 'stamped', places, foods, date: newestFirst(placesDate, foodsDate) <= 0 ? placesDate : foodsDate };
}

// Bir ilin damgası. Eşik verilmezse defterdeki kullanılır; iki defteri karşılaştıran aynı eşiği verebilir.
export function provinceStamp(
  journal: Journal,
  plate: number,
  threshold: StampThreshold = stampThresholdOf(journal),
  source: AtlasSource = atlasByPlate,
): ProvinceStamp {
  const visited = visitedRecords(journal, source).filter((entry) => entry.plate === plate);
  return stampOf(plate, visited, threshold, source);
}

const provincesByRegion = REGIONS.map((region): { region: Region; members: Province[] } => ({
  region,
  members: provinces.filter((province) => province.region === region).sort((a, b) => compareTr(a.name, b.name)),
}));

// Bütün illerin damgası, bölge bölge.
export function stampSummary(journal: Journal, source: AtlasSource = atlasByPlate): StampSummary {
  const threshold = stampThresholdOf(journal);
  const byPlate = groupBy(visitedRecords(journal, source), ({ plate }) => plate);
  const regions = provincesByRegion.map(({ region, members }): RegionStamps => {
    const stamps = members.map(({ plate }) => stampOf(plate, byPlate.get(plate) ?? [], threshold, source));
    return { region, stamped: stamps.filter(({ state }) => state === 'stamped').length, provinces: stamps };
  });
  return {
    stamped: regions.reduce((sum, { stamped }) => sum + stamped, 0),
    total: provinces.length,
    regions,
  };
}

export interface ProvinceHistory {
  // İldeki gidilmiş kayıtlar, Gittiklerim sırasıyla.
  readonly entries: readonly JournalEntry[];
  // İldeki en eski bilinen ziyaret tarihi; hiç tarihli ziyaret yoksa undefined.
  readonly earliest: string | undefined;
  // İlde tarihi bilinmeyen ziyaret var mı; varsa ilin ilk gidişi bilinmiyordur.
  readonly undated: boolean;
  // Farklı ziyaret tarihi sayısı.
  readonly tripDays: number;
}

// Bir ilde yapılanlar: yer, lezzet ve mekân.
export function provinceHistory(journal: Journal, plate: number, source: AtlasSource = atlasByPlate): ProvinceHistory {
  const visited = visitedRecords(journal, source).filter((entry) => entry.plate === plate);
  const days = new Set(visited.flatMap(({ visits }) => visits.flatMap(({ date }) => date ?? [])));
  return {
    entries: sortEntries(visited),
    earliest: [...days].sort()[0],
    undated: visited.some(({ undated }) => undated),
    tripDays: days.size,
  };
}
