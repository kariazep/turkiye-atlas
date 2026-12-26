// İl ilerlemesi: gezilen yer, tadılan lezzet ve gidilen mekân sayısı (defterden türetilir, bkz. journal/derived.ts).

export interface ProvinceProgress {
  visitedPlaces: number;
  tastedFoods: number;
  visitedVenues: number;
  // İstek listesindeki kayıtlar; ilerlemeye katılmaz.
  wishes: number;
}

// Yüzdenin paydası: ilin yer ve lezzet sayısı.
export interface ProgressTotals {
  places: number;
  foods: number;
}

// İlde işaretli kayıt sayısı.
export function markedCount(progress: ProvinceProgress): number {
  return progress.visitedPlaces + progress.tastedFoods + progress.visitedVenues;
}

// Gezilen yerler ve tadılan lezzetler / ilin yer ve lezzetleri, yüzde olarak 0..100 arası tam sayı.
// Mekân ne payda ne paydadadır: bir ili bitirmek lokanta gezmeye bağlı değildir.
export function progressPercent(progress: ProvinceProgress, totals: ProgressTotals): number {
  const total = totals.places + totals.foods;
  if (total <= 0) {
    return 0;
  }
  const ratio = (progress.visitedPlaces + progress.tastedFoods) / total;
  return Math.min(100, Math.max(0, Math.round(ratio * 100)));
}
