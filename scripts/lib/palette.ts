// Föy betikleri için theme.css'teki renkler.
import { readFileSync } from 'node:fs';

export type Palette = Readonly<Record<string, string>>;

// theme.css'te takımın bloğunu açan satır.
export const THEMES: Readonly<Record<string, string>> = { light: '@theme {', dark: ":root[data-theme='dark'] {" };

export function readPalette(theme: string): Palette {
  const css = readFileSync(new URL('../../src/theme.css', import.meta.url), 'utf8');
  const start = css.indexOf(THEMES[theme]);
  const block = css.slice(start, css.indexOf('}', start));
  return Object.fromEntries([...block.matchAll(/--color-([\w-]+): (#\w{6});/g)].map(([, name, value]) => [name, value]));
}
