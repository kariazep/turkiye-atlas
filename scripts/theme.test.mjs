// İşaret sayfasının theme.css'teki kuralları (Vitest, .css içe aktarmasını boşalttığı için dosya diskten okunur).
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const css = readFileSync(new URL('../src/theme.css', import.meta.url), 'utf8');

describe('işaret sayfası açıkken', () => {
  it("karartı mürekkebin yüzde 35'idir ve CSS değişkenine bağlı değildir", () => {
    const ink = /--color-ink: #(\w\w)(\w\w)(\w\w);/.exec(css)?.slice(1).map((part) => parseInt(part, 16));
    const backdrop = /dialog::backdrop \{([^}]*)\}/.exec(css)?.[1].trim();
    expect(backdrop).toBe(`background-color: rgb(${ink?.join(' ')} / 35%);`);
    expect(backdrop).toBe('background-color: rgb(34 48 42 / 35%);');
  });

  it('koyu temada karartı siyahın yüzde 55\'idir; başka karartı kuralı yoktur', () => {
    const rules = [...css.matchAll(/^ *(\S.*)?dialog::backdrop \{([^}]*)\}/gm)].map((match) => [match[1] ?? '', match[2].trim()]);
    expect(rules).toEqual([
      ['', 'background-color: rgb(34 48 42 / 35%);'],
      [":root[data-theme='dark'] ", 'background-color: rgb(0 0 0 / 55%);'],
    ]);
  });

  it('arkadaki ekran kaymaz', () => {
    expect(css).toMatch(/:root:has\(dialog\[open\]\) \{\s*overflow: hidden;\s*\}/);
  });
});
