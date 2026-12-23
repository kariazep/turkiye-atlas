// Yakın işaretlerin kümelenmesi (saf işlev): birbirine 44 pikselden yakın iki işaret kaldıkça en yakın çift
// birleşir; birleşen işaretin yeri bütün üyelerinin ortalamasıdır.
import { compareTr } from '../turkish.ts';
import { MIN_MARK_DISTANCE } from './constants.ts';
import type { XY } from './view.ts';

// Tek üyeli işaret iğnedir, ötekiler küme. x ve y pikseldir; üyeler ada göre sıralıdır.
export interface Mark<T> {
  readonly x: number;
  readonly y: number;
  readonly members: readonly T[];
}

interface Slot<T> {
  sumX: number;
  sumY: number;
  members: T[];
}

const compareKeys = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

// Kimliğe göre sıralanınca sonuç kayıtların veriliş sırasına bağlı kalmaz; birleşen küme küçük sıradaki yerinde
// durduğu için eşit uzaklıkta da kimlik sırası geçer. Her yuva kendinden sonrakiler içindeki en yakınını tutar:
// birleşmeden sonra bütün çiftlere yeniden bakılmaz.
export function clusterItems<T extends { readonly key: string; readonly name: string }>(
  items: readonly T[],
  pixelOf: (item: T) => XY,
): Mark<T>[] {
  const slots: (Slot<T> | null)[] = [...items]
    .sort((a, b) => compareKeys(a.key, b.key))
    .map((item) => {
      const { x, y } = pixelOf(item);
      return { sumX: x, sumY: y, members: [item] };
    });
  const nearest = slots.map(() => -1);
  const nearestSq = slots.map(() => Infinity);

  const distanceSq = (a: Slot<T>, b: Slot<T>) =>
    (a.sumX / a.members.length - b.sumX / b.members.length) ** 2 + (a.sumY / a.members.length - b.sumY / b.members.length) ** 2;

  const findNearest = (i: number) => {
    nearest[i] = -1;
    nearestSq[i] = Infinity;
    const slot = slots[i];
    if (!slot) return;
    for (let j = i + 1; j < slots.length; j += 1) {
      const other = slots[j];
      if (!other) continue;
      const sq = distanceSq(slot, other);
      if (sq < nearestSq[i]) {
        nearest[i] = j;
        nearestSq[i] = sq;
      }
    }
  };
  slots.forEach((_, i) => findNearest(i));

  for (;;) {
    let first = -1;
    let bestSq = MIN_MARK_DISTANCE ** 2;
    for (let i = 0; i < slots.length; i += 1) {
      if (nearestSq[i] < bestSq) {
        first = i;
        bestSq = nearestSq[i];
      }
    }
    if (first === -1) break;
    const second = nearest[first];
    const a = slots[first];
    const b = slots[second];
    if (!a || !b) break;
    const merged: Slot<T> = { sumX: a.sumX + b.sumX, sumY: a.sumY + b.sumY, members: [...a.members, ...b.members] };
    slots[first] = merged;
    slots[second] = null;
    for (let i = 0; i <= second; i += 1) {
      const slot = slots[i];
      if (i === first || i === second || nearest[i] === first || nearest[i] === second) {
        findNearest(i);
      } else if (slot && i < first) {
        // Birleşen küme yer değiştirdi; bu yuvaya artık en yakın o olabilir.
        const sq = distanceSq(slot, merged);
        if (sq < nearestSq[i] || (sq === nearestSq[i] && first < nearest[i])) {
          nearest[i] = first;
          nearestSq[i] = sq;
        }
      }
    }
  }

  // Klavye ve ekran okuyucu sırası: yukarıdan aşağı, soldan sağa.
  return slots
    .filter((slot) => slot !== null)
    .map(({ sumX, sumY, members }) => ({
      x: sumX / members.length,
      y: sumY / members.length,
      members: members.sort((a, b) => compareTr(a.name, b.name) || compareKeys(a.key, b.key)),
    }))
    .sort((a, b) => a.y - b.y || a.x - b.x);
}
