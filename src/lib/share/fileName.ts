// Paylaşılan dosyanın adı: küçük ASCII harf, rakam ve tire; uzantı hep sondadır, çünkü paylaşma eklentisi dosyanın
// türünü uzantıdan bulur. Ad bir klasör adı taşıyamaz.
import { foldTr } from '../turkish';

const MAX_SLUG_LENGTH = 40;

const FILE_NAME = /^[a-z0-9-]+\.[a-z0-9]+$/;

// Kullanıcının yazdığı adı (gezi, liste) dosya adının parçasına çevirir: "Karadeniz 2026" → "karadeniz-2026".
// Geriye harf ya da rakam kalmıyorsa fallback döner.
export function slug(name: string, fallback: string): string {
  const dashed = foldTr(name).replace(/[^a-z0-9]+/g, '-').replace(/^-/, '');
  return dashed.slice(0, MAX_SLUG_LENGTH).replace(/-$/, '') || fallback;
}

// "turkiye-atlasi-karadeniz-2026.png"; part ya slug'dan gelir ya da uygulamanın kendi sözüdür.
export function shareFileName(part: string, extension: string): string {
  return `turkiye-atlasi-${part}.${extension}`;
}

export function isShareFileName(name: string): boolean {
  return FILE_NAME.test(name);
}
