import { provinces } from '../data/provinces';
import type { ProvinceStamp } from '../lib/journal/stamps';
import { Link } from '../lib/navigation';
import { appearanceOf, type TextSize } from '../lib/prefs/prefs';
import { usePrefs } from '../lib/prefs/react';
import { formatDateTr } from '../lib/turkish';
import { visitDateText } from '../lib/visitDate';
import { strings } from '../strings';
import { Stamp, StampFrame } from './Stamp';

const text = strings.passport;

// Normal yazıda 3, büyük yazılarda 2 sütun; aralarında boşluk yoktur. Alt sınır min-content'tir: en uzun ad
// (Kahramanmaraş) eşit üçte birden geniştir, sütunu esner, ad bölünmez. (grid-cols-3'ün alt sınırı 0'dır.)
const COLUMNS: Readonly<Record<TextSize, string>> = {
  normal: 'grid-cols-[repeat(3,minmax(min-content,1fr))]',
  large: 'grid-cols-[repeat(2,minmax(min-content,1fr))]',
  largest: 'grid-cols-[repeat(2,minmax(min-content,1fr))]',
};

// İllerin damgaları ya da boş çerçeveleri, verilen sırayla. Yıl özeti de bu ızgarayı kullanır.
export function StampGrid({ label, stamps }: { label: string; stamps: readonly ProvinceStamp[] }) {
  const { prefs } = usePrefs();
  return (
    <ul aria-label={label} className={`grid ${COLUMNS[appearanceOf(prefs).textSize]}`}>
      {stamps.map((stamp) => (
        <StampCell key={stamp.plate} stamp={stamp} />
      ))}
    </ul>
  );
}

function provinceName(plate: number): string {
  return provinces.find((province) => province.plate === plate)?.name ?? String(plate);
}

function spokenCell(name: string, { state, date, places, foods }: ProvinceStamp): string {
  switch (state) {
    case 'stamped':
      return text.stampedSpoken(name, date && formatDateTr(date));
    case 'started':
      return text.startedSpoken(name, `${places.capped}/${places.need}`, `${foods.capped}/${foods.need}`);
    case 'none':
      return text.noneSpoken(name);
  }
}

// Hücre tek bağlantıdır: çizim, il adı ve durumun metni.
function StampCell({ stamp }: { stamp: ProvinceStamp }) {
  const { plate, state, date, places, foods } = stamp;
  const name = provinceName(plate);
  return (
    <li className="flex">
      <Link
        to={{ name: 'passportProvince', plate }}
        aria-label={spokenCell(name, stamp)}
        className="flex min-h-touch-min min-w-touch-min grow flex-col items-center py-2 text-center font-sans text-meta text-ink-muted active:bg-paper-alt"
      >
        {state === 'stamped' ? (
          <Stamp plate={plate} size="small" date={date} />
        ) : (
          <StampFrame plate={plate} size="small" started={state === 'started'} />
        )}
        <span className="mt-1.5 font-serif font-semibold text-ink">{name}</span>
        {state === 'stamped' ? <span>{visitDateText(date)}</span> : null}
        {state === 'started' ? (
          <>
            <span>{text.placesPart(places.capped, places.need)}</span>
            <span>{text.foodsPart(foods.capped, foods.need)}</span>
          </>
        ) : null}
      </Link>
    </li>
  );
}
