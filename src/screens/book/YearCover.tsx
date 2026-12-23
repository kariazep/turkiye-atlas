import { Stamp } from '../../components/Stamp';
import type { YearSummary } from '../../lib/journal/years';
import { strings } from '../../strings';
import { YearMap } from '../year/YearMap';

const text = strings.book;

// Kâğıtta damganın çapı ve arası, yılın damga sayısına göre (en çok bu kadarı): kapak tek sayfada kalır, damgaların hepsi
// basılır. Ekranda boy değişmez.
const STAMP_ROWS: readonly { upTo: number; stamp: string; row: string }[] = [
  { upTo: 14, stamp: '', row: 'print:gap-4' },
  { upTo: 33, stamp: 'print:size-stamp-print-many', row: 'print:gap-3' },
  { upTo: Infinity, stamp: 'print:size-stamp-print-most', row: 'print:gap-1.5' },
];

// Yılın kapağı, başlığının altı: harita, sayılar, damgalar ve imza. Ekranda görülen, kâğıda basılanla aynı öğelerdir;
// sayılar yıl özetininkilerdir.
export function YearCover({ summary }: { summary: YearSummary }) {
  const { year, provinces, newProvinces, places, foods, venues, stamps } = summary;
  const { counts } = text;
  // İl her zaman, ötekiler sıfır değilse yazılır.
  const numbers = [
    { label: counts.newProvinces, value: newProvinces.length },
    { label: counts.places, value: places },
    { label: counts.foods, value: foods },
    { label: counts.venues, value: venues },
    { label: counts.stamps, value: stamps.length },
  ].filter(({ value }) => value > 0);
  const size = STAMP_ROWS.find(({ upTo }) => stamps.length <= upTo) ?? STAMP_ROWS[0];
  return (
    <div className="px-margin pb-margin print:pt-3 print:pb-0">
      <YearMap year={year} provinces={provinces} />
      <dl
        aria-label={strings.journal.countersLabel}
        className="mt-5 flex flex-wrap gap-x-6 gap-y-3 border-y border-divider py-4 print:mt-11 print:gap-x-8 print:py-5"
      >
        {[{ label: counts.provinces, value: provinces.length }, ...numbers].map(({ label, value }) => (
          <div key={label} className="flex flex-col">
            <dt className="order-2 font-sans text-body text-ink">{label}</dt>
            <dd className="order-1 font-serif text-heading font-semibold tabular-nums text-ink">{value}</dd>
          </div>
        ))}
      </dl>
      {stamps.length > 0 ? (
        <div className={`mt-5 flex flex-wrap gap-2 print:mt-7 ${size.row}`}>
          {stamps.map(({ plate }) => (
            <Stamp key={plate} plate={plate} size="small" className={size.stamp} />
          ))}
        </div>
      ) : null}
      <p className="mt-6 font-sans text-body text-ink-muted print:mt-12">{text.credit}</p>
    </div>
  );
}
