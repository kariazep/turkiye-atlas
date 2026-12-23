import type { BuyKind, FoodCategory, PlaceKind, VenueRole } from '../data/atlas/types';
import { BUY_ICON_PATHS, FOOD_ICON_PATHS, PLACE_ICON_PATHS, VENUE_ICON_PATHS } from './kindIconPaths';

// "diger" hem yerde hem lezzette var; bu yüzden türün ailesi de söylenir.
type KindOfFamily =
  | { family: 'place'; kind: PlaceKind }
  | { family: 'food'; kind: FoodCategory }
  | { family: 'venue'; kind: VenueRole }
  | { family: 'buy'; kind: BuyKind };

function iconPath(props: KindOfFamily): string {
  switch (props.family) {
    case 'place':
      return PLACE_ICON_PATHS[props.kind];
    case 'food':
      return FOOD_ICON_PATHS[props.kind];
    case 'venue':
      return VENUE_ICON_PATHS[props.kind];
    case 'buy':
      return BUY_ICON_PATHS[props.kind];
  }
}

// Çizginin rengi: listelerde soluk mürekkep; haritadaki iğnede zemine göre mürekkep ya da vurgu üstü.
export type IconTone = 'ink-muted' | 'ink' | 'on-accent';
const TONE_CLASS: Readonly<Record<IconTone, string>> = {
  'ink-muted': 'text-ink-muted',
  ink: 'text-ink',
  'on-accent': 'text-on-accent',
};

// Tür simgesi. Türün adı yanındaki yazıda geçmiyorsa label verilir; geçiyorsa verilmez ve simge gizlenir.
export function KindIcon({ label, tone = 'ink-muted', ...kind }: KindOfFamily & { label?: string; tone?: IconTone }) {
  return (
    <svg
      {...(label === undefined ? { 'aria-hidden': true } : { role: 'img', 'aria-label': label })}
      width="20"
      height="20"
      viewBox="0 0 20 20"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={`shrink-0 ${TONE_CLASS[tone]}`}
    >
      <path d={iconPath(kind)} />
    </svg>
  );
}
