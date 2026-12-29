import { turkeyMap } from '../data/turkeyMap';
import { provinceClass } from './provinceClass';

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
  // Boyalı iller sonra çizilir: ortak kenarda sonra çizilen üstte kalır, iki boyalı ilin arasını koyu çizgi örtmez.
  const shapes = [...turkeyMap.provinces].sort((a, b) => Number(provinces.includes(a.plate)) - Number(provinces.includes(b.plate)));
  return (
    <svg viewBox={viewBox} role="img" aria-label={label} className="block h-auto w-full">
      {shapes.map(({ plate, d }) => (
        <path
          key={plate}
          d={d}
          data-plate={plate}
          vectorEffect="non-scaling-stroke"
          className={provinceClass(provinces.includes(plate))}
        />
      ))}
    </svg>
  );
}
