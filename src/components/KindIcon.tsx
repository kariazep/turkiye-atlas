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

// Tür simgesi. Türün adı yanındaki yazıda geçmiyorsa label verilir; geçiyorsa verilmez ve simge gizlenir.
export function KindIcon({ label, ...kind }: KindOfFamily & { label?: string }) {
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
      className="shrink-0 text-ink-muted"
    >
      <path d={iconPath(kind)} />
    </svg>
  );
}
