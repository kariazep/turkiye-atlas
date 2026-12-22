// Katlanmış metindeki eşleşmeyi özgün metinde bulan ve çevresinden parça alan saf işlevler.
import { foldTr } from './search';

// Parçanın en fazla uzunluğu ("…" dahil).
export const MAX_EXCERPT_LENGTH = 80;
// Eşleşme parçanın bu kadar karakteri içinde başlar; satırın sonu kesilse de görünür kalır.
export const MATCH_WINDOW = 25;

const ELLIPSIS = '…';

const isCombiningMark = (code: number) => code >= 0x0300 && code <= 0x036f;
const isLowSurrogate = (code: number) => code >= 0xdc00 && code <= 0xdfff;
const isSpace = (char: string) => /\s/.test(char);

// Aynı harfler çok geçtiği için katlanmış harfler bellekte tutulur; boşluk ' ' olur.
const foldedClusters = new Map<string, string>();

function foldCluster(cluster: string): string {
  let folded = foldedClusters.get(cluster);
  if (folded === undefined) {
    folded = isSpace(cluster[0]) ? ' ' : foldTr(cluster);
    foldedClusters.set(cluster, folded);
  }
  return folded;
}

// foldTr(text) içindeki konumun özgün metindeki karşılığı. Katlama boyu değiştirebildiği için (kesme işareti,
// birleşik aksan, çift boşluk) metin, harf ve aksanları birlikte sayılarak yürünür. Teke inen boşluğun konumu
// ardından gelen harfindir; konum metnin dışındaysa text.length döner.
export function originalIndex(text: string, foldedIndex: number): number {
  let foldedLength = 0;
  let pendingSpace = false;
  let index = 0;
  while (index < text.length) {
    const start = index;
    index += (text.codePointAt(index) ?? 0) > 0xffff ? 2 : 1;
    while (isCombiningMark(text.charCodeAt(index))) {
      index += 1;
    }
    const folded = foldCluster(text.slice(start, index));
    if (folded === ' ') {
      // Baştaki boşluk kırpılır, içteki teke iner.
      pendingSpace = foldedLength > 0;
      continue;
    }
    if (folded === '') {
      continue;
    }
    if (pendingSpace) {
      foldedLength += 1;
      pendingSpace = false;
    }
    foldedLength += folded.length;
    if (foldedIndex < foldedLength) {
      return start;
    }
  }
  return text.length;
}

// foldTr(source) içindeki konumda başlayan eşleşmenin çevresi, özgün yazımla. Metin sözcük sınırından kesilir;
// kesilen uçta "…" vardır.
export function excerptAround(source: string, foldedIndex: number): string {
  const text = source.trim();
  const match = originalIndex(text, foldedIndex);

  let start = 0;
  if (match >= MATCH_WINDOW) {
    // Baştaki "…" bir karakter tutar. Pencereye sığan en baştaki sözcükten başlanır; eşleşmenin sözcüğü
    // pencereden uzunsa doğrudan eşleşmeden başlanır.
    start = match - (MATCH_WINDOW - 1 - ELLIPSIS.length);
    while (start < match && !(isSpace(text[start - 1]) && !isSpace(text[start]))) {
      start += 1;
    }
  }
  const prefix = start > 0 ? ELLIPSIS : '';
  const room = MAX_EXCERPT_LENGTH - prefix.length;
  if (text.length - start <= room) {
    return prefix + text.slice(start);
  }

  let end = start + room - ELLIPSIS.length;
  while (end > match && !isSpace(text[end])) {
    end -= 1;
  }
  if (end <= match) {
    // Eşleşen sözcük tek başına sığmıyor: harf ortasından bölmeden kesilir.
    end = start + room - ELLIPSIS.length;
    while (end > match + 1 && (isCombiningMark(text.charCodeAt(end)) || isLowSurrogate(text.charCodeAt(end)))) {
      end -= 1;
    }
  }
  return prefix + text.slice(start, end).trimEnd() + ELLIPSIS;
}
