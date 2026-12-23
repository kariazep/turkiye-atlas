// Hedef sayfasındaki artır ve azalt düğmelerinin adımları (saf).
import { GOAL_LIMITS, type GoalKind } from '../../lib/journal/model';

const STEPS: Readonly<Record<GoalKind, number>> = { provinces: 1, places: 5, foods: 5 };

// Düğmeye dokununca konacak hedef; null: "Yok". Uçta değer aynen döner. Adımın katı olmayan değer (elle yazılmış
// yedekten gelebilir) dokunulan yöndeki ilk kata gider.
export function stepGoal(kind: GoalKind, value: number | null, direction: 1 | -1): number | null {
  const step = STEPS[kind];
  if (direction === 1) {
    return Math.min((Math.floor((value ?? 0) / step) + 1) * step, GOAL_LIMITS[kind]);
  }
  const next = (Math.ceil((value ?? 0) / step) - 1) * step;
  return next > 0 ? next : null;
}
