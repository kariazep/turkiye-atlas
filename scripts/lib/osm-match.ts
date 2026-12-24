// Atlas kaydını OpenStreetMap çekimindeki öğeyle eşleyen saf işlevler (ağ ve dosya yok).
import { foldTr } from '../../src/lib/turkish.ts';

// Karşılaştırılan biçim: katlanır, harf ve rakam dışındaki her şey boşluk olur, boşluklar teke iner.
const plain = (name: string): string =>
  foldTr(name)
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();

// İki ad uyuyor mu: katlanmış biçimleri eşitse ya da biri ötekinin içinde geçiyorsa. Boş ad hiçbir adla uymaz.
export function namesMatch(a: string, b: string): boolean {
  const [left, right] = [plain(a), plain(b)];
  return left !== '' && right !== '' && (left.includes(right) || right.includes(left));
}
