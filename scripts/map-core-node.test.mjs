// Harita çekirdeği Node'dan da yüklenir (betikler haritayı resme çevirebilsin diye): JSON'lar ve dosya uzantıları dahil.
import { execFileSync } from 'node:child_process';
import { expect, it } from 'vitest';

const code = `
import { neighborsOf } from './src/data/provinceGraph.ts';
import { provinceBaseBox } from './src/lib/map/items.ts';
import { frameFor } from './src/lib/map/view.ts';
import { emptyZoom, layoutMap } from './src/lib/map/zoom.ts';
const box = provinceBaseBox(23, []);
console.log(JSON.stringify([neighborsOf(23), layoutMap([], emptyZoom(''), box, frameFor(box)).marks]));
`;

// Süreç başlatır; yük altında saniyeler sürebilir.
it('harita çekirdeği ve il komşulukları Node ile doğrudan açılır', { timeout: 30_000 }, () => {
  const output = execFileSync(process.execPath, ['--input-type=module', '--eval', code], { encoding: 'utf8' });
  expect(JSON.parse(output)).toEqual([[12, 21, 24, 44, 62], []]);
});
