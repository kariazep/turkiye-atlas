// Yazdırma işinin adı (saf); kaydedilen PDF'in adı olması beklenir.
import { strings } from '../../strings';
import type { BookCover } from './book';

const MAX_LENGTH = 80;

// Yıl kitabında "Türkiye Atlası 2026", gezininkinde gezinin adı. Dosya adında klasör ayracı sayılan ve görünmeyen karakter
// kalmaz. Boş ad yazdırılmaz (AtlasPrintPlugin.java): geriye bir şey kalmayan adın yerine uygulamanınki geçer.
export function bookJobName({ kind, title }: Pick<BookCover, 'kind' | 'title'>): string {
  const name = kind === 'year' ? strings.book.jobName(title) : title;
  const clean = name.replaceAll('/', '-').replace(/[\p{Cc}\s]+/gu, ' ').trim();
  return [...clean].slice(0, MAX_LENGTH).join('').trimEnd() || strings.appName;
}
