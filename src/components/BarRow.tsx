import { Link } from '../lib/navigation';
import type { Route } from '../lib/route';

interface BarRowProps {
  name: string;
  // Sağdaki sayı metni; bilgi buradadır, çubuk ekran okuyucudan gizlidir.
  value: string;
  // Ad ile sayı arasında yalnızca ekran okuyucunun okuduğu ayraç ("Kale, 9/103"); verilmezse ikisi art arda okunur.
  spokenSeparator?: string;
  // Çubuğun dolu bölümü, 0–1; aşan değer tam doludur.
  ratio: number;
  // Verilirse satır bağlantıdır.
  to?: Route;
}

// Çubuk satırı: solda ad, sağda sayı, altında 4 piksellik ince çubuk. Liste öğesini çağıran yazar.
export function BarRow({ name, value, spokenSeparator, ratio, to }: BarRowProps) {
  const content = (
    <>
      <span className="flex flex-wrap items-baseline justify-between gap-x-inline font-sans text-body text-ink">
        <span className="min-w-0">
          {name}
          {spokenSeparator ? <span className="sr-only">{spokenSeparator}</span> : null}
        </span>
        <span className="tabular-nums">{value}</span>
      </span>
      <span aria-hidden="true" className="mt-1 block h-1 overflow-hidden rounded-bar bg-track">
        {ratio > 0 ? (
          // En az 2 piksel: küçük pay da görünür.
          <span className="block h-1 min-w-0.5 rounded-bar bg-accent" style={{ width: `${Math.min(ratio, 1) * 100}%` }} />
        ) : null}
      </span>
    </>
  );
  return to ? (
    <Link to={to} className="flex min-h-touch-min flex-col justify-center active:bg-paper-alt">
      {content}
    </Link>
  ) : (
    <div className="flex flex-col">{content}</div>
  );
}
