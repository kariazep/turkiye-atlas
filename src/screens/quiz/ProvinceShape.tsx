import { turkeyMap } from '../../data/turkeyMap';
import { pathBox } from '../../lib/map/view';
import { strings } from '../../strings';

// Çizgi kalınlığı kutunun kenarında kesilmesin diye bırakılan pay (kutunun uzun kenarına oranı).
const PADDING = 0.03;

// İlin tek başına çizimi; her il aynı alana sığar. Çizimde ilin adı ya da plakası yazmaz: soru odur.
export function ProvinceShape({ plate }: { plate: number }) {
  const d = turkeyMap.provinces.find((province) => province.plate === plate)?.d ?? '';
  const box = pathBox(d);
  if (!box) {
    return null;
  }
  const [width, height] = [box.maxX - box.minX, box.maxY - box.minY];
  const pad = Math.max(width, height) * PADDING;
  return (
    <svg
      viewBox={[box.minX - pad, box.minY - pad, width + 2 * pad, height + 2 * pad].join(' ')}
      role="img"
      aria-label={strings.quiz.shapeLabel}
      className="block h-40 w-full"
    >
      <path d={d} vectorEffect="non-scaling-stroke" className="fill-paper-alt stroke-ink stroke-[1.5px]" />
    </svg>
  );
}
