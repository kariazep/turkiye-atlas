import { PaintedMap } from '../../components/PaintedMap';
import { Stamp } from '../../components/Stamp';
import { provinces as allProvinces } from '../../data/provinces';
import type { BookCover as Cover } from '../../lib/book/book';
import { tripMapView } from '../../lib/share/cardScene';
import { strings } from '../../strings';

// Kâğıtta damganın çapı ve arası, damga sayısına göre (en çok bu kadarı): kapak tek sayfada kalır, damgaların hepsi basılır.
// Gezinin kapağında tarih aralığı, daha yüksek harita ve iki satırlık ad da olabilir: damgalar yarı sayıda küçülür. Ekranda boy
// değişmez.
const STAMP_ROWS: readonly { upTo: number; stamp: string; row: string }[] = [
  { upTo: 14, stamp: '', row: 'print:gap-4' },
  { upTo: 33, stamp: 'print:size-stamp-print-many', row: 'print:gap-3' },
  { upTo: Infinity, stamp: 'print:size-stamp-print-most', row: 'print:gap-1.5' },
];

// Kitabın kapağı, başlığının altı (BookTitle): harita, sayılar, damgalar ve imza. Ekranda görülen, kâğıda basılanla aynı
// öğelerdir; sayılar yıl özetinin ya da gezi sayfasınınkilerdir. Damga çizimdir, okunmaz: yılın sayılarında damga da
// vardır, gezininkilerde yoktur; orada damgalar illerinin adıyla tek resim olarak okunur.
export function BookCover({ cover }: { cover: Cover }) {
  const { kind, mapLabel, provinces, stats, stamps, undated } = cover;
  const size = STAMP_ROWS.find(({ upTo }) => stamps.length * (kind === 'trip' ? 2 : 1) <= upTo) ?? STAMP_ROWS[0];
  const spokenStamps =
    kind === 'trip'
      ? { role: 'img', 'aria-label': strings.book.tripStampsSpoken(stamps.map((plate) => allProvinces[plate - 1].name)) }
      : undefined;
  return (
    <div className="px-margin pb-margin print:pt-3 print:pb-0">
      <PaintedMap label={mapLabel} provinces={provinces} viewBox={kind === 'trip' ? tripMapView(provinces) : undefined} />
      <dl
        aria-label={strings.journal.countersLabel}
        className="mt-5 flex flex-wrap gap-x-6 gap-y-3 border-y border-divider py-4 print:mt-11 print:gap-x-8 print:py-5"
      >
        {stats.map(({ label, value }) => (
          <div key={label} className="flex flex-col">
            <dt className="order-2 font-sans text-body text-ink">{label}</dt>
            <dd className="order-1 font-serif text-heading font-semibold tabular-nums text-ink">{value}</dd>
          </div>
        ))}
      </dl>
      {stamps.length > 0 ? (
        <div {...spokenStamps} className={`mt-5 flex flex-wrap gap-2 print:mt-7 ${size.row}`}>
          {stamps.map((plate) => (
            <Stamp key={plate} plate={plate} size="small" className={size.stamp} />
          ))}
        </div>
      ) : null}
      <p className="mt-6 font-sans text-body text-ink-muted print:mt-12">{strings.book.credit}</p>
      {undated === undefined ? null : <p className="mt-1 font-sans text-body text-ink-muted">{undated}</p>}
    </div>
  );
}
