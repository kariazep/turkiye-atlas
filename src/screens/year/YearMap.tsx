import { PaintedMap } from '../../components/PaintedMap';
import { strings } from '../../strings';

// Yılın illeri boyalı Türkiye haritası.
export function YearMap({ year, provinces }: { year: number; provinces: readonly number[] }) {
  return <PaintedMap label={strings.yearSummary.mapSpoken(year, provinces.length)} provinces={provinces} />;
}
