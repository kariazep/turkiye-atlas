// Yol üstü haritasının çerçevesi ve taban kutusu (saf işlevler).
import { centerOf } from '../../data/provinceGraph.ts';
import { toMapPoint } from '../../data/turkeyMap.ts';
import { frameFor, pointsBox, unionBoxes, type Box, type Frame, type XY } from './view.ts';

function centersBox(chain: readonly number[]): Box {
  const box = pointsBox(
    chain.map(centerOf).map(({ lat, lon }) => {
      const [x, y] = toMapPoint(lat, lon);
      return { x, y };
    }),
  );
  if (box === null) {
    throw new Error('Zincirde il yok');
  }
  return box;
}

// Adı önce yazılacak iller: iki uç, sonra aradakiler. Sık zincirde her ada yer kalmayabilir.
export function corridorNames(chain: readonly number[]): number[] {
  return [chain[0], chain[chain.length - 1], ...chain.slice(1, -1)];
}

// Çerçeve yalnızca zincirden gelir: yakınlık ve süzgeç değişince haritanın boyu değişmez.
export function corridorFrame(chain: readonly number[]): Frame {
  return frameFor(centersBox(chain));
}

// Zincirdeki il merkezlerinin ve listelenen kayıtların kutusu.
export function corridorBaseBox(chain: readonly number[], points: readonly XY[]): Box {
  return unionBoxes(centersBox(chain), pointsBox(points));
}
