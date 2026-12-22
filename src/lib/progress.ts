// İl ilerlemesi: gezilen yer, tadılan lezzet ve gidilen mekân sayısı (defterden türetilir, bkz. journal/derived.ts).

export interface ProvinceProgress {
  visitedPlaces: number;
  tastedFoods: number;
  visitedVenues: number;
  // İstek listesindeki kayıtlar; ilerlemeye katılmaz.
  wishes: number;
}

export interface ProgressTotals {
  places: number;
  foods: number;
  venues: number;
}

// İlde işaretli kayıt sayısı.
export function markedCount(progress: ProvinceProgress): number {
  return progress.visitedPlaces + progress.tastedFoods + progress.visitedVenues;
}

// İşaretli kayıtlar / ilin bütün kayıtları, yüzde olarak 0..100 arası tam sayı.
export function progressPercent(progress: ProvinceProgress, totals: ProgressTotals): number {
  const total = totals.places + totals.foods + totals.venues;
  if (total <= 0) {
    return 0;
  }
  const ratio = markedCount(progress) / total;
  return Math.min(100, Math.max(0, Math.round(ratio * 100)));
}
