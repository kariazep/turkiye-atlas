import { serifTextWidth } from '../../lib/stampGeometry';
import { strings } from '../../strings';

// Büyük başlığın kâğıttaki boyu (theme.css, --text-title) ve A4'te kenar boşlukları arasındaki genişlik; nokta. Büyük boyda
// tek satıra sığmayan ad bir basamak küçülür: kapak tek sayfada kalır.
const TITLE_SIZE = 62;
const PAGE_WIDTH = 498;

interface BookTitleProps {
  // Yıl ya da gezinin adı.
  title: string;
  // Gezinin tarih aralığı.
  dates?: string;
}

// Kapağın üst etiketi ve başlığı; ekranın da başlığıdır. Kitabın kodu yüklenirken de görünür (App.tsx).
export function BookTitle({ title, dates }: BookTitleProps) {
  const label = 'font-sans text-label font-semibold tracking-label text-ink-muted';
  const size = serifTextWidth(title, TITLE_SIZE) <= PAGE_WIDTH ? 'text-title' : 'text-heading';
  return (
    <div className={`flex flex-col gap-2.5 print:gap-1.5 ${dates === undefined ? 'print:pt-24' : 'print:pt-14'}`}>
      <p className={label}>{strings.book.label}</p>
      <h1 className={`font-serif ${size} font-semibold text-ink wrap-anywhere`}>{title}</h1>
      {dates === undefined ? null : <p className={label}>{dates}</p>}
    </div>
  );
}
