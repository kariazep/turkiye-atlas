import { describe, expect, it } from 'vitest';
import { GOAL_KINDS, GOAL_LIMITS } from '../../lib/journal/model';
import { stepGoal } from './goalSteps';

describe('hedefin adımları', () => {
  it('“Yok”tan artınca il 1, yer ve lezzet 5 olur; “Yok”ta azalmaz', () => {
    expect(GOAL_KINDS.map((kind) => stepGoal(kind, null, 1))).toEqual([1, 5, 5]);
    expect(GOAL_KINDS.map((kind) => stepGoal(kind, null, -1))).toEqual([null, null, null]);
  });

  it('il birer, yer ve lezzet beşer değişir; en azdan azalınca “Yok”a döner', () => {
    expect([stepGoal('provinces', 1, 1), stepGoal('provinces', 10, -1), stepGoal('provinces', 1, -1)]).toEqual([2, 9, null]);
    for (const kind of ['places', 'foods'] as const) {
      expect([stepGoal(kind, 5, 1), stepGoal(kind, 10, -1), stepGoal(kind, 5, -1)]).toEqual([10, 5, null]);
    }
  });

  it('beşin katı olmayan değer dokunulan yöndeki ilk kata gider; 5’ten küçükse “Yok”a', () => {
    expect([stepGoal('places', 12, 1), stepGoal('places', 12, -1)]).toEqual([15, 10]);
    expect([stepGoal('foods', 499, 1), stepGoal('foods', 499, -1)]).toEqual([500, 495]);
    expect([stepGoal('foods', 3, 1), stepGoal('foods', 3, -1)]).toEqual([5, null]);
  });

  it('en çok 81 il, 500 yer ve 500 lezzet; üst sınırda değer değişmez', () => {
    for (const kind of GOAL_KINDS) {
      expect(stepGoal(kind, GOAL_LIMITS[kind], 1)).toBe(GOAL_LIMITS[kind]);
    }
    expect(GOAL_KINDS.map((kind) => stepGoal(kind, GOAL_LIMITS[kind], -1))).toEqual([80, 495, 495]);
  });
});
