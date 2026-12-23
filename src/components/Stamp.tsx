import {
  frameDrawing,
  STAMP_VIEW_BOX,
  stampDrawing,
  type ArcText,
  type StampSize,
} from '../lib/stampGeometry';

const SIZE_CLASS: Record<StampSize, string> = { large: 'size-stamp', small: 'size-stamp-small' };

function ArcLetters({ text }: { text: ArcText }) {
  return text.letters.map(({ letter, x, y, rotate }, index) => (
    <text key={index} transform={`translate(${x} ${y}) rotate(${rotate})`} fontSize={text.size} textAnchor="middle" fill="currentColor">
      {letter}
    </text>
  ));
}

interface StampProps {
  plate: number;
  size: StampSize;
  // YYYY-AA-GG; verilmezse damga tarihsizdir. Küçük damgada çizilmez.
  date?: string;
  className?: string;
}

// İlin damgası: çift halka, ortada ilin haritadaki biçimi; büyüğünde ad ve tarih. Ekran okuyucudan gizlidir, bilgi
// çevresindeki metindedir.
export function Stamp({ plate, size, date, className = '' }: StampProps) {
  const { tilt, rings, shape, name, date: dateText } = stampDrawing(plate, size, date);
  return (
    <svg
      aria-hidden="true"
      viewBox={STAMP_VIEW_BOX}
      className={`${SIZE_CLASS[size]} shrink-0 font-serif font-bold text-accent ${className}`.trim()}
    >
      <g transform={`rotate(${tilt})`}>
        {rings.map(({ radius, width }) => (
          <circle key={radius} r={radius} fill="none" stroke="currentColor" strokeWidth={width} />
        ))}
        <path d={shape.d} transform={shape.transform} fill="currentColor" />
        {name ? <ArcLetters text={name} /> : null}
        {dateText ? <ArcLetters text={dateText} /> : null}
      </g>
    </svg>
  );
}

interface StampFrameProps {
  plate: number;
  size: StampSize;
  // İlde kayıt var mı? Yoksa çerçeve soluktur; durum ayrıca metinle yazılır.
  started: boolean;
  className?: string;
}

// Damgası olmayan ilin yeri: kesikli halka ve ilin çizgisi.
export function StampFrame({ plate, size, started, className = '' }: StampFrameProps) {
  const { ring, shape, lineWidth } = frameDrawing(plate, size);
  return (
    <svg
      aria-hidden="true"
      viewBox={STAMP_VIEW_BOX}
      fill="none"
      stroke="currentColor"
      className={`${SIZE_CLASS[size]} shrink-0 text-ink-muted ${started ? '' : 'opacity-45 '}${className}`.trim()}
    >
      <circle r={ring.radius} strokeWidth={ring.width} strokeDasharray={ring.dash.join(' ')} />
      <path d={shape.d} transform={shape.transform} strokeWidth={lineWidth} strokeLinejoin="round" />
    </svg>
  );
}
