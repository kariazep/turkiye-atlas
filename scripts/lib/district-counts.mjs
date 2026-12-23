// İl başına beklenen ilçe sayısı, büyükşehir olmayan 51 ilin merkez ilçesi dâhil: çizimde o da bir ilçedir. Resmî
// "922 ilçe" sayısı bu merkez ilçeleri saymaz; toplam bu yüzden 922 + 51 = 973'tür. Yeni ilçe kurulunca güncellenir.
const COUNTS = [
  [15, 9, 18, 8, 7, 25, 19, 9, 17, 20], // 1-10
  [8, 8, 7, 9, 11, 17, 12, 12, 14, 19], // 11-20
  [17, 9, 11, 9, 20, 14, 9, 16, 6, 5], // 21-30
  [15, 13, 13, 39, 30, 8, 20, 16, 8, 7], // 31-40
  [12, 31, 13, 13, 17, 11, 10, 13, 6, 8], // 41-50
  [6, 19, 12, 16, 17, 7, 9, 17, 11, 12], // 51-60
  [18, 8, 13, 6, 13, 14, 8, 8, 3, 6], // 61-70
  [9, 6, 7, 4, 6, 4, 6, 6, 4, 7], // 71-80
  [8],
].flat();

export const TOTAL_DISTRICTS = 973;

/** @param {number} plate */
export const expectedDistricts = (plate) => COUNTS[plate - 1];
