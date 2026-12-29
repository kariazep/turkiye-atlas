import type { MapScene } from '../../lib/map/scene';
import type { Frame, XY } from '../../lib/map/view';
import { SQUARE_SIZE } from '../../lib/map/names';

interface MapGroundProps {
  scene: MapScene;
  frame: Frame;
  // Kesikli çizgi: svg "points" değeri.
  line: string | null;
  circle: (XY & { rx: number; ry: number }) | null;
}

// İl ya da ilçe alanı; il haritasında gidilmiş dolgu yoktur.
const SHAPE = 'stroke-map-border stroke-1 fill-paper-alt';
const OUTLINE = 'fill-none stroke-ink stroke-[1.5px]';
const DASHED = 'fill-none stroke-ink stroke-[1.5px] [stroke-dasharray:5_4]';

// Haritanın dokunulmayan çizimi: alttan üste sınırlar, kesikli daire ve çizgi, il merkezleri, adlar. Ekran okuyucudan gizlidir; çerçeveye
// sığmayan kısmı kırpılır. Sınır çizgilerinin kalınlığı yaklaşmadan bağımsızdır.
export function MapGround({ scene, frame, line, circle }: MapGroundProps) {
  return (
    <svg
      aria-hidden="true"
      viewBox={`0 0 ${frame.width} ${frame.height}`}
      className="pointer-events-none absolute inset-0 block w-full overflow-hidden"
    >
      <g transform={scene.transform}>
        {scene.areas.map(({ key, d }) => (
          <path key={key} d={d} vectorEffect="non-scaling-stroke" className={SHAPE} />
        ))}
        {scene.outlines.map(({ key, d }) => (
          <path key={key} d={d} vectorEffect="non-scaling-stroke" className={OUTLINE} />
        ))}
      </g>
      {/* Adların altında: çizgi, üstünden geçtiği adı kesmez. */}
      {circle ? <ellipse cx={circle.x} cy={circle.y} rx={circle.rx} ry={circle.ry} className={DASHED} /> : null}
      {line ? <polyline points={line} className={DASHED} /> : null}
      {scene.centers.map(({ x, y }) => (
        <rect
          key={`${x} ${y}`}
          x={x - SQUARE_SIZE / 2}
          y={y - SQUARE_SIZE / 2}
          width={SQUARE_SIZE}
          height={SQUARE_SIZE}
          className="fill-ink"
        />
      ))}
      {/* Zemin renginde kenar: ad, altından geçen çizginin üstünde de okunur. */}
      {scene.names.map(({ key, text, x, y }) => (
        <text
          key={key}
          x={x}
          y={y}
          dy="0.36em"
          textAnchor="middle"
          className="fill-ink-muted stroke-paper-alt stroke-[3px] font-sans text-label [paint-order:stroke] [stroke-linejoin:round]"
        >
          {text}
        </text>
      ))}
    </svg>
  );
}
