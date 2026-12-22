// Simge föyü: betik gerçekten Node ile çalıştırılır, çıktısı okunur.
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { expect, it } from 'vitest';
import { BUY_KINDS, FOOD_CATEGORIES, PLACE_KINDS, VENUE_ROLES } from '../src/data/atlas/types.ts';

const script = fileURLToPath(new URL('./icon-sheet.ts', import.meta.url));

it('föy 37 simgeyi tür anahtarıyla yazar', () => {
  const html = execFileSync(process.execPath, [script], { encoding: 'utf8' });
  const items = [...html.matchAll(/<figure>\s*<svg [^>]*><path d="M[^"]+"\/><\/svg>\s*<figcaption>([^<]+)<\/figcaption>\s*<\/figure>/g)];
  expect(items.map(([, name]) => name)).toEqual([...PLACE_KINDS, ...FOOD_CATEGORIES, ...VENUE_ROLES, ...BUY_KINDS]);
  expect(html.match(/<figure>/g)).toHaveLength(37);
});
