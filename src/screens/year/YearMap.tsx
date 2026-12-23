import { turkeyMap } from '../../data/turkeyMap';
import { strings } from '../../strings';

// Yılın illeri boyalı Türkiye haritası. Dokunulmaz ve tek resim olarak okunur (Harita sekmesindeki bağlantılıdır).
export function YearMap({ year, provinces }: { year: number; provinces: readonly number[] }) {
  return (
    <svg viewBox={turkeyMap.viewBox} role="img" aria-label={strings.yearSummary.mapSpoken(year, provinces.length)} className="block h-auto w-full">
      {turkeyMap.provinces.map(({ plate, d }) => (
        <path
          key={plate}
          d={d}
          data-plate={plate}
          vectorEffect="non-scaling-stroke"
          className={`${provinces.includes(plate) ? 'fill-accent' : 'fill-paper-alt'} stroke-divider stroke-1`}
        />
      ))}
    </svg>
  );
}
