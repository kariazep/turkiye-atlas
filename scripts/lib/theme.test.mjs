// Tema renkleri kapalı bir listedir: yeni renk tasarım kararı olmadan eklenmez ("Kâğıt atlas" paleti).
// Vitest src/ içinden CSS'i boş okuduğu için dosya burada Node ile okunur.
import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';

const css = readFileSync(new URL('../../src/theme.css', import.meta.url), 'utf8');

it('tema renkleri ve değerleri değişmedi', () => {
  const colors = Object.fromEntries([...css.matchAll(/--color-([a-z-]+): (#[0-9a-f]{6});/g)].map((match) => [match[1], match[2]]));
  expect(colors).toEqual({
    paper: '#f3eddf',
    'paper-alt': '#ebe3d0',
    divider: '#d9cdb4',
    track: '#ddd2bc',
    ink: '#22302a',
    'ink-muted': '#5c5a4e',
    accent: '#a8321f',
    'on-accent': '#ffffff',
  });
  // Başka biçimde (ör. rgb) yazılmış renk de listeye girmesin.
  expect(css.match(/^\s*--color-[a-z-]+:/gm)).toHaveLength(8);
});
