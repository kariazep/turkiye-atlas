import { turkeyMap } from '../data/turkeyMap';

interface PaintedMapProps {
  // Haritanın okunuşu.
  label: string;
  // Boyalı illerin plakaları.
  provinces: readonly number[];
  // Haritanın görünen bölümü; verilmezse bütün Türkiye.
  viewBox?: string;
}

// İlleri boyalı Türkiye haritası. Dokunulmaz ve tek resim olarak okunur (Harita sekmesindeki bağlantılıdır).
export function PaintedMap({ label, provinces, viewBox = turkeyMap.viewBox }: PaintedMapProps) {
  return (
    <svg viewBox={viewBox} role="img" aria-label={label} className="block h-auto w-full">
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
