import { strings } from '../strings';
import { formatDateTr } from './turkish';

// Ziyaretin ekranda yazan tarihi: "14.08.2026"; tarih yoksa "Tarihi bilinmiyor".
export function visitDateText(date: string | undefined): string {
  return date === undefined ? strings.mark.unknownDate : formatDateTr(date);
}
